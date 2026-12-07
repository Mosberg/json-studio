import * as vscode from "vscode";
import { Worker } from "node:worker_threads";
import { randomBytes } from "node:crypto";
import * as path from "node:path";
import { getLocation } from "jsonc-parser";
import type { ExplorerNode, WorkerRequest, WorkerResponse } from "./protocol";
import { exceedsDocumentSizeLimit } from "./size-limit";
import {
  JSONL_DISPLAY_FIELD_LIMIT,
  getJsonlColumnSampleIndices,
  JsonlIndexCancelledError,
  mergeJsonlDisplayColumns,
  openOrBuildJsonlIndex,
  readJsonlPage,
  readJsonlRecordsByIndex,
  searchJsonlIndex,
  type JsonlIndexedRecord
} from "./jsonl-index";

let nextRequestId = 0;
let jsonlIndexStoragePath = "";
let extensionResourceRoot: vscode.Uri | undefined;
const documentTextCache = new WeakMap<vscode.TextDocument, { version: number; text: string }>();
const JSONL_PREVIEW_MAX_LINE_BYTES = 1024 * 1024;
const JSONL_PAGE_SIZE = 50;
const JSONL_PAGE_MAX_BYTES = 2 * 1024 * 1024;
const JSONL_SEARCH_MAX_RESULTS = 10_000;
const JSONL_COLUMN_SAMPLE_SIZE = 16;

