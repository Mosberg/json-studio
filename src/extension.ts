import * as vscode from "vscode";
import { Worker } from "node:worker_threads";
import { randomBytes } from "node:crypto";
import * as path from "node:path";
import { getLocation } from "jsonc-parser";
import type { ExplorerNode, WorkerRequest, WorkerResponse } from "./protocol";

let nextRequestId = 0;
const documentTextCache = new WeakMap<vscode.TextDocument, { version: number; text: string }>();

export function activate(context: vscode.ExtensionContext): void {
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  status.command = "jsonStudio.copyPath";
  context.subscriptions.push(status);

  const updateStatus = debounce(() => updatePathStatus(status), 120);
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(updateStatus),
    vscode.window.onDidChangeTextEditorSelection(updateStatus)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("jsonStudio.formatDocument", () =>
      transformDocument("format")
    ),
    vscode.commands.registerCommand("jsonStudio.repairDocument", () =>
      transformDocument("repair")
    ),
    vscode.commands.registerCommand("jsonStudio.sortKeys", () => transformDocument("sort")),
    vscode.commands.registerCommand("jsonStudio.copyPath", copyPath),
    vscode.commands.registerCommand("jsonStudio.escape", () => transformSelection("escape")),
    vscode.commands.registerCommand("jsonStudio.unescape", () => transformSelection("unescape")),
    vscode.commands.registerCommand("jsonStudio.openExplorer", openExplorer)
  );

  updateStatus();
}

export function deactivate(): void {}

async function transformDocument(task: "format" | "repair" | "sort"): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isJsonDocument(editor.document)) {
    await vscode.window.showWarningMessage("Open a JSON or JSONC document first.");
    return;
  }

  const limit = vscode.workspace.getConfiguration("jsonStudio").get<number>("editableMaxMB", 10);
  const text = editor.document.getText();
  const documentVersion = editor.document.version;
  if (Buffer.byteLength(text, "utf8") > limit * 1024 * 1024) {
    await vscode.window.showWarningMessage(
      `This document exceeds JSON Studio's ${limit} MiB transformation limit.`
    );
    return;
  }

  try {
    const result = await runWorker(contextWorkerPath(), { task, text });
    if (typeof result !== "string") {
      throw new Error("The JSON worker returned an unexpected result.");
    }
    if (editor.document.version !== documentVersion) {
      throw new Error("The document changed while JSON Studio was processing it. Run the command again.");
    }
    await replaceDocument(editor, result);
  } catch (error) {
    await vscode.window.showErrorMessage(
      `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function transformSelection(task: "escape" | "unescape"): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isJsonDocument(editor.document)) {
    await vscode.window.showWarningMessage("Open a JSON or JSONC document first.");
    return;
  }

  const selection = editor.selection;
  const range = selection.isEmpty
    ? new vscode.Range(
        editor.document.positionAt(0),
        editor.document.positionAt(editor.document.getText().length)
      )
    : selection;
  const source = editor.document.getText(range);

  try {
    const transformed =
      task === "escape"
        ? JSON.stringify(source).slice(1, -1)
        : parseEscapedString(source);
    const changed = await editor.edit((edit) => edit.replace(range, transformed));
    if (!changed) {
      throw new Error("VS Code could not apply the text edit.");
    }
  } catch (error) {
    await vscode.window.showErrorMessage(
      `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function parseEscapedString(source: string): string {
  const parsed: unknown = JSON.parse(`"${source}"`);
  if (typeof parsed !== "string") {
    throw new Error("The selected text is not a valid escaped JSON string.");
  }
  return parsed;
}

async function copyPath(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isJsonDocument(editor.document)) {
    await vscode.window.showWarningMessage("Place the cursor in a JSON or JSONC document.");
    return;
  }

  const choice = await vscode.window.showQuickPick(
    [
      { label: "JSON Pointer", value: "pointer" },
      { label: "JSONPath", value: "jsonpath" }
    ],
    { placeHolder: "Choose a path format to copy" }
  );
  if (!choice) {
    return;
  }

  const pathSegments = getLocationAtCursor(editor);
  const value =
    choice.value === "pointer"
      ? pathSegments.map(escapePointerSegment).map((part) => `/${part}`).join("")
      : pathSegments.reduce<string>(
          (result, segment) =>
            `${result}[${typeof segment === "number" ? segment : JSON.stringify(segment)}]`,
          "$"
        );
  await vscode.env.clipboard.writeText(value);
  await vscode.window.setStatusBarMessage(`Copied ${value || "(root path)"}`, 2000);
}

function getLocationAtCursor(editor: vscode.TextEditor): Array<string | number> {
  const offset = editor.document.offsetAt(editor.selection.active);
  return getLocation(getDocumentText(editor.document), offset).path as Array<string | number>;
}

function updatePathStatus(status: vscode.StatusBarItem): void {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isJsonDocument(editor.document) || editor.document.lineCount > 300000) {
    status.hide();
    return;
  }

  const pathSegments = getLocationAtCursor(editor);
  const pointer = pathSegments.map(escapePointerSegment).map((part) => `/${part}`).join("");
  status.text = `$(symbol-field) JSON ${pointer || "/"}`;
  status.tooltip = "Click to copy the JSON Pointer or JSONPath";
  status.show();
}

