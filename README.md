# JSON Studio

JSON Studio is a privacy-first JSON workbench for Visual Studio Code. The first release focuses on everyday JSON editing and a lightweight structural Explorer. All transformations run locally in a Node worker thread; the extension does not send document contents over the network. The source repository is [Mosberg/json-studio](https://github.com/Mosberg/json-studio).

![Illustrative JSON Studio interface preview](./media/preview.png)

## Features

- Format JSON and JSONC documents in a worker, preserving JSONC comments and trailing commas.
- Repair relaxed JSON into strict JSON with `jsonrepair`. Inputs containing JSONC comments are rejected rather than silently losing comments; use Format Document to preserve them.
- Sort object keys recursively while preserving scalar source text (including large integer literals). Sorting is strict-JSON-only; comments and JSONC syntax are intentionally not discarded.
- Copy a JSON Pointer or JSONPath for the current cursor location in JSON or JSONC documents.
- Escape or unescape selected text (or the whole document when nothing is selected); these text-only operations work with both JSON and JSONC without parsing or changing syntax semantics.
- Browse and filter JSON or JSONC in the structural Explorer, available from the editor context menu; navigate nodes with the arrow keys, Home, and End, select one to reveal its source range, then copy its escaped JSON Pointer or exact source value. Selection and copy actions reject stale results after document edits.
- Index local JSONL/NDJSON files by line offsets, then page through records in a searchable virtualized table with up to 32 top-level object columns; non-oversized records can be opened beside the preview or copied as their original raw line. An asynchronous sample of up to 16 evenly spaced later records can reveal fields before those pages are opened, without delaying the first page. Wide tables scroll horizontally and malformed lines remain isolated. Search scans the whole file and counts all searchable matches while retaining at most 10,000 result offsets; lines over 1 MiB are skipped. Indexing and record reads stay local, the persistent index stores offsets rather than record contents, and cache validation checks file size plus modification and change times. Reopening a changed source prunes clearly superseded index generations for that source. Per-source sidecars in extension storage store the absolute local source path (not document contents or data sent over the network) for cross-window-safe cleanup; when a JSONL index is opened, orphan cleanup runs at most once per 24 hours per extension host and reclaims indexes at least 30 days old only when that path is confirmed missing. Recent and in-use indexes are preserved, and metadata remains for future sweeps. Indexes created before sidecars were introduced cannot be associated with deleted paths until their source is reopened.
- Configure `jsonStudio.editableMaxMB` (default 10 MiB) and `jsonStudio.explorerMaxNodes` (default 5,000). The size limit gates JSON Studio transformations and Explorer; native editor and language-service behavior follows VS Code's own limits.

VS Code's built-in JSON language service remains responsible for syntax highlighting, completion, schemas, and its native formatter. JSON Studio does not activate telemetry or implement a duplicate schema validator.

## Development

```sh
npm install
npm run check-types
npm run compile
npm run generate:media
npm run generate:fixtures
npm test
npm run release:check
```

Brand assets live in `media/`: `favicon.svg` is the transparent 256x256 master for the centered mark; `icon.png` is the 128x128 VS Code Marketplace icon (`icon-256.png` is the high-resolution version), and transparent PNG/ICO exports are regenerated from that source with `npm run generate:media`. `favicon.svg` / `favicon.ico` cover browser and Windows icon use, while `preview.svg` / `preview.png` are illustrative product artwork.

`npm test` runs worker-protocol and JSONL index regression tests, then launches the VS Code Extension Development Host to verify activation, contributed commands, JSON/JSONC formatting and repair safety, strict-only sorting, selected and whole-document Escape/Unescape behavior, Explorer keyboard navigation and source selection, guarded JSON Pointer/value copying for escaped keys and array indices, stale-result rejection, native local-schema diagnostics and property completion, and JSONL preview/sample behavior. Unit tests cover exact and over-limit UTF-8 byte boundaries. The Extension Host test keeps VS Code's built-in JSON language service enabled. The generated synthetic fixtures for JSON, JSONC, JSONL, and NDJSON are under [`test-fixtures/`](./test-fixtures/); regenerate them with `npm run generate:fixtures`. `npm run test:extension:min` repeats the Extension Host checks on the declared minimum VS Code version (1.90.0), and `npm run test:extension:intermediate` covers representative intermediate version 1.120.0; the default test host currently resolves to 1.149.0. `npm run release:check` runs the full test suite and packages a VSIX; `npm run package:vsix` packages directly. GitHub Actions repeats type, audit, unit, current/minimum/intermediate host, and packaging checks on pushes and pull requests, then uploads the VSIX as a workflow artifact. The packager is a development dependency and requires Node.js 22 or newer; the bundled extension itself targets Node.js 18. First-open indexing scans the whole source and can be canceled; each table page is limited to 50 records, 1 MiB per record, and 2 MiB of record data. Search is case-insensitive across the whole file, reports progress, cancels when a newer query arrives, and retains at most 10,000 result offsets. Search skips lines over 1 MiB; columns accumulate from visited pages and a bounded asynchronous sample, with at most 32 top-level fields displayed. The first host-test run downloads a VS Code test instance. Run `npm run watch` while developing to rebuild the extension and refresh the progress snapshot in `PLAN.md`, `TODO.md`, and `MISSING.md` after workspace file changes. `npm run compile` also refreshes the documents before building. The machine-readable milestone source of truth is `scripts/progress-status.json`; the Markdown files are its human-readable progress views.

To prepare a GitHub release, push a `v<version>` tag matching `package.json` (for example, `v0.1.0`). The tag workflow runs type, audit, test, packaging, and compatibility checks, then creates an unsigned draft release with the VSIX and generated release notes. Review the draft and publish it manually; signing and automatic publication are not configured.

Press F5 in VS Code to launch the Extension Development Host; the checked-in launch configuration compiles the extension first. See [PLAN.md](./PLAN.md), [TODO.md](./TODO.md), and [MISSING.md](./MISSING.md) for the committed priorities and known gaps. Optional format and product ideas are recorded in [MAYBE.md](./MAYBE.md); the broader architecture blueprint in `.dev/JSON-Ultimate-VS-Code-Extension.md` is exploratory, and its proposals are not claimed as implemented.
