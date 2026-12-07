const assert = require("node:assert/strict");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vscode = require("vscode");

async function run() {
  const extension = vscode.extensions.getExtension("Mosberg.json-studio");
  assert.ok(extension, "JSON Studio should be available in the Extension Development Host.");

  const originalCreateStatusBarItem = vscode.window.createStatusBarItem;
  let pathStatusItem;
  vscode.window.createStatusBarItem = function (...args) {
    pathStatusItem = originalCreateStatusBarItem.apply(vscode.window, args);
    return pathStatusItem;
  };
  const expectedVersion = process.env.JSON_STUDIO_EXPECT_VSCODE_VERSION;
  if (expectedVersion) {
    assert.equal(
      vscode.version,
      expectedVersion,
      `The test host should run the requested VS Code version ${expectedVersion}.`
    );
  }

  try {
    await extension.activate();
  } finally {
    vscode.window.createStatusBarItem = originalCreateStatusBarItem;
  }
  assert.equal(extension.isActive, true, "JSON Studio should activate successfully.");
  assert.ok(pathStatusItem, "JSON Studio should create its cursor-path status item.");

  const commands = await vscode.commands.getCommands(true);
  for (const command of [
    "jsonStudio.formatDocument",
    "jsonStudio.repairDocument",
    "jsonStudio.sortKeys",
    "jsonStudio.copyPath",
    "jsonStudio.escape",
    "jsonStudio.unescape",
    "jsonStudio.openExplorer",
    "jsonStudio.openWorkbench",
    "jsonStudio.previewJsonl"
  ]) {
    assert.ok(commands.includes(command), `Expected contributed command ${command}.`);
  }

  const document = await vscode.workspace.openTextDocument({
    language: "json",
    content: '{"name":"studio","version":1}'
  });
  const editor = await vscode.window.showTextDocument(document);

  await vscode.commands.executeCommand("jsonStudio.formatDocument");
  assert.equal(
    editor.document.getText().replace(/\r\n/g, "\n"),
    '{\n  "name": "studio",\n  "version": 1\n}'
  );

  const jsoncDocument = await vscode.workspace.openTextDocument({
    language: "jsonc",
    content: '{// retained comment\n"key":1,}'
  });
  const jsoncEditor = await vscode.window.showTextDocument(jsoncDocument);
  await vscode.commands.executeCommand("jsonStudio.formatDocument");
  assert.match(jsoncEditor.document.getText(), /\/\/ retained comment/);
  assert.match(jsoncEditor.document.getText(), /"key": 1/);
  assert.match(jsoncEditor.document.getText(), /,\s*}/);
  const formattedJsoncText = jsoncEditor.document.getText();
  const originalShowErrorMessage = vscode.window.showErrorMessage;
  let repairError;
  vscode.window.showErrorMessage = async (message) => {
    repairError = message;
  };
  try {
    await vscode.commands.executeCommand("jsonStudio.repairDocument");
  } finally {
    vscode.window.showErrorMessage = originalShowErrorMessage;
  }
  assert.equal(jsoncEditor.document.getText(), formattedJsoncText);
  assert.match(repairError, /cannot preserve JSONC comments/);
  let sortError;
  vscode.window.showErrorMessage = async (message) => {
    sortError = message;
  };
  try {
    await vscode.commands.executeCommand("jsonStudio.sortKeys");
  } finally {
    vscode.window.showErrorMessage = originalShowErrorMessage;
  }
  assert.equal(jsoncEditor.document.getText(), formattedJsoncText);
  assert.match(sortError, /requires strict JSON/);

  const repairableDocument = await vscode.workspace.openTextDocument({
    language: "json",
    content: "{name: 'studio'}"
  });
  const repairableEditor = await vscode.window.showTextDocument(repairableDocument);
  await vscode.commands.executeCommand("jsonStudio.repairDocument");
  assert.equal(JSON.parse(repairableEditor.document.getText()).name, "studio");

  const unsortedDocument = await vscode.workspace.openTextDocument({
    language: "json",
    content: '{"z":0,"a":1}'
  });
  const unsortedEditor = await vscode.window.showTextDocument(unsortedDocument);
  await vscode.commands.executeCommand("jsonStudio.sortKeys");
  assert.equal(
    unsortedEditor.document.getText().replace(/\r\n/g, "\n"),
    '{\n  "a": 1,\n  "z": 0\n}\n'
  );

  const escapedDocument = await vscode.workspace.openTextDocument({
    language: "json",
    content: JSON.stringify({ text: 'line\n"quoted"' })
  });
  const escapedEditor = await vscode.window.showTextDocument(escapedDocument);
  const valueStart = escapedEditor.document.getText().indexOf("line");
  const valueEnd = escapedEditor.document.getText().indexOf('"}', valueStart);
  escapedEditor.selection = new vscode.Selection(
    escapedEditor.document.positionAt(valueStart),
    escapedEditor.document.positionAt(valueEnd)
  );
  const originalEscapedDocumentText = escapedEditor.document.getText();
  const selectedText = escapedEditor.document.getText(escapedEditor.selection);
  const escapedSelectedText = JSON.stringify(selectedText).slice(1, -1);
  await vscode.commands.executeCommand("jsonStudio.escape");
  assert.equal(
    escapedEditor.document.getText(),
    originalEscapedDocumentText.replace(selectedText, escapedSelectedText)
  );
  const escapedSelectionStart = escapedEditor.document.getText().indexOf(escapedSelectedText);
  escapedEditor.selection = new vscode.Selection(
    escapedEditor.document.positionAt(escapedSelectionStart),
    escapedEditor.document.positionAt(escapedSelectionStart + escapedSelectedText.length)
  );
  await vscode.commands.executeCommand("jsonStudio.unescape");
  assert.equal(escapedEditor.document.getText(), originalEscapedDocumentText);

  const wholeDocumentText = escapedEditor.document.getText();
  const documentStart = escapedEditor.document.positionAt(0);
  escapedEditor.selection = new vscode.Selection(documentStart, documentStart);
  await vscode.commands.executeCommand("jsonStudio.escape");
  assert.equal(
    escapedEditor.document.getText(),
    JSON.stringify(wholeDocumentText).slice(1, -1)
  );
  const unescapeDocumentStart = escapedEditor.document.positionAt(0);
  escapedEditor.selection = new vscode.Selection(unescapeDocumentStart, unescapeDocumentStart);
  await vscode.commands.executeCommand("jsonStudio.unescape");
  assert.equal(escapedEditor.document.getText(), wholeDocumentText);

  const jsoncEscapeText = '{// retained\n"value": 1,}';
  const jsoncEscapeDocument = await vscode.workspace.openTextDocument({
    language: "jsonc",
    content: jsoncEscapeText
  });
  const jsoncEscapeEditor = await vscode.window.showTextDocument(jsoncEscapeDocument);
  const jsoncDocumentStart = jsoncEscapeEditor.document.positionAt(0);
  jsoncEscapeEditor.selection = new vscode.Selection(jsoncDocumentStart, jsoncDocumentStart);
  await vscode.commands.executeCommand("jsonStudio.escape");
  assert.equal(jsoncEscapeEditor.document.getText(), JSON.stringify(jsoncEscapeText).slice(1, -1));
  const jsoncUnescapeStart = jsoncEscapeEditor.document.positionAt(0);
  jsoncEscapeEditor.selection = new vscode.Selection(jsoncUnescapeStart, jsoncUnescapeStart);
  await vscode.commands.executeCommand("jsonStudio.unescape");
  assert.equal(jsoncEscapeEditor.document.getText(), jsoncEscapeText);

  const invalidEscapeText = String.raw`{"value":"\q"}`;
  const invalidEscapeDocument = await vscode.workspace.openTextDocument({
    language: "json",
    content: invalidEscapeText
  });
  const invalidEscapeEditor = await vscode.window.showTextDocument(invalidEscapeDocument);
  const invalidEscapeStart = invalidEscapeText.indexOf("\\q");
  invalidEscapeEditor.selection = new vscode.Selection(
    invalidEscapeEditor.document.positionAt(invalidEscapeStart),
    invalidEscapeEditor.document.positionAt(invalidEscapeStart + 2)
  );
  let unescapeError;
  vscode.window.showErrorMessage = async (message) => {
    unescapeError = message;
  };
  try {
    await vscode.commands.executeCommand("jsonStudio.unescape");
  } finally {
    vscode.window.showErrorMessage = originalShowErrorMessage;
  }
  assert.equal(invalidEscapeEditor.document.getText(), invalidEscapeText);
  assert.match(unescapeError, /^JSON Studio:/);

  const explorerEditor = await vscode.window.showTextDocument(jsoncDocument);
  const originalCreateWebviewPanel = vscode.window.createWebviewPanel;
  let explorerPanel;
  let explorerData;
  let explorerMessageHandler;
  let workbenchMessages = [];
  vscode.window.createWebviewPanel = function (...args) {
    explorerPanel = originalCreateWebviewPanel.apply(vscode.window, args);
    const originalPostMessage = explorerPanel.webview.postMessage;
    explorerPanel.webview.postMessage = function (message) {
      workbenchMessages.push(message);
      if (message.type === "data") {
        explorerData = message;
      }
      return originalPostMessage.call(explorerPanel.webview, message);
    };
    const originalOnDidReceiveMessage = explorerPanel.webview.onDidReceiveMessage;
    explorerPanel.webview.onDidReceiveMessage = function (listener) {
      explorerMessageHandler = listener;
      return originalOnDidReceiveMessage.call(explorerPanel.webview, listener);
    };
    return explorerPanel;
  };
  try {
    await vscode.commands.executeCommand("jsonStudio.openExplorer");
    assert.ok(
      await waitForTab("JSON Studio Workbench"),
      "The Explorer should open for a valid JSONC document."
    );
    assert.ok(
      await waitForExplorerData(() => explorerData),
      "The Explorer should receive the parsed nodes."
    );
    assert.match(explorerPanel.webview.html, /role="tree" aria-label="JSON nodes"/);
    assert.match(explorerPanel.webview.html, /data-start-tab="tree"/);
    assert.match(explorerPanel.webview.html, /data-view="graph"/);
    assert.match(explorerPanel.webview.html, /data-view="nodeGraph"/);
    assert.match(explorerPanel.webview.html, /event\.key === "ArrowDown"/);
    assert.match(explorerPanel.webview.html, /event\.key === "ArrowUp"/);
    assert.match(explorerPanel.webview.html, /event\.key === "Home"/);
    assert.match(explorerPanel.webview.html, /event\.key === "End"/);
    const keyNode = explorerData.nodes.find((node) => node.label === "key");
    assert.ok(keyNode, 'The Explorer should include the "key" node.');
    assert.equal(keyNode.pointer, "/key");

    await explorerMessageHandler({
      type: "select",
      offset: keyNode.offset,
      length: keyNode.length
    });
    assert.equal(explorerEditor.document.offsetAt(explorerEditor.selection.start), keyNode.offset);
    assert.equal(
      explorerEditor.document.offsetAt(explorerEditor.selection.end),
      keyNode.offset + keyNode.length
    );

    const clipboard = vscode.env.clipboard;
    const previousClipboard = await clipboard.readText();
    try {
      await explorerMessageHandler({ type: "copyPointer", nodeId: keyNode.id });
      assert.equal(await clipboard.readText(), "/key");
      await explorerMessageHandler({ type: "copyValue", nodeId: keyNode.id });
      assert.equal(await clipboard.readText(), "1");
    } finally {
      await clipboard.writeText(previousClipboard);
    }

    const changed = await explorerEditor.edit((edit) =>
      edit.insert(explorerEditor.document.positionAt(0), " ")
    );
    assert.equal(changed, true);
    const unchangedPosition = explorerEditor.document.positionAt(0);
    explorerEditor.selection = new vscode.Selection(unchangedPosition, unchangedPosition);
    const selectionBeforeStaleNode = {
      start: explorerEditor.document.offsetAt(explorerEditor.selection.start),
      end: explorerEditor.document.offsetAt(explorerEditor.selection.end)
    };
    const originalExplorerShowWarningMessage = vscode.window.showWarningMessage;
    const clipboardBeforeStaleNode = await vscode.env.clipboard.readText();
    let staleNodeWarning;
    vscode.window.showWarningMessage = async (message) => {
      staleNodeWarning = message;
    };
    try {
      await explorerMessageHandler({
        type: "select",
        offset: keyNode.offset,
        length: keyNode.length
      });
      await clipboard.writeText("unchanged clipboard");
      await explorerMessageHandler({ type: "copyPointer", nodeId: keyNode.id });
      assert.equal(await clipboard.readText(), "unchanged clipboard");
      await explorerMessageHandler({ type: "copyValue", nodeId: keyNode.id });
      assert.equal(await clipboard.readText(), "unchanged clipboard");
    } finally {
      vscode.window.showWarningMessage = originalExplorerShowWarningMessage;
      await vscode.env.clipboard.writeText(clipboardBeforeStaleNode);
    }
    assert.equal(
      explorerEditor.document.offsetAt(explorerEditor.selection.start),
      selectionBeforeStaleNode.start
    );
    assert.equal(
      explorerEditor.document.offsetAt(explorerEditor.selection.end),
      selectionBeforeStaleNode.end
    );
    assert.match(staleNodeWarning, /Workbench is out of date/);

    explorerPanel = undefined;
    explorerData = undefined;
    explorerMessageHandler = undefined;
    workbenchMessages = [];
    await vscode.commands.executeCommand("jsonStudio.openWorkbench");
    assert.ok(
      await waitForTab("JSON Studio Workbench"),
      "The full Workbench command should open its webview."
    );
    assert.ok(
      await waitForExplorerData(() => explorerData),
      "The Workbench should receive nodes and its current settings."
    );
    assert.match(explorerPanel.webview.html, /data-start-tab="tools"/);
    assert.ok(Number.isInteger(explorerData.settings.editableMaxMB));
    assert.ok(Number.isInteger(explorerData.settings.explorerMaxNodes));
    const textBeforeWorkbenchCommand = explorerEditor.document.getText();
    await explorerMessageHandler({ type: "runCommand", action: "format" });
    assert.notEqual(explorerEditor.document.getText(), textBeforeWorkbenchCommand);
    assert.match(explorerEditor.document.getText(), /\/\/ retained comment/);
    assert.ok(
      workbenchMessages.some((message) => message.type === "actionComplete"),
      "The Workbench should report command completion."
    );
    await explorerMessageHandler({
      type: "saveSettings",
      editableMaxMB: 101,
      explorerMaxNodes: 5000,
      target: "user"
    });
    assert.ok(
      workbenchMessages.some((message) => message.type === "settingsError"),
      "The Workbench should report invalid settings instead of persisting them."
    );
    await explorerMessageHandler({ type: "runCommand", action: "__proto__" });
    assert.ok(
      workbenchMessages.some((message) => message.type === "actionError"),
      "The Workbench should reject commands outside its allowlist."
    );
  } finally {
    vscode.window.createWebviewPanel = originalCreateWebviewPanel;
  }

  const invalidDocument = await vscode.workspace.openTextDocument({
    language: "json",
    content: '{"key":'
  });
  const invalidEditor = await vscode.window.showTextDocument(invalidDocument);
  const invalidText = invalidEditor.document.getText();
  let commandError;
  vscode.window.showErrorMessage = async (message) => {
    commandError = message;
  };
  try {
    await vscode.commands.executeCommand("jsonStudio.formatDocument");
  } finally {
    vscode.window.showErrorMessage = originalShowErrorMessage;
  }
  assert.equal(invalidEditor.document.getText(), invalidText);
  assert.match(commandError, /Invalid JSON/);

  const jsonStudioConfiguration = vscode.workspace.getConfiguration("jsonStudio");
  const previousEditableMaxMB = jsonStudioConfiguration.inspect("editableMaxMB")?.globalValue;
  const originalShowWarningMessage = vscode.window.showWarningMessage;
  const warnings = [];
  vscode.window.showWarningMessage = async (message) => {
    warnings.push(message);
  };
  try {
    await jsonStudioConfiguration.update(
      "editableMaxMB",
      1,
      vscode.ConfigurationTarget.Global
    );
    const maxBytes = 1024 * 1024;
    const prefix = '{"data":"';
    const suffix = '"}';
    const oversizedText =
      prefix + "x".repeat(maxBytes - prefix.length - suffix.length + 1) + suffix;
    const oversizedDocument = await vscode.workspace.openTextDocument({
      language: "json",
      content: oversizedText
    });
    const oversizedEditor = await vscode.window.showTextDocument(oversizedDocument);
    await vscode.commands.executeCommand("jsonStudio.formatDocument");
    assert.equal(oversizedEditor.document.getText(), oversizedText);
    assert.match(warnings[0], /1 MiB transformation limit/);

    await vscode.commands.executeCommand("jsonStudio.openExplorer");
    assert.match(warnings[1], /Explorer is limited to 1 MiB/);
  } finally {
    vscode.window.showWarningMessage = originalShowWarningMessage;
    await jsonStudioConfiguration.update(
      "editableMaxMB",
      previousEditableMaxMB,
      vscode.ConfigurationTarget.Global
    );
  }

  const pathDocument = await vscode.workspace.openTextDocument({
    language: "jsonc",
    content: '{// path through JSONC\n"a/b":{"~key":[1]}}'
  });
  const pathEditor = await vscode.window.showTextDocument(pathDocument);
  const pathOffset = pathEditor.document.getText().indexOf("1");
  const pathPosition = pathEditor.document.positionAt(pathOffset);
  pathEditor.selection = new vscode.Selection(pathPosition, pathPosition);
  assert.equal(
    await waitForStatusText(pathStatusItem, "$(symbol-field) JSON /a~1b/~0key/0"),
    "$(symbol-field) JSON /a~1b/~0key/0"
  );
  const rootPosition = pathEditor.document.positionAt(0);
  pathEditor.selection = new vscode.Selection(rootPosition, rootPosition);
  assert.equal(
    await waitForStatusText(pathStatusItem, "$(symbol-field) JSON /"),
    "$(symbol-field) JSON /"
  );
  pathEditor.selection = new vscode.Selection(pathPosition, pathPosition);
  const originalShowQuickPick = vscode.window.showQuickPick;
  const clipboard = vscode.env.clipboard;
  const previousClipboard = await clipboard.readText();
  let pathFormat = "pointer";
  vscode.window.showQuickPick = async () => ({
    label: pathFormat === "pointer" ? "JSON Pointer" : "JSONPath",
    value: pathFormat
  });
  try {
    await vscode.commands.executeCommand("jsonStudio.copyPath");
    assert.equal(await clipboard.readText(), "/a~1b/~0key/0");

    pathFormat = "jsonpath";
    await vscode.commands.executeCommand("jsonStudio.copyPath");
    assert.equal(await clipboard.readText(), '$["a/b"]["~key"][0]');

    pathEditor.selection = new vscode.Selection(rootPosition, rootPosition);
    await vscode.commands.executeCommand("jsonStudio.copyPath");
    assert.equal(await clipboard.readText(), "$");
  } finally {
    vscode.window.showQuickPick = originalShowQuickPick;
    await clipboard.writeText(previousClipboard);
  }

  const schemaDirectory = await mkdtemp(path.join(os.tmpdir(), "json-studio-schema-test-"));
  const schemaPath = path.join(schemaDirectory, "schema.json");
  const jsonPath = path.join(schemaDirectory, "schema-test.json");
  const jsoncPath = path.join(schemaDirectory, "schema-test.jsonc");
  const completionJsonPath = path.join(schemaDirectory, "completion-test.json");
  const completionJsoncPath = path.join(schemaDirectory, "completion-test.jsonc");
  const jsonConfiguration = vscode.workspace.getConfiguration("json");
  const previousSchemas = jsonConfiguration.inspect("schemas")?.globalValue;
  try {
    await writeFile(
      schemaPath,
      JSON.stringify({
        type: "object",
        required: ["name"],
        properties: { name: { type: "string" } }
      }),
      "utf8"
    );
    await writeFile(jsonPath, '{"age":1}', "utf8");
    await writeFile(jsoncPath, '{// valid JSONC\n"age":1,}', "utf8");
    await writeFile(completionJsonPath, "{}", "utf8");
    await writeFile(completionJsoncPath, "{}", "utf8");
    await jsonConfiguration.update(
      "schemas",
      [
        ...(Array.isArray(previousSchemas) ? previousSchemas : []),
        {
          fileMatch: ["*.json", "*.jsonc"],
          url: vscode.Uri.file(schemaPath).toString()
        }
      ],
      vscode.ConfigurationTarget.Global
    );

    for (const filePath of [jsonPath, jsoncPath]) {
      const schemaDocument = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
      await vscode.window.showTextDocument(schemaDocument);
      const diagnostics = await waitForSchemaDiagnostic(schemaDocument.uri);
      assert.ok(
        diagnostics.some((diagnostic) => /Missing property "name"/.test(diagnostic.message)),
        `VS Code should report a schema error for ${path.basename(filePath)}. Got: ${diagnostics
          .map((diagnostic) => `${diagnostic.source ?? "unknown"}: ${diagnostic.message}`)
          .join("; ")}`
      );
    }

    for (const filePath of [completionJsonPath, completionJsoncPath]) {
      const completionDocument = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
      await vscode.window.showTextDocument(completionDocument);
      const completions = await waitForSchemaCompletion(
        completionDocument.uri,
        new vscode.Position(0, 1)
      );
      assert.ok(
        completions.some((item) => item.label === "name"),
        `VS Code should offer the schema property "name" for ${path.basename(filePath)}.`
      );
    }
  } finally {
    await jsonConfiguration.update(
      "schemas",
      previousSchemas,
      vscode.ConfigurationTarget.Global
    );
    await removeDirectoryWithRetries(schemaDirectory);
  }

  const directory = await mkdtemp(path.join(os.tmpdir(), "json-studio-extension-test-"));
  const originalCreateJsonlPanel = vscode.window.createWebviewPanel;
  const jsonlMessages = [];
  let jsonlPanel;
  let jsonlMessageHandler;
  vscode.window.createWebviewPanel = function (...args) {
    jsonlPanel = originalCreateJsonlPanel.apply(vscode.window, args);
    const originalPostMessage = jsonlPanel.webview.postMessage;
    jsonlPanel.webview.postMessage = function (message) {
      jsonlMessages.push(message);
      return originalPostMessage.call(jsonlPanel.webview, message);
    };
    const originalOnDidReceiveMessage = jsonlPanel.webview.onDidReceiveMessage;
    jsonlPanel.webview.onDidReceiveMessage = function (listener) {
      jsonlMessageHandler = listener;
      return originalOnDidReceiveMessage.call(jsonlPanel.webview, listener);
    };
    return jsonlPanel;
  };
  try {
    const jsonlPath = path.join(directory, "records.jsonl");
    const records = Array.from({ length: 60 }, (_value, index) =>
      JSON.stringify(index === 59 ? { laterField: "sampled" } : { id: index })
    );
    await writeFile(jsonlPath, records.join("\n"), "utf8");
    await vscode.commands.executeCommand("jsonStudio.previewJsonl", vscode.Uri.file(jsonlPath));
    assert.equal(typeof jsonlMessageHandler, "function");
    await jsonlMessageHandler({ type: "page", pageNumber: 0, searchId: 0 });
    const firstPage = await waitForMessage(jsonlMessages, "pageData");
    assert.ok(firstPage, `No initial page message was sent; got ${jsonlMessages.map((message) => message.type).join(", ")}.`);
    assert.deepEqual(firstPage.columns, ["id"]);
    const clipboard = vscode.env.clipboard;
    const previousClipboard = await clipboard.readText();
    try {
      await jsonlMessageHandler({ type: "copy", recordIndex: firstPage.records[0].index });
      assert.equal(await clipboard.readText(), records[0]);
    } finally {
      await clipboard.writeText(previousClipboard);
    }
    const sampledColumns = await waitForMessage(jsonlMessages, "columnData");
    assert.ok(sampledColumns, `No sampled column message was sent; got ${jsonlMessages.map((message) => message.type).join(", ")}.`);
    assert.deepEqual(sampledColumns.columns, ["id", "laterField"]);
    assert.ok(
      jsonlMessages.findIndex((message) => message.type === "pageData") <
        jsonlMessages.findIndex((message) => message.type === "columnData"),
      "The first page should be sent before the background column sample."
    );
  } finally {
    vscode.window.createWebviewPanel = originalCreateJsonlPanel;
    jsonlPanel?.dispose();
    await removeDirectoryWithRetries(directory);
  }
}

