# JSON Studio

JSON Studio is a privacy-first JSON workbench for Visual Studio Code. The first release focuses on everyday JSON editing and a lightweight structural Explorer. All transformations run locally in a Node worker thread; the extension does not send document contents over the network.

## Features

- Format JSON and JSONC documents in a worker.
- Repair malformed JSON with `jsonrepair`.
- Sort object keys recursively while preserving scalar source text (including large integer literals). Sorting is limited to strict JSON; comments and JSONC syntax are intentionally not discarded.
- Copy a JSON Pointer or JSONPath for the current cursor location.
- Escape or unescape JSON string contents (uses the selection, or the whole document when nothing is selected).
- Browse and filter a structural JSON Explorer; selecting a node reveals its source range in the editor.
- Configure `jsonStudio.editableMaxMB` (default 10 MiB) and `jsonStudio.explorerMaxNodes` (default 5,000).

VS Code's built-in JSON language service remains responsible for syntax highlighting, completion, schemas, and its native formatter. JSON Studio does not activate telemetry or fetch remote schemas.

## Development

```sh
npm install
npm run check-types
npm run compile
```

Press F5 in VS Code to launch the Extension Development Host. The broader product direction (large-file streaming, JSONL grids, graph/query views, SchemaStore integration, conversion, and code generation) is documented in `.dev/JSON-Ultimate-VS-Code-Extension.md`; those modules are not claimed as implemented in this initial release.
