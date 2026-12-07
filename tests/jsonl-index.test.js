const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdtemp, readFile, readdir, rename, rm, unlink, utimes, writeFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const {
  JsonlIndexCancelledError,
  cleanupOrphanedJsonlIndexes,
  getJsonlColumnSampleIndices,
  mergeJsonlDisplayColumns,
  openOrBuildJsonlIndex,
  readJsonlPage,
  readJsonlRecordsByIndex,
  searchJsonlIndex
} = require("../dist/jsonl-index.js");

async function createFiles(t, text) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "json-studio-index-"));
  const filePath = path.join(directory, "records.jsonl");
  const storagePath = path.join(directory, "index");
  await writeFile(filePath, text, "utf8");
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { filePath, storagePath };
}

test("indexes non-empty lines and reads records by page", async (t) => {
  const { filePath, storagePath } = await createFiles(
    t,
    '{"id":1,"name":"one","meta":{"ok":true}}\n\n{broken}\r\nfalse'
  );
  const index = await openOrBuildJsonlIndex(filePath, storagePath);

  assert.equal(index.recordCount, 3);
  const firstPage = await readJsonlPage(index, 0, { pageSize: 2 });
  assert.deepEqual(firstPage.records.map((record) => record.lineNumber), [1, 3]);
  assert.deepEqual(firstPage.records[0].fields, [
    { key: "id", value: "1" },
    { key: "name", value: "one" },
    { key: "meta", value: '{"ok":true}' }
  ]);
  assert.match(firstPage.records[1].error, /JSON/);

  const lastPage = await readJsonlPage(index, 1, { pageSize: 2 });
  assert.equal(lastPage.pageCount, 2);
  assert.equal(lastPage.records[0].text, "false");
  assert.equal(lastPage.records[0].summary, "boolean");
});

test("displays up to 32 top-level fields from an object record", async (t) => {
  const record = Object.fromEntries(
    Array.from({ length: 40 }, (_value, index) => [`field${index + 1}`, index + 1])
  );
  const { filePath, storagePath } = await createFiles(t, JSON.stringify(record));
  const index = await openOrBuildJsonlIndex(filePath, storagePath);
  const page = await readJsonlPage(index, 0);

  assert.equal(page.records[0].fields.length, 32);
  assert.deepEqual(page.records[0].fields.at(-1), { key: "field32", value: "32" });
});

test("keeps discovered JSONL columns stable across pages and within the display limit", () => {
  const columnsAfterFirstPage = mergeJsonlDisplayColumns([], [
    { fields: [{ key: "id", value: "1" }, { key: "name", value: "first" }] }
  ]);
  const columnsAfterNextPage = mergeJsonlDisplayColumns(columnsAfterFirstPage, [
    { fields: [{ key: "id", value: "2" }, { key: "region", value: "west" }] }
  ]);
  const cappedColumns = mergeJsonlDisplayColumns(
    Array.from({ length: 32 }, (_value, index) => `field${index + 1}`),
    [{ fields: [{ key: "laterField", value: "ignored" }] }]
  );

  assert.deepEqual(columnsAfterFirstPage, ["id", "name"]);
  assert.deepEqual(columnsAfterNextPage, ["id", "name", "region"]);
  assert.equal(cappedColumns.length, 32);
  assert.equal(cappedColumns.includes("laterField"), false);
});

test("samples a bounded, evenly spaced set of records after the first page", () => {
  assert.deepEqual(getJsonlColumnSampleIndices(130, 50, 5), [50, 70, 90, 109, 129]);
  assert.deepEqual(getJsonlColumnSampleIndices(52, 50, 16), [50, 51]);
  assert.deepEqual(getJsonlColumnSampleIndices(50, 50, 16), []);
  const maximumSample = getJsonlColumnSampleIndices(1000, 50, 16);
  assert.equal(maximumSample.length, 16);
  assert.equal(maximumSample[0], 50);
  assert.equal(maximumSample.at(-1), 999);
});

test("reuses a matching on-disk index", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "1\n2\n");
  const first = await openOrBuildJsonlIndex(filePath, storagePath);
  const second = await openOrBuildJsonlIndex(filePath, storagePath);

  assert.equal(second.indexPath, first.indexPath);
  assert.equal(second.recordCount, 2);
});

test("writes atomic source-path metadata safely across concurrent index opens", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "1\n");
  const indexes = await Promise.all(
    Array.from({ length: 8 }, () => openOrBuildJsonlIndex(filePath, storagePath))
  );
  const [first] = indexes;
  const fileHash = createHash("sha256").update(filePath).digest("hex");
  const metadataPath = path.join(storagePath, `${fileHash}.source.json`);
  const metadata = JSON.parse(await readFile(metadataPath, "utf8"));

  assert.ok(indexes.every((index) => index.indexPath === first.indexPath));
  assert.deepEqual(metadata, { version: 1, filePath });
  assert.deepEqual(
    (await readdir(storagePath)).sort(),
    [`${path.basename(first.indexPath)}`, `${fileHash}.source.json`].sort()
  );
});

