const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { Resvg } = require("@resvg/resvg-js");

const root = path.resolve(__dirname, "..");
const media = path.join(root, "media");
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function readPng(fileName) {
  const image = await readFile(path.join(media, fileName));
  assert.ok(image.subarray(0, 8).equals(pngSignature), `${fileName} should be a PNG.`);
  return {
    image,
    width: image.readUInt32BE(16),
    height: image.readUInt32BE(20)
  };
}

test("declares a valid PNG extension icon", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  assert.equal(manifest.icon, "media/icon.png");

  const icon = await readPng("icon.png");
  assert.deepEqual([icon.width, icon.height], [128, 128]);
  const highResolutionIcon = await readPng("icon-256.png");
  assert.deepEqual([highResolutionIcon.width, highResolutionIcon.height], [256, 256]);
});

test("generates transparent PNG icons from the centered 256px SVG source", async () => {
  const source = await readFile(path.join(media, "favicon.svg"), "utf8");
  assert.match(source, /<svg\b[^>]*\bwidth="256"\s+height="256"/);
  assert.doesNotMatch(source, /<rect\b[^>]*\bfill="#(?:101a2a|[0-9a-f]{6})"/i);

  for (const [fileName, size] of [
    ["icon-256.png", 256],
    ["icon.png", 128],
    ["favicon.png", 64],
    ["favicon-48.png", 48],
    ["favicon-32.png", 32],
    ["favicon-16.png", 16]
  ]) {
    const image = new Resvg(source, {
      fitTo: { mode: "width", value: size },
      background: "rgba(0, 0, 0, 0)"
    }).render();
    const png = await readPng(fileName);
    assert.deepEqual([png.width, png.height], [size, size], `${fileName} should be ${size}x${size}.`);
    assert.ok(image.pixels.some((_value, index) => index % 4 === 3 && image.pixels[index] === 0));
    assert.ok(image.pixels.some((_value, index) => index % 4 === 3 && image.pixels[index] > 0));
    assert.deepEqual(png.image, image.asPng(), `${fileName} should match the generated transparent source.`);
  }
});

test("ships a multi-size favicon and illustrative preview image", async () => {
  const icon = await readFile(path.join(media, "favicon.ico"));
  assert.equal(icon.readUInt16LE(0), 0);
  assert.equal(icon.readUInt16LE(2), 1);
  assert.equal(icon.readUInt16LE(4), 4);
  const icoSizes = [16, 32, 48, 64];
  for (const [index, size] of icoSizes.entries()) {
    const entryOffset = 6 + index * 16;
    const offset = icon.readUInt32LE(entryOffset + 12);
    const length = icon.readUInt32LE(entryOffset + 8);
    const fileName = size === 64 ? "favicon.png" : `favicon-${size}.png`;
    assert.equal(icon[entryOffset] || 256, size);
    assert.equal(icon[entryOffset + 1] || 256, size);
    assert.deepEqual(icon.subarray(offset, offset + length), await readFile(path.join(media, fileName)));
  }

  const preview = await readPng("preview.png");
  assert.deepEqual([preview.width, preview.height], [1440, 900]);
  assert.ok((await readFile(path.join(media, "preview.svg"), "utf8")).includes("illustrative"));
});

test("ships editable mark and light/dark wordmarks as SVG", async () => {
  for (const fileName of ["brand-mark.svg", "favicon.svg", "logo-dark.svg", "logo-light.svg"]) {
    const source = await readFile(path.join(media, fileName), "utf8");
    assert.match(source, /<svg\b/);
    assert.match(source, /<title\b/);
    assert.match(source, /<\/svg>\s*$/);
  }
});
