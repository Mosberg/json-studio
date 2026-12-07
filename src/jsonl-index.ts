import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
  type FileHandle
} from "node:fs/promises";
import * as path from "node:path";

const HEADER_SIZE = 40;
const ENTRY_SIZE = 16;
const INDEX_MAGIC = Buffer.from("JSONLIX2");
const MAX_INDEXED_RECORDS = 0xffffffff;
const DEFAULT_PAGE_SIZE = 50;
const DEFAULT_MAX_RECORD_BYTES = 1024 * 1024;
const DEFAULT_MAX_PAGE_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_SEARCH_RESULTS = 10_000;
const SEARCH_INDEX_BATCH_SIZE = 1024;
const MAX_DISPLAY_CELL_LENGTH = 160;
const ORPHAN_INDEX_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const ORPHAN_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const lastOrphanCleanupByStorage = new Map<string, number>();
export const JSONL_DISPLAY_FIELD_LIMIT = 32;

export interface JsonlFileIndex {
  filePath: string;
  indexPath: string;
  sourceSize: number;
  sourceMtimeMs: number;
  sourceCtimeMs: number;
  recordCount: number;
}

export interface JsonlIndexedRecord {
  index: number;
  lineNumber: number;
  text: string;
  summary: string;
  fields: Array<{ key: string; value: string }>;
  error?: string;
  tooLarge: boolean;
}

export interface JsonlPage {
  pageNumber: number;
  pageCount: number;
  totalRecords: number;
  records: JsonlIndexedRecord[];
}

export interface JsonlPageOptions {
  pageSize?: number;
  maxRecordBytes?: number;
  maxPageBytes?: number;
}

export interface JsonlSearchOptions {
  maxRecordBytes?: number;
  maxResults?: number;
  onProgress?: (scannedRecords: number, totalRecords: number) => void | Promise<void>;
  isCancelled?: () => boolean;
}

export interface JsonlSearchResult {
  recordIndices: number[];
  totalMatches: number;
  skippedRecords: number;
  truncated: boolean;
}

export class JsonlIndexCancelledError extends Error {
  constructor() {
    super("JSONL indexing was canceled.");
    this.name = "JsonlIndexCancelledError";
  }
}

export function openOrBuildJsonlIndex(
  filePath: string,
  storagePath: string,
  onProgress?: (scannedBytes: number, totalBytes: number) => void,
  isCancelled: () => boolean = () => false
): Promise<JsonlFileIndex> {
  const resolvedPath = path.resolve(filePath);
  return buildOrReadIndex(resolvedPath, storagePath, onProgress, isCancelled);
}