export function activate(context: vscode.ExtensionContext): void {
  jsonlIndexStoragePath = context.globalStorageUri.fsPath;
  extensionResourceRoot = context.extensionUri;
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
    vscode.commands.registerCommand("jsonStudio.openExplorer", openExplorer),
    vscode.commands.registerCommand("jsonStudio.previewJsonl", previewJsonl)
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
  if (exceedsDocumentSizeLimit(text, limit)) {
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
  const documentVersion = editor.document.version;
  if (exceedsDocumentSizeLimit(text, maxMB)) {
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
    if (editor.document.version !== documentVersion) {
      throw new Error(
        "The document changed while JSON Studio was building the Explorer. Run the command again."
      );
    }

    const panel = vscode.window.createWebviewPanel(
      "jsonStudio.explorer",
      "JSON Explorer",
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: false }
    );
    panel.iconPath = extensionMediaUri("icon.png");
    panel.webview.html = explorerHtml(
      panel.webview.asWebviewUri(extensionMediaUri("brand-mark.svg")).toString(),
      panel.webview.cspSource
    );
    panel.webview.onDidReceiveMessage(async (message: {
      type?: string;
      offset?: number;
      length?: number;
      nodeId?: number;
    }) => {
      if (message.type === "ready") {
        void panel.webview.postMessage({
          type: "data",
          nodes: result.nodes,
          truncated: result.truncated
        });
        return;
      }
      if (
        (message.type === "copyPointer" || message.type === "copyValue") &&
        Number.isInteger(message.nodeId)
      ) {
        const node = result.nodes.find((item) => item.id === message.nodeId);
        if (!node) {
          return;
        }
        if (editor.document.version !== documentVersion) {
          await vscode.window.showWarningMessage(
            "The JSON Explorer is out of date. Reopen it to copy node data."
          );
          return;
        }
        const value =
          message.type === "copyPointer"
            ? node.pointer
            : editor.document.getText(
                new vscode.Range(
                  editor.document.positionAt(node.offset),
                  editor.document.positionAt(node.offset + node.length)
                )
              );
        try {
          await vscode.env.clipboard.writeText(value);
          await vscode.window.setStatusBarMessage(
            message.type === "copyPointer"
              ? `Copied JSON Pointer ${node.pointer || "(root path)"}.`
              : `Copied value for ${node.label}.`,
            2000
          );
        } catch (error) {
          await vscode.window.showErrorMessage(
            `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
          );
        }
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
      if (target.document.version !== documentVersion) {
        void vscode.window.showWarningMessage(
          "The JSON Explorer is out of date. Reopen it to select nodes."
        );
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

async function previewJsonl(resource?: vscode.Uri): Promise<void> {
  const uri = resource ?? vscode.window.activeTextEditor?.document.uri;
  if (!uri) {
    await vscode.window.showWarningMessage("Select a local JSONL or NDJSON file to preview.");
    return;
  }
  if (uri.scheme !== "file") {
    await vscode.window.showErrorMessage("JSON Studio's JSONL preview currently supports local files only.");
    return;
  }

  try {
    let reportedPercent = 0;
    let cancellationRequested = false;
    const index = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Indexing ${path.basename(uri.fsPath)} for JSONL preview`,
        cancellable: true
      },
      (progress, token) => {
        const cancellationSubscription = token.onCancellationRequested(() => {
          cancellationRequested = true;
        });
        return openOrBuildJsonlIndex(
          uri.fsPath,
          jsonlIndexStoragePath,
          (scannedBytes, totalBytes) => {
            if (totalBytes === 0) {
              return;
            }
            const percent = Math.floor((scannedBytes / totalBytes) * 100);
            progress.report({
              increment: Math.max(0, percent - reportedPercent),
              message: `${Math.min(percent, 100)}%`
            });
            reportedPercent = Math.max(reportedPercent, percent);
          },
          () => token.isCancellationRequested
        ).finally(() => cancellationSubscription.dispose());
      }
    );
    if (cancellationRequested) {
      return;
    }
    if (index.recordCount === 0) {
      await vscode.window.showInformationMessage("This file contains no non-empty JSONL records.");
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "jsonStudio.jsonlPreview",
      `JSONL Preview: ${path.basename(uri.fsPath)}`,
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: false }
    );
    panel.iconPath = extensionMediaUri("icon.png");
    panel.webview.html = jsonlPreviewHtml(
      panel.webview.asWebviewUri(extensionMediaUri("brand-mark.svg")).toString(),
      panel.webview.cspSource
    );
    let activeRecords: JsonlIndexedRecord[] = [];
    let requestId = 0;
    let searchId = 0;
    let cancelSearch: (() => void) | undefined;
    let searchMatches: number[] | undefined;
    let searchMatchCount = 0;
    let skippedSearchRecords = 0;
    let searchTruncated = false;
    let displayColumns: string[] = [];
    let columnSampleStarted = false;
    let panelDisposed = false;
    const sourcePageCount = Math.ceil(index.recordCount / JSONL_PAGE_SIZE);

    const sendPage = async (pageNumber: number): Promise<void> => {
      const currentRequestId = ++requestId;
      const currentSearchId = searchId;
      try {
        const pageCount = searchMatches === undefined
          ? sourcePageCount
          : Math.ceil(searchMatches.length / JSONL_PAGE_SIZE);
        const records = searchMatches === undefined
          ? (await readJsonlPage(index, pageNumber, {
              pageSize: JSONL_PAGE_SIZE,
              maxRecordBytes: JSONL_PREVIEW_MAX_LINE_BYTES,
              maxPageBytes: JSONL_PAGE_MAX_BYTES
            })).records
          : await readJsonlRecordsByIndex(
              index,
              searchMatches.slice(
                pageNumber * JSONL_PAGE_SIZE,
                (pageNumber + 1) * JSONL_PAGE_SIZE
              ),
              {
                pageSize: JSONL_PAGE_SIZE,
                maxRecordBytes: JSONL_PREVIEW_MAX_LINE_BYTES,
                maxPageBytes: JSONL_PAGE_MAX_BYTES
              }
            );
        if (currentRequestId !== requestId || currentSearchId !== searchId) {
          return;
        }
        activeRecords = records;
        displayColumns = mergeJsonlDisplayColumns(displayColumns, records);
        await panel.webview.postMessage({
          type: "pageData",
          requestId: currentRequestId,
          searchId: currentSearchId,
          pageNumber,
          pageCount,
          totalRecords: searchMatches === undefined ? index.recordCount : searchMatchCount,
          searched: searchMatches !== undefined,
          searchTruncated,
          skippedSearchRecords,
          columns: displayColumns,
          records: records.map((record) => ({
            index: record.index,
            lineNumber: record.lineNumber,
            preview: record.text.length > 240 ? `${record.text.slice(0, 237)}...` : record.text,
            summary: record.summary,
            fields: record.fields,
            invalid: Boolean(record.error),
            tooLarge: record.tooLarge
          }))
        });
      } catch (error) {
        if (currentRequestId === requestId && currentSearchId === searchId) {
          await vscode.window.showErrorMessage(
            `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }
    };

    const sampleColumns = async (): Promise<void> => {
      if (displayColumns.length >= JSONL_DISPLAY_FIELD_LIMIT) {
        return;
      }
      const sampleIndices = getJsonlColumnSampleIndices(
        index.recordCount,
        JSONL_PAGE_SIZE,
        JSONL_COLUMN_SAMPLE_SIZE
      );
      if (sampleIndices.length === 0) {
        return;
      }

      try {
        const records = await readJsonlRecordsByIndex(index, sampleIndices, {
          pageSize: JSONL_COLUMN_SAMPLE_SIZE,
          maxRecordBytes: JSONL_PREVIEW_MAX_LINE_BYTES,
          maxPageBytes: JSONL_PAGE_MAX_BYTES
        });
        if (panelDisposed) {
          return;
        }
        const columns = mergeJsonlDisplayColumns(displayColumns, records);
        if (columns.length === displayColumns.length) {
          return;
        }
        displayColumns = columns;
        await panel.webview.postMessage({ type: "columnData", columns });
      } catch (error) {
        if (!panelDisposed) {
          await panel.webview.postMessage({
            type: "columnSampleError",
            message: error instanceof Error ? error.message : String(error)
          });
        }
      }
    };

    const startColumnSampling = (): void => {
      if (!columnSampleStarted) {
        columnSampleStarted = true;
        void sampleColumns();
      }
    };

    panel.webview.onDidReceiveMessage(async (message: {
      type?: string;
      pageNumber?: number;
      recordIndex?: number;
      query?: string;
      searchId?: number;
    }) => {
      if (message.type === "ready") {
        await sendPage(0);
        startColumnSampling();
        return;
      }
      if (
        message.type === "search" &&
        typeof message.query === "string" &&
        Number.isInteger(message.searchId) &&
        message.searchId !== undefined &&
        message.searchId > searchId
      ) {
        cancelSearch?.();
        cancelSearch = undefined;
        searchId = message.searchId;
        requestId += 1;
        searchMatches = undefined;
        const query = message.query.trim();
        if (!query) {
          searchMatchCount = 0;
          skippedSearchRecords = 0;
          searchTruncated = false;
          await sendPage(0);
          return;
        }

        let cancelled = false;
        cancelSearch = () => {
          cancelled = true;
        };
        const currentSearchId = searchId;
        try {
          await panel.webview.postMessage({ type: "searchStarted", searchId: currentSearchId });
          const result = await searchJsonlIndex(index, query, {
            maxRecordBytes: JSONL_PREVIEW_MAX_LINE_BYTES,
            maxResults: JSONL_SEARCH_MAX_RESULTS,
            isCancelled: () => cancelled,
            onProgress: async (scannedRecords, totalRecords) => {
              if (cancelled || searchId !== currentSearchId) {
                return;
              }
              await panel.webview.postMessage({
                type: "searchProgress",
                searchId: currentSearchId,
                scannedRecords,
                totalRecords
              });
            }
          });
          if (cancelled || searchId !== message.searchId) {
            return;
          }
          searchMatches = result.recordIndices;
          searchMatchCount = result.totalMatches;
          skippedSearchRecords = result.skippedRecords;
          searchTruncated = result.truncated;
          await sendPage(0);
        } catch (error) {
          if (!cancelled && searchId === message.searchId) {
            if (error instanceof JsonlIndexCancelledError) {
              return;
            }
            await panel.webview.postMessage({
              type: "searchError",
              searchId,
              message: error instanceof Error ? error.message : String(error)
            });
          }
        } finally {
          if (searchId === message.searchId) {
            cancelSearch = undefined;
          }
        }
        return;
      }
      if (message.type === "copy" && Number.isInteger(message.recordIndex)) {
        const record = activeRecords.find((item) => item.index === message.recordIndex);
        if (!record) {
          return;
        }
        if (record.tooLarge) {
          await vscode.window.showWarningMessage(
            record.error ?? "This record is too large to copy."
          );
          return;
        }
        try {
          await vscode.env.clipboard.writeText(record.text);
          await vscode.window.setStatusBarMessage(`Copied JSONL line ${record.lineNumber}.`, 2000);
        } catch (error) {
          await vscode.window.showErrorMessage(
            `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
          );
        }
        return;
      }
      if (
        message.type === "page" &&
        message.searchId === searchId &&
        !cancelSearch &&
        Number.isInteger(message.pageNumber) &&
        message.pageNumber !== undefined &&
        message.pageNumber >= 0 &&
        message.pageNumber <
          (searchMatches === undefined
            ? sourcePageCount
            : Math.ceil(searchMatches.length / JSONL_PAGE_SIZE))
      ) {
        await sendPage(message.pageNumber);
        if (message.pageNumber === 0 && searchMatches === undefined) {
          startColumnSampling();
        }
        return;
      }
      if (message.type !== "open" || !Number.isInteger(message.recordIndex)) {
        return;
      }

      const record = activeRecords.find((item) => item.index === message.recordIndex);
      if (!record) {
        return;
      }
      if (record.tooLarge) {
        await vscode.window.showWarningMessage(record.error ?? "This record is too large to open.");
        return;
      }
      try {
        const document = await vscode.workspace.openTextDocument({
          language: "json",
          content: record.text
        });
        await vscode.window.showTextDocument(document, vscode.ViewColumn.Beside);
      } catch (error) {
        await vscode.window.showErrorMessage(
          `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    });
    panel.onDidDispose(() => {
      panelDisposed = true;
      cancelSearch?.();
      requestId += 1;
    });
  } catch (error) {
    if (error instanceof JsonlIndexCancelledError) {
      return;
    }
    await vscode.window.showErrorMessage(
      `JSON Studio: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function jsonlPreviewHtml(brandMarkUri: string, cspSource: string): string {
  const nonce = createNonce();
  const csp = `default-src 'none'; img-src ${cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JSONL Preview</title>
  <style>
    body { box-sizing: border-box; height: 100vh; display: flex; flex-direction: column; margin: 0; padding: 12px; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size) var(--vscode-font-family); }
    #brand { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; color: var(--vscode-descriptionForeground); font-size: 12px; font-weight: 600; letter-spacing: 1px; }
    #brand img { width: 24px; height: 24px; }
    input { box-sizing: border-box; width: 100%; padding: 6px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); }
    #page-number { width: 72px; }
    #toolbar { display: flex; gap: 8px; align-items: center; margin: 8px 0; }
    #notice { flex: 1 1 auto; color: var(--vscode-descriptionForeground); }
    #toolbar button { color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; padding: 4px 10px; cursor: pointer; }
    #toolbar button:disabled { opacity: .5; cursor: default; }
    #rows { flex: 1 1 auto; min-height: 0; overflow: auto; }
    table { width: max-content; min-width: 100%; border-collapse: collapse; table-layout: fixed; }
    thead { position: sticky; top: 0; background: var(--vscode-editor-background); z-index: 1; }
    th, td { box-sizing: border-box; min-width: 120px; max-width: 320px; padding: 6px 8px; border-bottom: 1px solid var(--vscode-panel-border); text-align: left; vertical-align: middle; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    th:first-child, td:first-child { width: 132px; min-width: 132px; max-width: 132px; }
    th:last-child, td:last-child { width: 160px; min-width: 160px; max-width: 160px; }
    tr.record:hover { background: var(--vscode-list-hoverBackground); }
    .line { padding: 0; border: 0; color: var(--vscode-textLink-foreground); background: transparent; cursor: pointer; font: inherit; }
    .copy-record { margin-left: 8px; padding: 2px 6px; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; cursor: pointer; font: inherit; }
    .copy-record:disabled { opacity: .5; cursor: default; }
    .invalid { color: var(--vscode-errorForeground); }
    tr.spacer td { padding: 0; border: 0; }
  </style>
</head>
<body>
  <div id="brand"><img src="${brandMarkUri}" alt=""><span>JSON STUDIO</span></div>
  <input id="filter" type="search" placeholder="Search all previewable JSONL records" aria-label="Search all previewable JSONL records">
  <div id="toolbar">
    <button id="previous" type="button" disabled>Previous</button>
    <label for="page-number">Page</label>
    <input id="page-number" type="number" min="1" value="1" aria-label="Page number">
    <button id="go" type="button">Go</button>
    <span id="notice" role="status">Building JSONL index…</span>
    <button id="next" type="button" disabled>Next</button>
  </div>
  <div id="rows" role="region" aria-label="JSONL records">
    <table>
      <thead><tr id="headers"></tr></thead>
      <tbody id="records"></tbody>
    </table>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const filter = document.getElementById("filter");
    const scroller = document.getElementById("rows");
    const header = document.getElementById("headers");
    const body = document.getElementById("records");
    const notice = document.getElementById("notice");
    const previous = document.getElementById("previous");
    const next = document.getElementById("next");
    const pageInput = document.getElementById("page-number");
    const go = document.getElementById("go");
    const rowHeight = 40;
    const buffer = 8;
    let rows = [];
    let columns = [];
    let pageNumber = 0;
    let pageCount = 0;
    let totalRecords = 0;
    let requestedPage = 0;
    let searchId = 0;
    let searched = false;
    let searchTruncated = false;
    let skippedSearchRecords = 0;
    let searchTimer;

    function spacer(height) {
      const row = document.createElement("tr");
      row.className = "spacer";
      const cell = document.createElement("td");
      cell.colSpan = columns.length > 0 ? columns.length + 2 : 3;
      cell.style.height = height + "px";
      row.append(cell);
      return row;
    }

    function render() {
      const matches = rows;
      const start = Math.max(0, Math.floor(scroller.scrollTop / rowHeight) - buffer);
      const end = Math.min(
        matches.length,
        Math.ceil((scroller.scrollTop + scroller.clientHeight) / rowHeight) + buffer
      );
      body.replaceChildren(spacer(start * rowHeight));
      for (let index = start; index < end; index += 1) {
        const record = matches[index];
        const row = document.createElement("tr");
        row.className = "record";
        const lineCell = document.createElement("td");
        const open = document.createElement("button");
        open.className = "line";
        open.textContent = "Line " + record.lineNumber;
        open.setAttribute("aria-label", "Open JSONL line " + record.lineNumber);
        open.disabled = record.tooLarge;
        open.addEventListener("click", () => vscode.postMessage({ type: "open", recordIndex: record.index }));
        const copy = document.createElement("button");
        copy.className = "copy-record";
        copy.textContent = "Copy";
        copy.setAttribute("aria-label", "Copy JSONL line " + record.lineNumber);
        copy.disabled = record.tooLarge;
        copy.addEventListener("click", () => vscode.postMessage({ type: "copy", recordIndex: record.index }));
        lineCell.append(open, copy);
        const displayedColumns = columns.length > 0 ? columns : ["Record"];
        for (const column of displayedColumns) {
          const cell = document.createElement("td");
          const field = record.fields.find((item) => item.key === column);
          cell.textContent = field?.value ?? (column === "Record" ? record.preview : "");
          cell.title = cell.textContent;
          row.append(cell);
        }
        const summaryCell = document.createElement("td");
        summaryCell.textContent = record.summary;
        if (record.invalid) summaryCell.className = "invalid";
        row.prepend(lineCell);
        row.append(summaryCell);
        row.style.height = rowHeight + "px";
        body.append(row);
      }
      body.append(spacer(Math.max(0, matches.length - end) * rowHeight));
      header.replaceChildren();
      const lineHeader = document.createElement("th");
      lineHeader.textContent = "Line";
      header.append(lineHeader);
      for (const column of columns.length > 0 ? columns : ["Record"]) {
        const cell = document.createElement("th");
        cell.textContent = column;
        cell.title = column;
        header.append(cell);
      }
      const statusHeader = document.createElement("th");
      statusHeader.textContent = "Type / status";
      header.append(statusHeader);
      notice.textContent = searched
        ? totalRecords + " matches across the file" +
          (searchTruncated ? " (showing the first ${JSONL_SEARCH_MAX_RESULTS})" : "") +
          (pageCount > 0 ? " - page " + (pageNumber + 1) + " of " + pageCount : "") +
          (skippedSearchRecords ? "; " + skippedSearchRecords + " oversized records skipped" : "")
        : rows.length + " records on page " + (pageNumber + 1) + " of " + pageCount +
          " (" + totalRecords + " total)";
      pageInput.value = String(pageNumber + 1);
      previous.disabled = pageNumber === 0 || searchTimer !== undefined;
      next.disabled = pageNumber + 1 >= pageCount || searchTimer !== undefined;
    }

    filter.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchId += 1;
      requestedPage = 0;
      scroller.scrollTop = 0;
      rows = [];
      previous.disabled = true;
      next.disabled = true;
      notice.textContent = "Searching all records…";
      const requestedSearchId = searchId;
      searchTimer = setTimeout(() => {
        searchTimer = undefined;
        vscode.postMessage({
          type: "search",
          searchId: requestedSearchId,
          query: filter.value
        });
      }, 250);
    });
    previous.addEventListener("click", () => requestPage(pageNumber - 1));
    next.addEventListener("click", () => requestPage(pageNumber + 1));
    go.addEventListener("click", () => requestPage(Number(pageInput.value) - 1));
    pageInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") requestPage(Number(pageInput.value) - 1);
    });
    scroller.addEventListener("scroll", render, { passive: true });
    window.addEventListener("message", (event) => {
      if (
        event.data.type === "pageData" &&
        event.data.pageNumber === requestedPage &&
        event.data.searchId === searchId
      ) {
        rows = event.data.records;
        columns = event.data.columns;
        pageNumber = event.data.pageNumber;
        pageCount = event.data.pageCount;
        totalRecords = event.data.totalRecords;
        searched = event.data.searched;
        searchTruncated = event.data.searchTruncated;
        skippedSearchRecords = event.data.skippedSearchRecords;
        scroller.scrollTop = 0;
        render();
      } else if (event.data.type === "searchStarted" && event.data.searchId === searchId) {
        notice.textContent = "Searching all records…";
      } else if (event.data.type === "searchProgress" && event.data.searchId === searchId) {
        notice.textContent =
          "Searched " + event.data.scannedRecords + " of " + event.data.totalRecords + " records…";
      } else if (event.data.type === "searchError" && event.data.searchId === searchId) {
        notice.textContent = "Search failed: " + event.data.message;
      } else if (
        event.data.type === "columnData" &&
        Array.isArray(event.data.columns) &&
        event.data.columns.every((column) => typeof column === "string")
      ) {
        columns = event.data.columns;
        render();
      } else if (event.data.type === "columnSampleError") {
        notice.textContent = "Column sampling failed: " + event.data.message;
      }
    });
    function requestPage(value) {
      if (!Number.isInteger(value) || value < 0 || (pageCount > 0 && value >= pageCount)) {
        notice.textContent = "Enter a valid page number from 1 to " + pageCount;
        return;
      }
      requestedPage = value;
      previous.disabled = true;
      next.disabled = true;
      notice.textContent = "Loading page " + (value + 1) + "…";
      vscode.postMessage({ type: "page", pageNumber: value, searchId });
    }
    previous.disabled = false;
    next.disabled = false;
    requestPage(0);
  </script>
</body>
</html>`;
}

function explorerHtml(brandMarkUri: string, cspSource: string): string {
  const nonce = createNonce();
  const csp = `default-src 'none'; img-src ${cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JSON Explorer</title>
  <style>
    body { color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-size) var(--vscode-font-family); padding: 0 12px; }
    #brand { display: flex; align-items: center; gap: 8px; height: 32px; margin: 4px 0 8px; color: var(--vscode-descriptionForeground); font-size: 12px; font-weight: 600; letter-spacing: 1px; }
    #brand img { width: 24px; height: 24px; }
    #toolbar { display: flex; gap: 8px; }
    input { box-sizing: border-box; flex: 1; min-width: 0; padding: 6px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); }
    #toolbar button { color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 0; padding: 4px 10px; cursor: pointer; }
    #toolbar button:disabled { opacity: .5; cursor: default; }
    #notice { color: var(--vscode-descriptionForeground); margin: 8px 0; }
    #nodes { overflow: auto; }
    .node { display: flex; width: 100%; gap: 8px; align-items: baseline; padding: 4px; border: 0; text-align: left; color: inherit; background: transparent; cursor: pointer; font: inherit; }
    .node:hover { background: var(--vscode-list-hoverBackground); }
    .node[aria-selected="true"] { outline: 1px solid var(--vscode-focusBorder); background: var(--vscode-list-activeSelectionBackground); }
    .label { font-weight: 600; overflow-wrap: anywhere; }
    .summary, .type { color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
    .type { font-size: .9em; }
  </style>
</head>
<body>
  <div id="brand"><img src="${brandMarkUri}" alt=""><span>JSON STUDIO</span></div>
  <input id="filter" type="search" placeholder="Filter keys and values" aria-label="Filter JSON nodes">
  <div id="toolbar">
    <button id="copy-pointer" type="button" disabled>Copy JSON Pointer</button>
    <button id="copy-value" type="button" disabled>Copy Value</button>
  </div>
  <div id="notice">Loading JSON…</div>
  <div id="nodes" role="tree" aria-label="JSON nodes"></div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const list = document.getElementById("nodes");
    const notice = document.getElementById("notice");
    const filter = document.getElementById("filter");
    const copyPointer = document.getElementById("copy-pointer");
    const copyValue = document.getElementById("copy-value");
    let rows = [];
    let truncated = false;
    let selectedNode;
    let activeNode;
    function render() {
      const query = filter.value.trim().toLowerCase();
      list.replaceChildren();
      const matches = rows.filter((node) => !query || (node.label + " " + node.summary + " " + node.pointer).toLowerCase().includes(query));
      for (let index = 0; index < matches.length; index++) {
        const node = matches[index];
        const button = document.createElement("button");
        button.className = "node";
        button.setAttribute("role", "treeitem");
        button.setAttribute("aria-level", String(node.depth + 1));
        button.setAttribute("aria-selected", String(node.id === selectedNode?.id));
        button.tabIndex = node.id === activeNode?.id || (!activeNode && index === 0) ? 0 : -1;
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
        button.addEventListener("click", () => {
          selectedNode = node;
          activeNode = node;
          for (const item of list.querySelectorAll(".node")) {
            const isSelected = item === button;
            item.setAttribute("aria-selected", String(isSelected));
            item.tabIndex = isSelected ? 0 : -1;
          }
          copyPointer.disabled = false;
          copyValue.disabled = false;
          vscode.postMessage({ type: "select", offset: node.offset, length: node.length });
        });
        button.addEventListener("keydown", (event) => {
          const items = Array.from(list.querySelectorAll(".node"));
          const currentIndex = items.indexOf(button);
          let nextIndex;
          if (event.key === "ArrowDown") {
            nextIndex = Math.min(currentIndex + 1, items.length - 1);
          } else if (event.key === "ArrowUp") {
            nextIndex = Math.max(currentIndex - 1, 0);
          } else if (event.key === "Home") {
            nextIndex = 0;
          } else if (event.key === "End") {
            nextIndex = items.length - 1;
          }
          if (nextIndex !== undefined && nextIndex !== currentIndex) {
            event.preventDefault();
            const next = items[nextIndex];
            activeNode = matches[nextIndex];
            for (const item of items) {
              item.tabIndex = item === next ? 0 : -1;
            }
            next.focus();
          }
        });
        list.append(button);
      }
      notice.textContent = matches.length + " nodes" + (truncated ? " (showing the configured limit)" : "");
    }
    filter.addEventListener("input", () => {
      selectedNode = undefined;
      activeNode = undefined;
      copyPointer.disabled = true;
      copyValue.disabled = true;
      render();
    });
    copyPointer.addEventListener("click", () => {
      if (selectedNode) {
        vscode.postMessage({ type: "copyPointer", nodeId: selectedNode.id });
      }
    });
    copyValue.addEventListener("click", () => {
      if (selectedNode) {
        vscode.postMessage({ type: "copyValue", nodeId: selectedNode.id });
      }
    });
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

function extensionMediaUri(fileName: string): vscode.Uri {
  if (!extensionResourceRoot) {
    throw new Error("JSON Studio media resources are unavailable before activation.");
  }
  return vscode.Uri.joinPath(extensionResourceRoot, "media", fileName);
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
