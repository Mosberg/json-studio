const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");

test("contributes the Explorer to JSON and JSONC editor context menus", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const menuItems = manifest.contributes.menus["editor/context"];
  const explorerItem = menuItems.find((item) => item.command === "jsonStudio.openExplorer");
  const workbenchItem = menuItems.find((item) => item.command === "jsonStudio.openWorkbench");

  assert.ok(explorerItem, "The Explorer command should be available from the editor context menu.");
  assert.equal(explorerItem.when, "editorLangId == json || editorLangId == jsonc");
  assert.equal(explorerItem.group, "navigation");
  assert.ok(workbenchItem, "The Workbench command should be available from the editor context menu.");
  assert.equal(workbenchItem.when, "editorLangId == json || editorLangId == jsonc");
  assert.equal(workbenchItem.group, "navigation");
});

test("declares the canonical GitHub repository and an included MIT license", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const license = await readFile(path.join(root, "LICENSE"), "utf8");

  assert.equal(manifest.repository.type, "git");
  assert.equal(manifest.repository.url, "https://github.com/Mosberg/json-studio.git");
  assert.equal(manifest.license, "MIT");
  assert.match(license, /^MIT License/);
});

test("documents the researched capabilities and 48 unique project references", async () => {
  const possible = await readFile(path.join(root, "POSSIBLE.md"), "utf8");
  const repositories = [...possible.matchAll(/\]\(https:\/\/github\.com\/([^/]+\/[^)]+)\)/g)]
    .map((match) => match[1]);

  assert.equal(repositories.length, 48);
  assert.equal(new Set(repositories).size, 48);
  assert.match(possible, /not a promise, release schedule/);
  assert.match(possible, /Workbench foundation/);
});

test("keeps development and roadmap files out of the VSIX", async () => {
  const ignoreRules = await readFile(path.join(root, ".vscodeignore"), "utf8");

  for (const ignoredPath of [
    ".dev/**",
    ".github/**",
    ".code-review-graph/**",
    ".vscode-test/**",
    "node_modules/**",
    "test-fixtures/**",
    "PLAN.md",
    "TODO.md",
    "MISSING.md",
    "MAYBE.md",
    "POSSIBLE.md"
  ]) {
    assert.ok(
      ignoreRules.split(/\r?\n/).includes(ignoredPath),
      `The VSIX should exclude ${ignoredPath}.`
    );
  }
});

test("provides an F5 Extension Host launch configuration", async () => {
  const launch = JSON.parse(
    await readFile(path.join(root, ".vscode", "launch.json"), "utf8")
  );
  const extensionHost = launch.configurations.find(
    (configuration) => configuration.name === "Run JSON Studio Extension"
  );

  assert.ok(extensionHost, "The workspace should provide a named Extension Host launch target.");
  assert.equal(extensionHost.type, "extensionHost");
  assert.equal(extensionHost.request, "launch");
  assert.ok(extensionHost.args.includes("--extensionDevelopmentPath=${workspaceFolder}"));
  assert.equal(extensionHost.preLaunchTask, "npm: compile");
});