test("indexes UTF-8 byte offsets across stream chunks", async (t) => {
  const firstRecord = JSON.stringify("é".repeat(35000));
  const { filePath, storagePath } = await createFiles(t, `${firstRecord}\n{"id":2}`);
  const index = await openOrBuildJsonlIndex(filePath, storagePath);

  const page = await readJsonlPage(index, 0, { pageSize: 2 });

  assert.equal(page.records[0].text, firstRecord);
  assert.equal(page.records[1].text, '{"id":2}');
});

test("builds a new index after the source changes", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "1\n");
  const original = await openOrBuildJsonlIndex(filePath, storagePath);
  await new Promise((resolve) => setTimeout(resolve, 25));
  await writeFile(filePath, "1\n2\n3\n", "utf8");
  const updated = await openOrBuildJsonlIndex(filePath, storagePath);

  assert.notEqual(updated.indexPath, original.indexPath);
  assert.equal(updated.recordCount, 3);
  assert.deepEqual(
    (await readdir(storagePath)).filter((name) => name.endsWith(".idx")),
    [path.basename(updated.indexPath)]
  );
  await assert.rejects(readJsonlPage(original, 0), /changed after indexing/);
});

test("cleans only superseded indexes for the source that was rebuilt", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "old\n");
  const otherFilePath = path.join(path.dirname(filePath), "other.jsonl");
  await writeFile(otherFilePath, "other\n", "utf8");
  const original = await openOrBuildJsonlIndex(filePath, storagePath);
  const other = await openOrBuildJsonlIndex(otherFilePath, storagePath);

  await new Promise((resolve) => setTimeout(resolve, 25));
  await writeFile(filePath, "new\n", "utf8");
  const updated = await openOrBuildJsonlIndex(filePath, storagePath);
  const remaining = (await readdir(storagePath))
    .filter((name) => name.endsWith(".idx"))
    .sort();

  assert.notEqual(updated.indexPath, original.indexPath);
  assert.deepEqual(remaining, [path.basename(other.indexPath), path.basename(updated.indexPath)].sort());
  assert.equal((await readJsonlPage(other, 0)).records[0].text, "other");
});

test("keeps an active reader safe while another preview rebuilds the source index", async (t) => {
  const { filePath, storagePath } = await createFiles(t, '"{needle}"\n'.repeat(2048));
  const original = await openOrBuildJsonlIndex(filePath, storagePath);
  let releaseSearch;
  let signalSearchStarted;
  let paused = false;
  const searchStarted = new Promise((resolve) => {
    signalSearchStarted = resolve;
  });
  const searchGate = new Promise((resolve) => {
    releaseSearch = resolve;
  });
  const activeSearch = searchJsonlIndex(original, "needle", {
    onProgress: async () => {
      if (!paused) {
        paused = true;
        signalSearchStarted();
        await searchGate;
      }
    }
  });

  await searchStarted;
  await new Promise((resolve) => setTimeout(resolve, 25));
  await writeFile(filePath, '"updated"\n', "utf8");
  const current = await openOrBuildJsonlIndex(filePath, storagePath);
  releaseSearch();

  await assert.rejects(activeSearch, /changed after indexing/);
  await openOrBuildJsonlIndex(filePath, storagePath);
  assert.deepEqual(
    (await readdir(storagePath)).filter((name) => name.endsWith(".idx")),
    [path.basename(current.indexPath)]
  );
});

test("reclaims only old indexes for deleted source paths", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "orphaned\n");
  const recentFilePath = path.join(path.dirname(filePath), "recent.jsonl");
  const liveFilePath = path.join(path.dirname(filePath), "live.jsonl");
  await writeFile(recentFilePath, "recent\n", "utf8");
  await writeFile(liveFilePath, "live\n", "utf8");
  const orphaned = await openOrBuildJsonlIndex(filePath, storagePath);
  const recent = await openOrBuildJsonlIndex(recentFilePath, storagePath);
  const live = await openOrBuildJsonlIndex(liveFilePath, storagePath);

  await unlink(filePath);
  await unlink(recentFilePath);
  await utimes(orphaned.indexPath, new Date(0), new Date(0));
  await utimes(live.indexPath, new Date(0), new Date(0));
  await cleanupOrphanedJsonlIndexes(storagePath);
  const entries = await readdir(storagePath);

  assert.equal(entries.includes(path.basename(orphaned.indexPath)), false);
  assert.equal(entries.includes(path.basename(recent.indexPath)), true);
  assert.equal(entries.includes(path.basename(live.indexPath)), true);
});

