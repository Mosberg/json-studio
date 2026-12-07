const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { validateReleaseTag } = require("../scripts/validate-release-tag");

const root = path.resolve(__dirname, "..");

test("accepts only a release tag matching the extension version", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const expectedTag = `v${manifest.version}`;
  const mismatchedTag = `${expectedTag}-wrong`;

  assert.equal(validateReleaseTag(expectedTag, manifest.version), expectedTag);
  assert.throws(
    () => validateReleaseTag(mismatchedTag, manifest.version),
    /must match package version/
  );
  assert.throws(() => validateReleaseTag("", manifest.version), /GITHUB_REF_NAME is required/);
});

test("validates the release tag from the GitHub Actions environment", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const validatorPath = path.join(root, "scripts", "validate-release-tag.js");
  const expectedTag = `v${manifest.version}`;
  const mismatchedTag = `${expectedTag}-wrong`;
  const valid = spawnSync(process.execPath, [validatorPath], {
    cwd: root,
    env: { ...process.env, GITHUB_REF_NAME: expectedTag },
    encoding: "utf8"
  });
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, new RegExp(`Validated release tag ${expectedTag}`));

  const invalid = spawnSync(process.execPath, [validatorPath], {
    cwd: root,
    env: { ...process.env, GITHUB_REF_NAME: mismatchedTag },
    encoding: "utf8"
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /must match package version/);
});
