const fs = require("node:fs/promises");
const path = require("node:path");
const { Resvg } = require("@resvg/resvg-js");

const root = path.resolve(__dirname, "..");
const media = path.join(root, "media");
const sourcePath = path.join(media, "favicon.svg");
const outputs = new Map([
  ["icon-256.png", 256],
  ["icon.png", 128],
  ["favicon.png", 64],
  ["favicon-48.png", 48],
  ["favicon-32.png", 32],
  ["favicon-16.png", 16]
]);
const icoSizes = [16, 32, 48, 64];

async function main() {
  const source = await fs.readFile(sourcePath, "utf8");
  const rendered = new Map();
  for (const [fileName, size] of outputs) {
    const png = renderPng(source, size);
    await fs.writeFile(path.join(media, fileName), png);
    rendered.set(size, png);
  }
  await fs.writeFile(
    path.join(media, "favicon.ico"),
    createIco(icoSizes.map((size) => ({ size, png: rendered.get(size) })))
  );
  console.log(`Generated ${outputs.size} transparent PNG icons and a ${icoSizes.length}-size ICO.`);
}

function renderPng(source, size) {
  const image = new Resvg(source, {
    fitTo: { mode: "width", value: size },
    background: "rgba(0, 0, 0, 0)"
  }).render();
  return image.asPng();
}

function createIco(images) {
  const headerSize = 6;
  const entrySize = 16;
  let dataOffset = headerSize + entrySize * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(entrySize);
    entry[0] = size === 256 ? 0 : size;
    entry[1] = size === 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(dataOffset, 12);
    dataOffset += png.length;
    return entry;
  });
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

main().catch((error) => {
  console.error("Failed to generate JSON Studio media assets:", error);
  process.exitCode = 1;
});
