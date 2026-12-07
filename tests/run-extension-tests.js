const path = require("node:path");
const os = require("node:os");
const { mkdtemp, rm } = require("node:fs/promises");
const { runTests } = require("@vscode/test-electron");

async function main() {
  const versionArgument = process.argv.find((argument) => argument.startsWith("--version="));
  const requestedVersion = versionArgument?.slice("--version=".length);
  const profileDirectory = await mkdtemp(path.join(os.tmpdir(), "json-studio-vscode-test-"));
  try {
    await runTests({
      extensionDevelopmentPath: path.resolve(__dirname, ".."),
      extensionTestsPath: path.resolve(__dirname, "extension", "index.js"),
      ...(requestedVersion
        ? {
            version: requestedVersion,
            extensionTestsEnv: { JSON_STUDIO_EXPECT_VSCODE_VERSION: requestedVersion }
          }
        : {}),
      launchArgs: [
        `--user-data-dir=${path.join(profileDirectory, "user-data")}`,
        `--extensions-dir=${path.join(profileDirectory, "extensions")}`,
        "--disable-gpu",
        "--no-sandbox"
      ]
    });
  } finally {
    await rm(profileDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("VS Code extension-host tests failed:", error);
  process.exitCode = 1;
});