async function buildOrReadIndex(
  filePath: string,
  storagePath: string,
  onProgress: ((scannedBytes: number, totalBytes: number) => void) | undefined,
  isCancelled: () => boolean
): Promise<JsonlFileIndex> {
  const sourceStat = await stat(filePath);
  if (!sourceStat.isFile()) {
    throw new Error("JSONL indexing requires a regular file.");
  }
  if (!Number.isSafeInteger(sourceStat.size)) {
    throw new Error("This file is too large for JSON Studio's JSONL index.");
  }

  await mkdir(storagePath, { recursive: true });
  const fileHash = createHash("sha256").update(filePath).digest("hex");
  await ensureSourcePathMetadata(storagePath, fileHash, filePath);
  await maybeCleanupOrphanedIndexes(storagePath);
  const sourceHash = createHash("sha256")
    .update(`${sourceStat.size}\0${sourceStat.mtimeMs}\0${sourceStat.ctimeMs}`)
    .digest("hex")
    .slice(0, 20);
  const indexPath = path.join(storagePath, `${fileHash}-${sourceHash}.idx`);
  const cached = await readCachedIndex(
    indexPath,
    filePath,
    sourceStat.size,
    sourceStat.mtimeMs,
    sourceStat.ctimeMs
  );
  if (cached) {
    await cleanupSupersededIndexes(storagePath, fileHash, indexPath, sourceStat.ctimeMs);
    return cached;
  }
  checkCancellation(isCancelled);

  const tempPath = `${indexPath}.${randomBytes(8).toString("hex")}.tmp`;
  let indexHandle: FileHandle | undefined;
  let published = false;
  try {
    indexHandle = await open(tempPath, "wx");
    await writeAt(indexHandle, createHeader(sourceStat.size, sourceStat.mtimeMs, sourceStat.ctimeMs, 0), 0);

    let fileOffset = 0n;
    let lineStart = 0n;
    let lineLength = 0n;
    let lineNumber = 1;
    let lineHasContent = false;
    let recordCount = 0;
    let indexOffset = HEADER_SIZE;
    let lastProgressBytes = 0;
    let pendingEntries: Buffer[] = [];

    const flushEntries = async (): Promise<void> => {
      if (pendingEntries.length === 0) {
        return;
      }
      const batch = Buffer.concat(pendingEntries);
      await writeAt(indexHandle!, batch, indexOffset);
      indexOffset += batch.length;
      pendingEntries = [];
    };

    const addRecord = (recordOffset: bigint, byteLength: bigint): void => {
      if (recordCount >= MAX_INDEXED_RECORDS) {
        throw new Error("This JSONL file contains too many records to index.");
      }
      if (byteLength > 0xffffffffn || lineNumber > MAX_INDEXED_RECORDS) {
        throw new Error(`JSONL record at line ${lineNumber} is too large to index.`);
      }
      const entry = Buffer.alloc(ENTRY_SIZE);
      entry.writeBigUInt64LE(recordOffset, 0);
      entry.writeUInt32LE(Number(byteLength), 8);
      entry.writeUInt32LE(lineNumber, 12);
      pendingEntries.push(entry);
      recordCount += 1;
    };

    for await (const chunk of createReadStream(filePath)) {
      checkCancellation(isCancelled);
      let segmentStart = 0;
      while (segmentStart < chunk.length) {
        const newline = chunk.indexOf(0x0a, segmentStart);
        const segmentEnd = newline === -1 ? chunk.length : newline;
        for (let cursor = segmentStart; cursor < segmentEnd; cursor += 1) {
          const byte = chunk[cursor];
          if (byte !== 0x20 && byte !== 0x09 && byte !== 0x0d) {
            lineHasContent = true;
            break;
          }
        }
        lineLength += BigInt(segmentEnd - segmentStart);

        if (newline === -1) {
          break;
        }
        if (lineHasContent) {
          addRecord(lineStart, lineLength);
        }
        lineNumber += 1;
        lineStart = fileOffset + BigInt(newline + 1);
        lineLength = 0n;
        lineHasContent = false;
        segmentStart = newline + 1;
      }

      fileOffset += BigInt(chunk.length);
      if (fileOffset - BigInt(lastProgressBytes) >= 4n * 1024n * 1024n) {
        lastProgressBytes = Number(fileOffset);
        onProgress?.(lastProgressBytes, sourceStat.size);
      }
      if (pendingEntries.length >= 2048) {
        await flushEntries();
      }
    }

    checkCancellation(isCancelled);
    if (lineHasContent) {
      addRecord(lineStart, lineLength);
    }
    await flushEntries();

    const finalStat = await stat(filePath);
    if (
      finalStat.size !== sourceStat.size ||
      finalStat.mtimeMs !== sourceStat.mtimeMs ||
      finalStat.ctimeMs !== sourceStat.ctimeMs
    ) {
      throw new Error("The JSONL file changed while it was being indexed. Run the preview again.");
    }
    checkCancellation(isCancelled);
    await writeAt(
      indexHandle,
      createHeader(sourceStat.size, sourceStat.mtimeMs, sourceStat.ctimeMs, recordCount),
      0
    );
    await indexHandle.sync();
    await indexHandle.close();
    indexHandle = undefined;
    checkCancellation(isCancelled);
    try {
      await rename(tempPath, indexPath);
    } catch (error) {
      if (!isFileExists(error) && !isFileBusy(error)) {
        throw error;
      }
      const concurrentIndex = await readCachedIndex(
        indexPath,
        filePath,
        sourceStat.size,
        sourceStat.mtimeMs,
        sourceStat.ctimeMs
      );
      if (!concurrentIndex) {
        throw error;
      }
      return concurrentIndex;
    }
    published = true;
    await cleanupSupersededIndexes(storagePath, fileHash, indexPath, sourceStat.ctimeMs);
    onProgress?.(sourceStat.size, sourceStat.size);
    return {
      filePath,
      indexPath,
      sourceSize: sourceStat.size,
      sourceMtimeMs: sourceStat.mtimeMs,
      sourceCtimeMs: sourceStat.ctimeMs,
      recordCount
    };
  } finally {
    if (indexHandle) {
      await indexHandle.close();
    }
    if (!published) {
      await unlinkIfPresent(tempPath);
    }
  }
}

