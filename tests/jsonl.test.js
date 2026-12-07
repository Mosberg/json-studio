const assert = require("node:assert/strict");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { readJsonlPreview } = require("../dist/jsonl.js");

async function createJsonlFile(t, text) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "json-studio-jsonl-"));
  const filePath = path.join(directory, "records.jsonl");
  await writeFile(filePath, text, "utf8");
  t.after(() => rm(directory, { recursive: true, force: true }));
  return filePath;
}

test("reads records independently and retains malformed lines as errors", async (t) => {
  const filePath = await createJsonlFile(t, '{"id":1}\r\n\r\n{broken}\ntrue');

  const preview = await readJsonlPreview(filePath);

  assert.deepEqual(
    preview.records.map((record) => record.lineNumber),
    [1, 3, 4]
  );
  assert.equal(preview.records[0].summary, "Object with 1 properties");
  assert.match(preview.records[1].error, /JSON/);
  assert.equal(preview.records[2].summary, "boolean");
  assert.equal(preview.truncated, false);
});

test("stops at the record limit and marks the preview as truncated", async (t) => {
  const filePath = await createJsonlFile(t, "1\n2\n3\n");

  const preview = await readJsonlPreview(filePath, { maxRecords: 2 });

  assert.deepEqual(preview.records.map((record) => record.text), ["1", "2"]);
  assert.equal(preview.truncated, true);
});

test("stops before exceeding the total preview byte budget", async (t) => {
  const filePath = await createJsonlFile(t, "1\n2\n");

  const preview = await readJsonlPreview(filePath, { maxTotalBytes: 1 });

  assert.deepEqual(preview.records.map((record) => record.text), ["1"]);
  assert.equal(preview.truncated, true);
});

test("caps the number of source bytes scanned, including blank lines", async (t) => {
  const filePath = await createJsonlFile(t, "\n".repeat(100));

  const preview = await readJsonlPreview(filePath, { maxScanBytes: 16 });

  assert.deepEqual(preview.records, []);
  assert.equal(preview.truncated, true);
});

test("enforces the per-record byte limit", async (t) => {
  const filePath = await createJsonlFile(t, `"${"x".repeat(40)}"`);

  await assert.rejects(
    readJsonlPreview(filePath, { maxLineBytes: 16 }),
    /record at line 1 exceeds the 16-byte preview limit/
  );
});

test("decodes UTF-8 characters split across stream chunks", async (t) => {
  const text = JSON.stringify("é".repeat(40000));
  const filePath = await createJsonlFile(t, `${text}\nnull\n`);

  const preview = await readJsonlPreview(filePath);

  assert.equal(preview.records.length, 2);
  assert.equal(preview.records[0].summary, "string");
  assert.equal(preview.records[1].summary, "null");
});