test("does not reuse an index when content changes but mtime is restored", async (t) => {
  const { filePath, storagePath } = await createFiles(t, '{"id":1}\n');
  const fixedTime = new Date("2020-01-01T00:00:00.000Z");
  await utimes(filePath, fixedTime, fixedTime);
  const original = await openOrBuildJsonlIndex(filePath, storagePath);

  await new Promise((resolve) => setTimeout(resolve, 20));
  await writeFile(filePath, '{"id":2}\n', "utf8");
  await utimes(filePath, fixedTime, fixedTime);
  const updated = await openOrBuildJsonlIndex(filePath, storagePath);
  const page = await readJsonlPage(updated, 0);

  assert.equal(updated.sourceMtimeMs, original.sourceMtimeMs);
  assert.notEqual(updated.sourceCtimeMs, original.sourceCtimeMs);
  assert.notEqual(updated.indexPath, original.indexPath);
  assert.equal(page.records[0].text, '{"id":2}');
});

test("cancels a running index build and removes its temporary file", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "{}\n".repeat(50000));
  let cancellationChecks = 0;

  await assert.rejects(
    openOrBuildJsonlIndex(filePath, storagePath, undefined, () => ++cancellationChecks > 2),
    JsonlIndexCancelledError
  );
  assert.ok(cancellationChecks >= 3);
  assert.deepEqual(
    (await readdir(storagePath)).filter((name) => name.endsWith(".idx") || name.endsWith(".tmp")),
    []
  );
});

test("enforces the page byte budget without loading oversized records", async (t) => {
  const { filePath, storagePath } = await createFiles(t, '"large"\n{}');
  const index = await openOrBuildJsonlIndex(filePath, storagePath);

  const page = await readJsonlPage(index, 0, { pageSize: 2, maxPageBytes: 2 });

  assert.equal(page.records[0].tooLarge, true);
  assert.equal(page.records[0].text, "");
  assert.equal(page.records[1].text, "{}");
});

test("rejects a page request after the source changes", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "1\n");
  const index = await openOrBuildJsonlIndex(filePath, storagePath);
  await writeFile(filePath, "updated\n", "utf8");

  await assert.rejects(readJsonlPage(index, 0), /changed after indexing/);
});

test("rejects a page request when the source path is atomically replaced", async (t) => {
  const { filePath, storagePath } = await createFiles(t, "1\n");
  const index = await openOrBuildJsonlIndex(filePath, storagePath);
  const replacementPath = path.join(path.dirname(filePath), "replacement.jsonl");
  await writeFile(replacementPath, "replacement\n", "utf8");
  await rename(replacementPath, filePath);

  await assert.rejects(readJsonlPage(index, 0), /changed after indexing/);
});

test("searches records across the whole file and reads matched records by index", async (t) => {
  const lines = Array.from({ length: 120 }, (_value, index) =>
    JSON.stringify({ id: index, message: [2, 61, 119].includes(index) ? "Needle found" : "other" })
  );
  const { filePath, storagePath } = await createFiles(t, lines.join("\n"));
  const index = await openOrBuildJsonlIndex(filePath, storagePath);

  const result = await searchJsonlIndex(index, "needle");
  const records = await readJsonlRecordsByIndex(index, result.recordIndices);

  assert.deepEqual(result.recordIndices, [2, 61, 119]);
  assert.equal(result.totalMatches, 3);
  assert.equal(result.truncated, false);
  assert.deepEqual(records.map((record) => record.index), [2, 61, 119]);
  assert.ok(records.every((record) => record.text.includes("Needle found")));
});

test("caps retained search results while counting every match", async (t) => {
  const { filePath, storagePath } = await createFiles(t, '"needle"\n'.repeat(8));
  const index = await openOrBuildJsonlIndex(filePath, storagePath);

  const result = await searchJsonlIndex(index, "needle", { maxResults: 3 });

  assert.deepEqual(result.recordIndices, [0, 1, 2]);
  assert.equal(result.totalMatches, 8);
  assert.equal(result.truncated, true);
});

test("skips oversized records and supports canceling a full-file search", async (t) => {
  const oversized = JSON.stringify("needle" + "x".repeat(2048));
  const { filePath, storagePath } = await createFiles(t, `${oversized}\n"needle"\n`);
  const index = await openOrBuildJsonlIndex(filePath, storagePath);

  const result = await searchJsonlIndex(index, "needle", { maxRecordBytes: 1024 });
  assert.deepEqual(result.recordIndices, [1]);
  assert.equal(result.skippedRecords, 1);

  let cancellationChecks = 0;
  await assert.rejects(
    searchJsonlIndex(index, "needle", { isCancelled: () => ++cancellationChecks > 2 }),
    JsonlIndexCancelledError
  );
});