async function readCachedIndex(
  indexPath: string,
  filePath: string,
  sourceSize: number,
  sourceMtimeMs: number,
  sourceCtimeMs: number
): Promise<JsonlFileIndex | undefined> {
  let handle: FileHandle;
  try {
    handle = await open(indexPath, "r");
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw error;
  }

  try {
    const header = Buffer.alloc(HEADER_SIZE);
    await readAt(handle, header, 0);
    const recordCount = Number(header.readBigUInt64LE(32));
    const fileStat = await handle.stat();
    if (
      !header.subarray(0, INDEX_MAGIC.length).equals(INDEX_MAGIC) ||
      header.readBigUInt64LE(8) !== BigInt(sourceSize) ||
      header.readDoubleLE(16) !== sourceMtimeMs ||
      header.readDoubleLE(24) !== sourceCtimeMs ||
      !Number.isSafeInteger(recordCount) ||
      fileStat.size !== HEADER_SIZE + recordCount * ENTRY_SIZE
    ) {
      throw new Error(`The cached JSONL index is invalid: ${indexPath}`);
    }
    return { filePath, indexPath, sourceSize, sourceMtimeMs, sourceCtimeMs, recordCount };
  } finally {
    await handle.close();
  }
}

async function cleanupSupersededIndexes(
  storagePath: string,
  fileHash: string,
  currentIndexPath: string,
  sourceCtimeMs: number
): Promise<void> {
  const prefix = `${fileHash}-`;
  const currentName = path.basename(currentIndexPath);
  const entries = await readdir(storagePath, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith(prefix) || !entry.name.endsWith(".idx")) {
      continue;
    }
    const sourceHash = entry.name.slice(prefix.length, -".idx".length);
    if (entry.name === currentName || !/^[a-f0-9]{20}$/.test(sourceHash)) {
      continue;
    }

    const stalePath = path.join(storagePath, entry.name);
    let handle: FileHandle | undefined;
    let stale = false;
    try {
      handle = await open(stalePath, "r");
      const header = Buffer.alloc(HEADER_SIZE);
      const { bytesRead } = await handle.read(header, 0, HEADER_SIZE, 0);
      if (
        bytesRead === HEADER_SIZE &&
        header.subarray(0, INDEX_MAGIC.length).equals(INDEX_MAGIC)
      ) {
        const indexedCtimeMs = header.readDoubleLE(24);
        stale = Number.isFinite(indexedCtimeMs) && indexedCtimeMs < sourceCtimeMs;
      }
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
    } finally {
      if (handle) {
        await handle.close();
      }
    }

    if (!stale) {
      continue;
    }
    try {
      await unlink(stalePath);
    } catch (error) {
      if (isMissingFile(error)) {
        continue;
      }
      if (isFileBusy(error)) {
        console.warn("JSON Studio skipped removal of an in-use stale JSONL index.");
        continue;
      }
      throw error;
    }
  }
}

