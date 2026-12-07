import { createReadStream } from "node:fs";
import { StringDecoder } from "node:string_decoder";

export interface JsonlRecord {
  lineNumber: number;
  text: string;
  summary: string;
  error?: string;
}

export interface JsonlPreview {
  records: JsonlRecord[];
  truncated: boolean;
}

export interface JsonlPreviewOptions {
  maxRecords?: number;
  maxLineBytes?: number;
  maxTotalBytes?: number;
  maxScanBytes?: number;
}

const DEFAULT_MAX_RECORDS = 200;
const DEFAULT_MAX_LINE_BYTES = 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_SCAN_BYTES = 8 * 1024 * 1024;

export async function readJsonlPreview(
  filePath: string,
  options: JsonlPreviewOptions = {}
): Promise<JsonlPreview> {
  const maxRecords = options.maxRecords ?? DEFAULT_MAX_RECORDS;
  const maxLineBytes = options.maxLineBytes ?? DEFAULT_MAX_LINE_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  const maxScanBytes = options.maxScanBytes ?? DEFAULT_MAX_SCAN_BYTES;
  if (
    !Number.isInteger(maxRecords) ||
    maxRecords < 1 ||
    !Number.isInteger(maxLineBytes) ||
    maxLineBytes < 1 ||
    !Number.isInteger(maxTotalBytes) ||
    maxTotalBytes < 1 ||
    !Number.isInteger(maxScanBytes) ||
    maxScanBytes < 1
  ) {
    throw new RangeError("JSONL preview limits must be positive integers.");
  }

  const stream = createReadStream(filePath);
  const decoder = new StringDecoder("utf8");
  const records: JsonlRecord[] = [];
  let pendingParts: string[] = [];
  let pendingBytes = 0;
  let previewBytes = 0;
  let scannedBytes = 0;
  let lineNumber = 0;
  let truncated = false;
  let done = false;

  const consumeLine = (rawLine: string, byteLength: number): void => {
    lineNumber += 1;
    let text = rawLine;
    let lineBytes = byteLength;
    if (text.endsWith("\r")) {
      text = text.slice(0, -1);
      lineBytes -= 1;
    }
    if (text.trim().length === 0) {
      return;
    }

    if (records.length >= maxRecords || previewBytes + lineBytes > maxTotalBytes) {
      truncated = true;
      done = true;
      return;
    }

    try {
      const value: unknown = JSON.parse(text);
      records.push({ lineNumber, text, summary: summarize(value) });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      records.push({
        lineNumber,
        text,
        summary: `Invalid JSON: ${message.slice(0, 100)}`,
        error: message
      });
    }
    previewBytes += lineBytes;
  };

  const consumeText = (text: string): void => {
    let start = 0;
    while (!done) {
      const newline = text.indexOf("\n", start);
      const end = newline === -1 ? text.length : newline;
      const part = text.slice(start, end);
      pendingParts.push(part);
      pendingBytes += Buffer.byteLength(part, "utf8");
      if (pendingBytes > maxLineBytes) {
        throw new Error(`JSONL record at line ${lineNumber + 1} exceeds the ${maxLineBytes}-byte preview limit.`);
      }

      if (newline === -1) {
        break;
      }
      consumeLine(pendingParts.join(""), pendingBytes);
      pendingParts = [];
      pendingBytes = 0;
      start = newline + 1;
    }
  };

  try {
    for await (const chunk of stream) {
      const availableBytes = maxScanBytes - scannedBytes;
      if (chunk.byteLength > availableBytes) {
        if (availableBytes > 0) {
          consumeText(decoder.write(chunk.subarray(0, availableBytes)));
        }
        truncated = true;
        done = true;
        break;
      }
      scannedBytes += chunk.byteLength;
      consumeText(decoder.write(chunk));
      if (done) {
        break;
      }
    }

    if (!done) {
      consumeText(decoder.end());
      if (!done && pendingParts.length > 0) {
        consumeLine(pendingParts.join(""), pendingBytes);
      }
    }
  } finally {
    stream.destroy();
  }

  return { records, truncated };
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
