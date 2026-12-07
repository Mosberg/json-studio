const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");

test("generates nonce-protected Workbench HTML with valid client script", async () => {
  const source = await readFile(path.join(root, "src", "workbench-html.ts"), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText;
  const htmlModule = { exports: {} };
  new Function("module", "exports", compiled)(htmlModule, htmlModule.exports);

  const html = htmlModule.exports.workbenchHtml(
    "vscode-webview-resource://brand",
    "vscode-webview-resource:",
    "tree",
    "test-nonce"
  );
  const scriptStart = html.indexOf('<script nonce="test-nonce">');
  const scriptBodyStart = html.indexOf(">", scriptStart) + 1;
  const scriptBodyEnd = html.indexOf("</script>", scriptBodyStart);
  assert.ok(scriptStart >= 0);
  assert.ok(scriptBodyEnd > scriptBodyStart);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /data-view="nodeGraph"/);
  assert.match(html, /id="settings-form"/);
  new vm.Script(html.slice(scriptBodyStart, scriptBodyEnd));
});
