const assert = require("node:assert/strict");
const { test } = require("node:test");
const { exceedsDocumentSizeLimit } = require("../dist/size-limit.js");

test("accepts a document exactly at its configured MiB limit", () => {
  assert.equal(exceedsDocumentSizeLimit("x".repeat(1024 * 1024), 1), false);
});

test("rejects documents above the configured limit using UTF-8 byte length", () => {
  assert.equal(exceedsDocumentSizeLimit("x".repeat(1024 * 1024 + 1), 1), true);
  assert.equal(exceedsDocumentSizeLimit("é".repeat(512 * 1024 + 1), 1), true);
});