async function ensureSourcePathMetadata(
  storagePath: string,
  fileHash: string,
  filePath: string
): Promise<void> {
  const metadataPath = path.join(storagePath, `${fileHash}.source.json`);
  const existingPath = await readSourcePathMetadata(metadataPath, fileHash);
  if (existingPath !== undefined) {
    if (existingPath !== filePath) {
      throw new Error(`The JSONL source-path metadata conflicts with ${filePath}.`);
    }
    return;
  }

  const tempPath = `${metadataPath}.${randomBytes(8).toString("hex")}.tmp`;
  let handle: FileHandle | undefined;
  try {
    handle = await open(tempPath, "wx");
    await handle.writeFile(`${JSON.stringify({ version: 1, filePath })}\n`, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    try {
      await rename(tempPath, metadataPath);
    } catch (error) {
      if (!isFileExists(error) && !isFileBusy(error)) {
        throw error;
      }
      const concurrentPath = await readSourcePathMetadata(metadataPath, fileHash);
      if (concurrentPath !== filePath) {
        throw new Error(`The JSONL source-path metadata conflicts with ${filePath}.`);
      }
    }
  } finally {
    if (handle) {
      await handle.close();
    }
    await unlinkIfPresent(tempPath);
  }
}

async function readSourcePathMetadata(
  metadataPath: string,
  fileHash: string
): Promise<string | undefined> {
  let content: string;
  try {
    content = await readFile(metadataPath, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw error;
  }

  let metadata: unknown;
  try {
    metadata = JSON.parse(content);
  } catch {
    throw new Error(`The JSONL source-path metadata is invalid: ${metadataPath}`);
  }
  if (
    typeof metadata !== "object" ||
    metadata === null ||
    !("version" in metadata) ||
    metadata.version !== 1 ||
    !("filePath" in metadata) ||
    typeof metadata.filePath !== "string" ||
    path.resolve(metadata.filePath) !== metadata.filePath ||
    createHash("sha256").update(metadata.filePath).digest("hex") !== fileHash
  ) {
    throw new Error(`The JSONL source-path metadata is invalid: ${metadataPath}`);
  }
  return metadata.filePath;
}

async function maybeCleanupOrphanedIndexes(storagePath: string): Promise<void> {
  const resolvedStoragePath = path.resolve(storagePath);
  const now = Date.now();
  const lastCleanup = lastOrphanCleanupByStorage.get(resolvedStoragePath) ?? 0;
  if (now - lastCleanup < ORPHAN_CLEANUP_INTERVAL_MS) {
    return;
  }
  await cleanupOrphanedJsonlIndexes(resolvedStoragePath, now);
  lastOrphanCleanupByStorage.set(resolvedStoragePath, now);
}

export async function cleanupOrphanedJsonlIndexes(
  storagePath: string,
  now = Date.now()
): Promise<void> {
  if (!Number.isFinite(now)) {
    throw new RangeError("The orphan cleanup time must be finite.");
  }
  const metadataEntries = await readdir(storagePath, { withFileTypes: true });
  const indexesBySource = new Map<string, typeof metadataEntries>();
  for (const entry of metadataEntries) {
    const indexMatch = /^([a-f0-9]{64})-[a-f0-9]{20}\.idx$/.exec(entry.name);
    if (!entry.isFile() || !indexMatch) {
      continue;
    }
    const indexes = indexesBySource.get(indexMatch[1]) ?? [];
    indexes.push(entry);
    indexesBySource.set(indexMatch[1], indexes);
  }

  for (const metadataEntry of metadataEntries) {
    const metadataMatch = /^([a-f0-9]{64})\.source\.json$/.exec(metadataEntry.name);
    if (!metadataEntry.isFile() || !metadataMatch) {
      continue;
    }

    const fileHash = metadataMatch[1];
    const metadataPath = path.join(storagePath, metadataEntry.name);
    const filePath = await readSourcePathMetadata(metadataPath, fileHash);
    if (filePath === undefined || !(await isSourcePathMissing(filePath))) {
      continue;
    }

    for (const indexEntry of indexesBySource.get(fileHash) ?? []) {
      const indexPath = path.join(storagePath, indexEntry.name);
      let indexStat: Awaited<ReturnType<typeof stat>>;
      try {
        indexStat = await stat(indexPath);
      } catch (error) {
        if (isMissingFile(error)) {
          continue;
        }
        if (isFileBusy(error)) {
          console.warn("JSON Studio skipped checking an in-use orphaned JSONL index.");
          continue;
        }
        throw error;
      }
      if (indexStat.mtimeMs > now - ORPHAN_INDEX_RETENTION_MS) {
        continue;
      }
      if (!(await isSourcePathMissing(filePath))) {
        break;
      }

      try {
        await unlink(indexPath);
      } catch (error) {
        if (isMissingFile(error)) {
          continue;
        }
        if (isFileBusy(error)) {
          console.warn("JSON Studio skipped removal of an in-use orphaned JSONL index.");
          continue;
        }
        throw error;
      }
    }
  }
}

async function isSourcePathMissing(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return false;
  } catch (error) {
    if (isMissingPath(error)) {
      return true;
    }
    if (isFileBusy(error)) {
      console.warn("JSON Studio kept an index because its source path could not be checked.");
      return false;
    }
    throw error;
  }
}

export async function readJsonlPage(
  index: JsonlFileIndex,
  pageNumber: number,
  options: JsonlPageOptions = {}
): Promise<JsonlPage> {
  const limits = getPageLimits(options);
  if (!Number.isInteger(pageNumber) || pageNumber < 0) {
    throw new RangeError("JSONL page limits and page number must be positive integers.");
  }

  const pageCount = Math.ceil(index.recordCount / limits.pageSize);
  if (pageNumber >= pageCount && !(pageCount === 0 && pageNumber === 0)) {
    throw new RangeError("The requested JSONL page is out of range.");
  }
  const start = pageNumber * limits.pageSize;
  const count = Math.min(limits.pageSize, index.recordCount - start);
  const records = await readJsonlRecordsByIndex(
    index,
    Array.from({ length: count }, (_value, offset) => start + offset),
    options
  );
  return { pageNumber, pageCount, totalRecords: index.recordCount, records };
}

export async function readJsonlRecordsByIndex(
  index: JsonlFileIndex,
  recordIndices: readonly number[],
  options: JsonlPageOptions = {}
): Promise<JsonlIndexedRecord[]> {
  const limits = getPageLimits(options);
  if (recordIndices.length > limits.pageSize) {
    throw new RangeError("The requested JSONL record set exceeds the page size.");
  }
  if (
    recordIndices.some(
      (recordIndex) =>
        !Number.isInteger(recordIndex) || recordIndex < 0 || recordIndex >= index.recordCount
    )
  ) {
    throw new RangeError("The requested JSONL record index is out of range.");
  }
  let indexHandle: FileHandle | undefined;
  let dataHandle: FileHandle | undefined;
  try {
    dataHandle = await open(index.filePath, "r");
    await verifySource(index, dataHandle);
    indexHandle = await openVerifiedIndex(index, dataHandle);
    const entries = Buffer.alloc(recordIndices.length * ENTRY_SIZE);
    let runStart = 0;
    while (runStart < recordIndices.length) {
      let runEnd = runStart + 1;
      while (
        runEnd < recordIndices.length &&
        recordIndices[runEnd] === recordIndices[runEnd - 1] + 1
      ) {
        runEnd += 1;
      }
      await readAtWithSourceVerification(
        index,
        dataHandle,
        indexHandle,
        entries.subarray(runStart * ENTRY_SIZE, runEnd * ENTRY_SIZE),
        HEADER_SIZE + recordIndices[runStart] * ENTRY_SIZE
      );
      runStart = runEnd;
    }

    const records: JsonlIndexedRecord[] = [];
    let pageBytes = 0;
    for (let offset = 0; offset < recordIndices.length; offset += 1) {
      const entryOffset = offset * ENTRY_SIZE;
      const recordIndex = recordIndices[offset];
      const byteOffset = entries.readBigUInt64LE(entryOffset);
      const byteLength = entries.readUInt32LE(entryOffset + 8);
      const lineNumber = entries.readUInt32LE(entryOffset + 12);
      const tooLarge =
        byteLength > limits.maxRecordBytes || pageBytes + byteLength > limits.maxPageBytes;
      if (tooLarge) {
        records.push({
          index: recordIndex,
          lineNumber,
          text: "",
          summary: "Record exceeds the page preview byte limit",
          fields: [],
          error: "This record is too large to preview in the current page.",
          tooLarge: true
        });
        continue;
      }

      const bytes = Buffer.alloc(byteLength);
      await readAtWithSourceVerification(
        index,
        dataHandle,
        dataHandle,
        bytes,
        safeNumber(byteOffset)
      );
      pageBytes += byteLength;
      let text = bytes.toString("utf8");
      if (text.endsWith("\r")) {
        text = text.slice(0, -1);
      }
      try {
        const value: unknown = JSON.parse(text);
        records.push({
          index: recordIndex,
          lineNumber,
          text,
          summary: summarize(value),
          fields: getDisplayFields(value),
          tooLarge: false
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        records.push({
          index: recordIndex,
          lineNumber,
          text,
          summary: `Invalid JSON: ${message.slice(0, 100)}`,
          fields: [],
          error: message,
          tooLarge: false
        });
      }
    }
    await verifySource(index, dataHandle);
    return records;
  } finally {
    if (indexHandle) {
      await indexHandle.close();
    }
    if (dataHandle) {
      await dataHandle.close();
    }
  }
}

export async function searchJsonlIndex(
  index: JsonlFileIndex,
  query: string,
  options: JsonlSearchOptions = {}
): Promise<JsonlSearchResult> {
  const normalizedQuery = query.trim().toLowerCase();
  const maxRecordBytes = options.maxRecordBytes ?? DEFAULT_MAX_RECORD_BYTES;
  const maxResults = options.maxResults ?? DEFAULT_MAX_SEARCH_RESULTS;
  if (!normalizedQuery) {
    throw new RangeError("JSONL search requires a non-empty query.");
  }
  if (!Number.isInteger(maxRecordBytes) || maxRecordBytes < 1 || !Number.isInteger(maxResults) || maxResults < 1) {
    throw new RangeError("JSONL search limits must be positive integers.");
  }

  const isCancelled = options.isCancelled ?? (() => false);
  const matches: number[] = [];
  let totalMatches = 0;
  let skippedRecords = 0;
  let scannedRecords = 0;
  let indexHandle: FileHandle | undefined;
  let dataHandle: FileHandle | undefined;
  try {
    dataHandle = await open(index.filePath, "r");
    await verifySource(index, dataHandle);
    indexHandle = await openVerifiedIndex(index, dataHandle);
    while (scannedRecords < index.recordCount) {
      checkCancellation(isCancelled);
      const batchCount = Math.min(SEARCH_INDEX_BATCH_SIZE, index.recordCount - scannedRecords);
      const entries = Buffer.alloc(batchCount * ENTRY_SIZE);
      await readAtWithSourceVerification(
        index,
        dataHandle,
        indexHandle,
        entries,
        HEADER_SIZE + scannedRecords * ENTRY_SIZE
      );
      for (let offset = 0; offset < batchCount; offset += 1) {
        checkCancellation(isCancelled);
        const entryOffset = offset * ENTRY_SIZE;
        const recordIndex = scannedRecords + offset;
        const byteOffset = entries.readBigUInt64LE(entryOffset);
        const byteLength = entries.readUInt32LE(entryOffset + 8);
        if (byteLength > maxRecordBytes) {
          skippedRecords += 1;
          continue;
        }

        const bytes = Buffer.alloc(byteLength);
        await readAtWithSourceVerification(
          index,
          dataHandle,
          dataHandle,
          bytes,
          safeNumber(byteOffset)
        );
        if (bytes.toString("utf8").toLowerCase().includes(normalizedQuery)) {
          totalMatches += 1;
          if (matches.length < maxResults) {
            matches.push(recordIndex);
          }
        }
      }
      scannedRecords += batchCount;
      await options.onProgress?.(scannedRecords, index.recordCount);
      await verifySource(index, dataHandle);
    }
    await verifySource(index, dataHandle);
    return {
      recordIndices: matches,
      totalMatches,
      skippedRecords,
      truncated: totalMatches > matches.length
    };
  } finally {
    if (indexHandle) {
      await indexHandle.close();
    }
    if (dataHandle) {
      await dataHandle.close();
    }
  }
}

function getPageLimits(options: JsonlPageOptions): {
  pageSize: number;
  maxRecordBytes: number;
  maxPageBytes: number;
} {
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const maxRecordBytes = options.maxRecordBytes ?? DEFAULT_MAX_RECORD_BYTES;
  const maxPageBytes = options.maxPageBytes ?? DEFAULT_MAX_PAGE_BYTES;
  if (
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    !Number.isInteger(maxRecordBytes) ||
    maxRecordBytes < 1 ||
    !Number.isInteger(maxPageBytes) ||
    maxPageBytes < 1
  ) {
    throw new RangeError("JSONL page limits must be positive integers.");
  }
  return { pageSize, maxRecordBytes, maxPageBytes };
}

function createHeader(
  sourceSize: number,
  sourceMtimeMs: number,
  sourceCtimeMs: number,
  recordCount: number
): Buffer {
  const header = Buffer.alloc(HEADER_SIZE);
  INDEX_MAGIC.copy(header);
  header.writeBigUInt64LE(BigInt(sourceSize), 8);
  header.writeDoubleLE(sourceMtimeMs, 16);
  header.writeDoubleLE(sourceCtimeMs, 24);
  header.writeBigUInt64LE(BigInt(recordCount), 32);
  return header;
}

async function verifySource(index: JsonlFileIndex, handle: FileHandle): Promise<void> {
  const openedFile = await handle.stat();
  let currentPath: Awaited<ReturnType<typeof stat>>;
  try {
    currentPath = await stat(index.filePath);
  } catch (error) {
    if (isMissingFile(error)) {
      throw new Error("The JSONL file changed after indexing. Run the preview again.");
    }
    throw error;
  }
  const matchesIndex = (file: Awaited<ReturnType<typeof stat>>): boolean =>
    file.size === index.sourceSize &&
    file.mtimeMs === index.sourceMtimeMs &&
    file.ctimeMs === index.sourceCtimeMs;
  if (!matchesIndex(openedFile) || !matchesIndex(currentPath)) {
    throw new Error("The JSONL file changed after indexing. Run the preview again.");
  }
}

async function writeAt(handle: FileHandle, buffer: Buffer, position: number): Promise<void> {
  let written = 0;
  while (written < buffer.length) {
    const result = await handle.write(buffer, written, buffer.length - written, position + written);
    if (result.bytesWritten === 0) {
      throw new Error("Unable to write the JSONL index.");
    }
    written += result.bytesWritten;
  }
}

async function openVerifiedIndex(
  index: JsonlFileIndex,
  dataHandle: FileHandle
): Promise<FileHandle> {
  try {
    return await open(index.indexPath, "r");
  } catch (error) {
    if (isMissingFile(error)) {
      await verifySource(index, dataHandle);
    }
    throw error;
  }
}

async function readAt(handle: FileHandle, buffer: Buffer, position: number): Promise<void> {
  let read = 0;
  while (read < buffer.length) {
    const result = await handle.read(buffer, read, buffer.length - read, position + read);
    if (result.bytesRead === 0) {
      throw new Error("The JSONL index or source file ended unexpectedly.");
    }
    read += result.bytesRead;
  }
}

async function readAtWithSourceVerification(
  index: JsonlFileIndex,
  dataHandle: FileHandle,
  handle: FileHandle,
  buffer: Buffer,
  position: number
): Promise<void> {
  try {
    await readAt(handle, buffer, position);
  } catch (error) {
    await verifySource(index, dataHandle);
    throw error;
  }
}

function safeNumber(offset: bigint): number {
  const value = Number(offset);
  if (!Number.isSafeInteger(value)) {
    throw new Error("The JSONL record offset cannot be represented safely.");
  }
  return value;
}

function summarize(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return `Array with ${value.length} items`;
  }
  if (typeof value === "object") {
    return `Object with ${Object.keys(value).length} properties`;
  }
  return typeof value;
}

function getDisplayFields(value: unknown): Array<{ key: string; value: string }> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }

  return Object.entries(value)
    .slice(0, JSONL_DISPLAY_FIELD_LIMIT)
    .map(([key, fieldValue]) => {
      const formatted =
        typeof fieldValue === "string" ? fieldValue : JSON.stringify(fieldValue) ?? String(fieldValue);
      return {
        key,
        value:
          formatted.length > MAX_DISPLAY_CELL_LENGTH
            ? `${formatted.slice(0, MAX_DISPLAY_CELL_LENGTH - 3)}...`
            : formatted
      };
    });
}