async function waitForTab(label) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const hasTab = vscode.window.tabGroups.all.some((group) =>
      group.tabs.some((tab) => tab.label === label)
    );
    if (hasTab) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return vscode.window.tabGroups.all.some((group) =>
    group.tabs.some((tab) => tab.label === label)
  );
}

async function waitForExplorerData(getData) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const data = getData();
    if (data) {
      return data;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return getData();
}

async function waitForStatusText(statusItem, expectedText) {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (statusItem.text === expectedText) {
      return statusItem.text;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return statusItem.text;
}

async function waitForMessage(messages, type) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const message = messages.find((item) => item.type === type);
    if (message) {
      return message;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return messages.find((item) => item.type === type);
}

async function removeDirectoryWithRetries(directory) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!["EBUSY", "EPERM", "ENOTEMPTY"].includes(error.code) || attempt === 9) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

async function waitForSchemaDiagnostic(uri) {
  const deadline = Date.now() + 5000;
  let diagnostics = [];
  while (Date.now() < deadline) {
    diagnostics = vscode.languages.getDiagnostics(uri);
    if (diagnostics.some((diagnostic) => /Missing property "name"/.test(diagnostic.message))) {
      return diagnostics;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return diagnostics;
}

async function waitForSchemaCompletion(uri, position) {
  const deadline = Date.now() + 5000;
  let items = [];
  while (Date.now() < deadline) {
    const result = await vscode.commands.executeCommand(
      "vscode.executeCompletionItemProvider",
      uri,
      position
    );
    items = Array.isArray(result) ? result : result?.items ?? [];
    if (items.some((item) => item.label === "name")) {
      return items;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return items;
}

async function runWithErrorLogging() {
  try {
    await run();
  } catch (error) {
    console.error("JSON Studio Extension Host test failed:", error);
    throw error;
  }
}

module.exports = { run: runWithErrorLogging };