async function openExplorer(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isJsonDocument(editor.document)) {
    await vscode.window.showWarningMessage("Open a JSON or JSONC document first.");
    return;
  }

  const maxMB = vscode.workspace.getConfiguration("jsonStudio").get<number>("editableMaxMB", 10);
  const text = editor.document.getText();
  if (Buffer.byteLength(text, "utf8") > maxMB * 1024 * 1024) {
    await vscode.window.showWarningMessage(
      `The Explorer is limited to ${maxMB} MiB documents in this release.`
    );
    return;
  }

  const maxNodes = vscode.workspace
    .getConfiguration("jsonStudio")
    .get<number>("explorerMaxNodes", 5000);
  try {
    const result = await runWorker(contextWorkerPath(), { task: "explore", text, maxNodes });
    if (!isExplorerResult(result)) {
      throw new Error("The JSON worker returned an unexpected Explorer result.");
    }

    const panel = vscode.window.createWebviewPanel(
      "jsonStudio.explorer",
      "JSON Explorer",
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: false }
    );
    panel.webview.html = explorerHtml();
    panel.webview.onDidReceiveMessage((message: { type?: string; offset?: number; length?: number }) => {
      if (message.type === "ready") {
        void panel.webview.postMessage({
          type: "data",
          nodes: result.nodes,
          truncated: result.truncated
        });
        return;
      }
      if (message.type !== "select" || typeof message.offset !== "number") {
        return;
      }
      const target = vscode.window.visibleTextEditors.find(
        (visibleEditor) => visibleEditor.document.uri.toString() === editor.document.uri.toString()
      );
      if (!target) {
        return;
      }
      const start = target.document.positionAt(message.offset);
      const end = target.document.positionAt(message.offset + (message.length ?? 0));
      target.selection = new vscode.Selection(start, end);
      target.revealRange(
        new vscode.Range(start, end),
        vscode.TextEditorRevealType.InCenterIfOutsideViewport
      );
    });
  } catch (error) {
    await vscode.window.showErrorMessage(
      `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function explorerHtml(): string {
  const nonce = createNonce();
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JSON Explorer</title>
  <style>
    body { color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size) var(--vscode-font-family); padding: 0 12px; }
    input { box-sizing: border-box; width: 100%; padding: 6px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); }
    #notice { color: var(--vscode-descriptionForeground); margin: 8px 0; }
    #nodes { overflow: auto; }
    .node { display: flex; width: 100%; gap: 8px; align-items: baseline; padding: 4px; border: 0; text-align: left; color: inherit; background: transparent; cursor: pointer; font: inherit; }
    .node:hover { background: var(--vscode-list-hoverBackground); }
    .label { font-weight: 600; overflow-wrap: anywhere; }
    .summary, .type { color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
    .type { font-size: .9em; }
  </style>
</head>
<body>
  <input id="filter" type="search" placeholder="Filter keys and values" aria-label="Filter JSON nodes">
  <div id="notice">Loading JSON…</div>
  <div id="nodes" role="tree"></div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const list = document.getElementById("nodes");
    const notice = document.getElementById("notice");
    const filter = document.getElementById("filter");
    let rows = [];
    let truncated = false;
    function render() {
      const query = filter.value.trim().toLowerCase();
      list.replaceChildren();
      const matches = rows.filter((node) => !query || (node.label + " " + node.summary + " " + node.pointer).toLowerCase().includes(query));
      for (const node of matches) {
        const button = document.createElement("button");
        button.className = "node";
        button.setAttribute("role", "treeitem");
        button.style.paddingLeft = (4 + node.depth * 16) + "px";
        const label = document.createElement("span");
        label.className = "label";
        label.textContent = node.label;
        const summary = document.createElement("span");
        summary.className = "summary";
        summary.textContent = node.summary;
        const type = document.createElement("span");
        type.className = "type";
        type.textContent = node.type;
        button.append(label, summary, type);
        button.title = node.pointer || "(root)";
        button.addEventListener("click", () => vscode.postMessage({ type: "select", offset: node.offset, length: node.length }));
        list.append(button);
      }
      notice.textContent = matches.length + " nodes" + (truncated ? " (showing the configured limit)" : "");
    }
    filter.addEventListener("input", render);
    window.addEventListener("message", (event) => {
      if (event.data.type === "data") {
        rows = event.data.nodes;
        truncated = event.data.truncated;
        render();
      }
    });
    vscode.postMessage({ type: "ready" });
  </script>
</body>
</html>`;
}

function createNonce(): string {
  return randomBytes(16).toString("base64");
}

function isExplorerResult(
  value: string | { nodes: ExplorerNode[]; truncated: boolean }
): value is { nodes: ExplorerNode[]; truncated: boolean } {
  return typeof value !== "string" && Array.isArray(value.nodes);
}

async function replaceDocument(editor: vscode.TextEditor, replacement: string): Promise<void> {
  const document = editor.document;
  const range = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
  const changed = await editor.edit((edit) => edit.replace(range, replacement));
  if (!changed) {
    throw new Error("VS Code could not apply the document edit.");
  }
}

function runWorker(
  workerPath: string,
  request: WorkerRequestPayload
): Promise<string | { nodes: ExplorerNode[]; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath);
    const id = ++nextRequestId;
    const timeout = setTimeout(() => {
      void worker.terminate();
      reject(new Error("The JSON worker timed out."));
    }, 30000);

    const cleanup = (): void => {
      clearTimeout(timeout);
      void worker.terminate();
    };

    worker.once("error", (error) => {
      cleanup();
      reject(error);
    });
    worker.once("message", (response: WorkerResponse) => {
      cleanup();
      if (response.error) {
        reject(new Error(response.error));
      } else if (response.result === undefined) {
        reject(new Error("The JSON worker returned no result."));
      } else {
        resolve(response.result);
      }
    });
    worker.postMessage({ ...request, id } satisfies WorkerRequest);
  });
}

type WorkerRequestPayload = WorkerRequest extends infer Request
  ? Request extends { id: number }
    ? Omit<Request, "id">
    : never
  : never;

function contextWorkerPath(): string {
  return path.join(__dirname, "worker.js");
}

function isJsonDocument(document: vscode.TextDocument): boolean {
  return document.languageId === "json" || document.languageId === "jsonc";
}

function getDocumentText(document: vscode.TextDocument): string {
  const cached = documentTextCache.get(document);
  if (cached?.version === document.version) {
    return cached.text;
  }
  const text = document.getText();
  documentTextCache.set(document, { version: document.version, text });
  return text;
}

function escapePointerSegment(segment: string | number): string {
  return String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
}

function debounce(callback: () => void, delay: number): () => void {
  let handle: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (handle) {
      clearTimeout(handle);
    }
    handle = setTimeout(callback, delay);
  };
}