export function mergeJsonlDisplayColumns(
  currentColumns: readonly string[],
  records: readonly Pick<JsonlIndexedRecord, "fields">[]
): string[] {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const key of currentColumns) {
    if (columns.length >= JSONL_DISPLAY_FIELD_LIMIT) {
      return columns;
    }
    if (!seen.has(key)) {
      columns.push(key);
      seen.add(key);
    }
  }

  for (const record of records) {
    for (const field of record.fields) {
      if (columns.length >= JSONL_DISPLAY_FIELD_LIMIT) {
        return columns;
      }
      if (!seen.has(field.key)) {
        columns.push(field.key);
        seen.add(field.key);
      }
    }
  }
  return columns;
}

export function getJsonlColumnSampleIndices(
  recordCount: number,
  pageSize: number,
  sampleLimit: number
): number[] {
  if (
    !Number.isSafeInteger(recordCount) ||
    !Number.isSafeInteger(pageSize) ||
    !Number.isSafeInteger(sampleLimit) ||
    recordCount < 0 ||
    pageSize < 1 ||
    sampleLimit < 1
  ) {
    throw new RangeError("JSONL column sampling limits must be positive integers.");
  }

  const remainingCount = Math.max(0, recordCount - pageSize);
  const sampleCount = Math.min(remainingCount, sampleLimit);
  if (sampleCount === 0) {
    return [];
  }
  if (sampleCount === 1) {
    return [pageSize];
  }

  return Array.from({ length: sampleCount }, (_value, index) =>
    pageSize + Math.round((index * (remainingCount - 1)) / (sampleCount - 1))
  );
}

async function unlinkIfPresent(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if (!isMissingFile(error)) {
      throw error;
    }
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isMissingPath(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    ["ENOENT", "ENOTDIR"].includes(String(error.code))
  );
}

function isFileExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}

function isFileBusy(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    ["EBUSY", "EACCES", "EPERM"].includes(String(error.code))
  );
}

function checkCancellation(isCancelled: () => boolean): void {
  if (isCancelled()) {
    throw new JsonlIndexCancelledError();
  }
}
