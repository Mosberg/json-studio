const fs = require("node:fs");
const path = require("node:path");

function validateReleaseTag(tag, version) {
  if (typeof tag !== "string" || tag.length === 0) {
    throw new Error("GITHUB_REF_NAME is required to validate a release tag.");
  }
  if (typeof version !== "string" || version.length === 0) {
    throw new Error("The extension manifest does not declare a version.");
  }

  const expectedTag = `v${version}`;
  if (tag !== expectedTag) {
    throw new Error(`Release tag '${tag}' must match package version '${expectedTag}'.`);
  }
  return expectedTag;
}

if (require.main === module) {
  try {
    const manifestPath = path.resolve(__dirname, "..", "package.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const tag = validateReleaseTag(process.env.GITHUB_REF_NAME, manifest.version);
    console.log(`Validated release tag ${tag}.`);
  } catch (error) {
    console.error("Unable to validate release tag:", error);
    process.exitCode = 1;
  }
}

module.exports = { validateReleaseTag };
