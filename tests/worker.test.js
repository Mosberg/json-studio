const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { Worker } = require("node:worker_threads");

async function runWorker(request) {
  const worker = new Worker(path.resolve(__dirname, "..", "dist", "worker.js"));
  try {
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Worker test timed out.")), 5000);
      worker.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      worker.once("message", (response) => {
        clearTimeout(timeout);
        resolve(response);
      });
      worker.postMessage({ id: 1, ...request });
    });
  } finally {
    await worker.terminate();
  }
}

test("formats JSONC without discarding comments", async () => {
  const response = await runWorker({ task: "format", text: '{// note\n"key":1,}' });

  assert.equal(response.error, undefined);
  assert.match(response.result, /\/\/ note/);
  assert.match(response.result, /"key": 1/);
});

test("repairs relaxed JSON into strict JSON", async () => {
  const response = await runWorker({ task: "repair", text: "{name: 'studio',}" });

  assert.equal(response.error, undefined);
  assert.deepEqual(JSON.parse(response.result), { name: "studio" });
});

test("refuses to repair JSONC comments that would otherwise be discarded", async () => {
  const response = await runWorker({ task: "repair", text: '{// note\n"name": "studio"}' });

  assert.match(response.error, /cannot preserve JSONC comments/);
  assert.equal(response.result, undefined);
});

test("does not mistake comment-like text inside a string for JSONC comments", async () => {
  const response = await runWorker({
    task: "repair",
    text: "{name: 'https://example.test',}"
  });

  assert.equal(response.error, undefined);
  assert.deepEqual(JSON.parse(response.result), { name: "https://example.test" });
});

test("sorts nested keys while preserving large integer literals", async () => {
  const response = await runWorker({
    task: "sort",
    text: '{"z":900719925474099312345,"a":{"y":2,"b":1}}'
  });

  assert.equal(response.error, undefined);
  assert.match(response.result, /900719925474099312345/);
  assert.ok(response.result.indexOf('"a"') < response.result.indexOf('"z"'));
  assert.ok(response.result.indexOf('"b"') < response.result.indexOf('"y"'));
});

test("refuses to sort JSONC comments or trailing-comma syntax", async () => {
  for (const text of ['{// note\n"key":1}', '{"key":1,}']) {
    const response = await runWorker({ task: "sort", text });

    assert.match(response.error, /requires strict JSON/);
    assert.equal(response.result, undefined);
  }
});

test("limits Explorer output and reports truncation", async () => {
  const response = await runWorker({
    task: "explore",
    text: '{"a":1,"b":2}',
    maxNodes: 2
  });

  assert.equal(response.error, undefined);
  assert.equal(response.result.nodes.length, 2);
  assert.equal(response.result.truncated, true);
});

test("returns parse failures without producing a transformed document", async () => {
  const response = await runWorker({ task: "format", text: '{"key":' });

  assert.match(response.error, /Invalid JSON/);
  assert.equal(response.result, undefined);
});
