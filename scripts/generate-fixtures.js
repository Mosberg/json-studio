const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const fixtureRoot = path.join(root, "test-fixtures");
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
const eventTypes = ["created", "updated", "reviewed", "archived"];
const regions = ["north", "south", "east", "west"];
const services = ["catalog", "orders", "profiles", "analytics"];
const baseTime = Date.UTC(2025, 0, 1);

function createRecord(sequence, format, tier) {
  return {
    id: `event-${String(sequence).padStart(7, "0")}`,
    sequence,
    format,
    sizeTier: tier.name,
    timestamp: new Date(baseTime + sequence * 60_000).toISOString(),
    event: eventTypes[(sequence - 1) % eventTypes.length],
    service: services[(sequence - 1) % services.length],
    status: sequence % 9 === 0 ? "warning" : "ok",
    active: sequence % 2 === 0,
    durationMs: (sequence * 37) % 12_000,
    payload: {
      region: regions[(sequence - 1) % regions.length],
      amount: Number(((sequence % 10_000) * 0.37).toFixed(2)),
      tags: ["synthetic", eventTypes[(sequence - 1) % eventTypes.length]],
      metrics: {
        attempts: (sequence % 5) + 1,
        score: (sequence % 1_000) / 10
      },
      context: sequence % 4 === 0 ? null : `context-${sequence % 100}`
    }
  };
}

function createRecords(count, format, tier) {
  return Array.from({ length: count }, (_, index) =>
    createRecord(index + 1, format, tier)
  );
}

function renderDocument(records, format, tier) {
  const document = {
    metadata: {
      fixture: "JSON Studio synthetic sample",
      format,
      sizeTier: tier.name,
      targetBytes: tier.targetBytes
    },
    records
  };
  let text = JSON.stringify(document, null, 2);

  if (format !== "jsonc") {
    return `${text}\n`;
  }

  if (records.length > 0) {
    const arrayClose = text.lastIndexOf("\n  ]");
    const recordClose = text.lastIndexOf("\n    }", arrayClose);
    if (arrayClose < 0 || recordClose < 0) {
      throw new Error("Unable to add JSONC trailing commas to the generated document.");
    }

    const afterRecordClose = recordClose + "\n    }".length;
    text = `${text.slice(0, afterRecordClose)},${text.slice(afterRecordClose)}`;
  }
  const rootClose = text.lastIndexOf("\n}");
  if (rootClose < 0) {
    throw new Error("Unable to locate the JSONC document's closing brace.");
  }

  text = `${text.slice(0, rootClose)},${text.slice(rootClose)}`;
  return `// JSONC sample: comments and trailing commas are intentional.\n${text}\n`;
}

function buildDocumentFixture(format, tier) {
  const sampleCount = 128;
  const emptyBytes = Buffer.byteLength(renderDocument([], format.name, tier));
  const sampleBytes = Buffer.byteLength(
    renderDocument(createRecords(sampleCount, format.name, tier), format.name, tier)
  );
  const averageRecordBytes = (sampleBytes - emptyBytes) / sampleCount;
  if (averageRecordBytes <= 0) {
    throw new Error(`Unable to estimate generated ${format.name} record size.`);
  }

  let count = Math.max(
    1,
    Math.ceil((tier.targetBytes - emptyBytes) / averageRecordBytes)
  );
  let text = renderDocument(createRecords(count, format.name, tier), format.name, tier);
  let size = Buffer.byteLength(text);
  while (size < tier.targetBytes) {
    count += Math.max(1, Math.ceil((tier.targetBytes - size) / averageRecordBytes));
    text = renderDocument(createRecords(count, format.name, tier), format.name, tier);
    size = Buffer.byteLength(text);
  }

  return text;
}

function buildLineFixture(format, tier) {
  const lines = [];
  let bytes = 0;
  let sequence = 1;
  while (bytes < tier.targetBytes) {
    const line = JSON.stringify(createRecord(sequence, format.name, tier));
    lines.push(line);
    bytes += Buffer.byteLength(line) + 1;
    sequence += 1;
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  let generated = 0;
  for (const format of formats) {
    const directory = path.join(fixtureRoot, format.name);
    await fs.mkdir(directory, { recursive: true });

    for (const tier of tiers) {
      const filePath = path.join(directory, `${tier.name}${format.extension}`);
      const text = format.lineDelimited
        ? buildLineFixture(format, tier)
        : buildDocumentFixture(format, tier);
      await fs.writeFile(filePath, text, "utf8");
      generated += 1;
      console.log(`${path.relative(root, filePath)} (${Buffer.byteLength(text)} bytes)`);
    }
  }

  console.log(`Generated ${generated} synthetic JSON fixture files.`);
}

main().catch((error) => {
  console.error("Failed to generate JSON Studio test fixtures:", error);
  process.exitCode = 1;
});
