const assert = require("node:assert/strict");
const { readFile, stat } = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { parse: parseJsonc } = require("jsonc-parser");

const root = path.resolve(__dirname, "..");
const tiers = [
  { name: "small", targetBytes: 2 * 1024 },
  { name: "medium", targetBytes: 64 * 1024 },
  { name: "big", targetBytes: 512 * 1024 },
  { name: "large", targetBytes: 2 * 1024 * 1024 }
];
const formats = [
  { name: "json", extension: ".json", lineDelimited: false },
  { name: "jsonc", extension: ".jsonc", lineDelimited: false },
  { name: "jsonl", extension: ".jsonl", lineDelimited: true },
  { name: "ndjson", extension: ".ndjson", lineDelimited: true }
];

for (const format of formats) {
  for (const tier of tiers) {
    test(`validates the ${tier.name} ${format.name} fixture`, async () => {
      const relativePath = path.join(
        "test-fixtures",
        format.name,
        `${tier.name}${format.extension}`
      );
      const filePath = path.join(root, relativePath);
      const [text, fileInfo] = await Promise.all([
        readFile(filePath, "utf8"),
        stat(filePath)
      ]);

      assert.ok(fileInfo.size >= tier.targetBytes);
      assert.ok(fileInfo.size < tier.targetBytes + 16 * 1024);

      if (format.name === "json") {
        const document = JSON.parse(text);
        assert.equal(document.metadata.format, format.name);
        assert.ok(document.records.length > 0);
        return;
      }

      if (format.name === "jsonc") {
        const errors = [];
        const document = parseJsonc(text, errors, { allowTrailingComma: true });
        assert.deepEqual(errors, []);
        assert.match(text, /^\/\/ JSONC sample:/);
        assert.match(text, /,\r?\n  \]/);
        assert.equal(document.metadata.format, format.name);
        assert.ok(document.records.length > 0);
        return;
      }

      assert.ok(text.endsWith("\n"));
      const lines = text.trimEnd().split(/\r?\n/);
      assert.ok(lines.length > 0);
      for (const line of lines) {
        assert.equal(JSON.parse(line).format, format.name);
      }
    });
  }
}
