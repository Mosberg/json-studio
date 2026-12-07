# JSON Studio Plan

## Current release

The current 0.1.0 foundation provides JSON/JSONC transformations and a unified Workbench opened from the editor context menu or Command Palette. It includes tree, graph, and focused node-graph views with source selection, safe copy actions, editing command controls, and explicitly scoped settings. Graph rendering is bounded to 260 nodes and 14 levels; a focused node graph displays up to 32 direct children. The extension also provides worker-backed processing, size guards, and a local JSONL/NDJSON line index with paged virtualized browsing, asynchronous bounded column sampling, cancellable whole-file text search, per-record raw-line copy, and conservative per-source index cleanup. Superseded generations are pruned on reopen only when clearly older; ambiguous or in-use indexes are preserved. Per-source sidecars store absolute local paths; when an index is opened, orphan cleanup runs at most once per 24 hours per extension host and removes indexes at least 30 days old only after confirming the source path is missing. Metadata remains for future sweeps; older indexes without sidecars cannot be associated with deleted sources until the source is reopened. Repair rejects JSONC comments rather than discarding them, sorting remains strict-JSON-only, Escape/Unescape coverage verifies selected-text and whole-document round trips, and cursor paths copy as JSON Pointer or JSONPath for escaped keys and array indices. The brand kit includes a transparent 256x256 favicon source, repeatable transparent PNG/ICO exports, and pixel-level generation tests; the product preview remains illustrative. Search counts all searchable matches while retaining at most 10,000 result offsets; lines larger than 1 MiB are skipped. Display pages remain capped at 50 records and 2 MiB of record data. VS Code's built-in JSON language service remains the schema provider; custom discovery was evaluated and deferred because no distinct value beyond the native service was established. Extension Host tests cover local-schema diagnostics and property completion for JSON and JSONC on minimum version 1.90.0, representative intermediate 1.120.0, and current test host 1.149.0. GitHub Actions runs checks across these VS Code versions and uploads a packaged VSIX on pushes and pull requests. The workspace includes a tested F5 Extension Host launch configuration that compiles before starting the development host. A tag matching the manifest version runs release checks and compatibility tests before creating an unsigned draft GitHub release with the VSIX attached; a maintainer must review and publish it.

## Committed product priorities

1. **Make JSON and JSONC dependable** for core editing and Explorer workflows, document effective size limits, and add compatibility-focused tests.
2. **Finish JSONL/NDJSON workflows** with consistent columns across pages, reliable large-file behavior, and clear, tested bounds.
3. **Integrate with VS Code's JSON Schema service** and verify that JSON Studio complements native validation and completion rather than duplicating them.
4. **Provide a unified visual workbench** for tree, graph, node connections, commands, and scoped settings; keep advanced modules separately prioritized.

These are committed product priorities. The webview workbench provides a bounded first slice; larger features and uncommitted ideas are inventoried in [POSSIBLE.md](./POSSIBLE.md) and [MAYBE.md](./MAYBE.md).

The repository also includes reproducible synthetic fixtures for JSON, JSONC, JSONL, and NDJSON at four size tiers; see [test-fixtures/README.md](./test-fixtures/README.md).

<!-- AUTO-PROGRESS:START -->
**Roadmap progress:** [#########-] 86% (12/14 complete; 1 in progress).
**Updated:** 2026-12-07 17:01 UTC
**Workspace changes since the latest commit:**
  - `.vscodeignore`
  - `MAYBE.md`
  - `POSSIBLE.md`
  - `README.md`
  - `package.json`
  - `src/extension.ts`
  - `src/workbench-html.ts`
  - `tests/extension/index.js`
  - `tests/manifest.test.js`
  - `tests/workbench-html.test.js`

This section refreshes during `npm run watch` and before `npm run compile`.
<!-- AUTO-PROGRESS:END -->

## Roadmap

1. **Foundation and reliability** — core commands, worker isolation, regression tests, and extension-host coverage.
2. **Scalable data workflows** — large-file reading, JSONL/NDJSON indexing, whole-file search, and virtualized exploration.
3. **Schema workflows** — dependable integration and compatibility coverage for VS Code's built-in JSON Schema service.
4. **Unified visual workbench** — tree, graph, node graph, command controls, and scoped settings.
5. **Optional productivity modules** — query, conversion, structural diffing, data analysis, and code generation; see [POSSIBLE.md](./POSSIBLE.md).
6. **Ship confidently** — packaging checks, compatibility coverage, and release automation.

The detailed product direction, formats, and architecture tradeoffs are in [.dev/JSON-Ultimate-VS-Code-Extension.md](./.dev/JSON-Ultimate-VS-Code-Extension.md), [.dev/JSON-List-of-File-Formats.md](./.dev/JSON-List-of-File-Formats.md), [.dev/JSON-Extension-Naming-Guide.md](./.dev/JSON-Extension-Naming-Guide.md), and [.dev/JSON-VSCode-Extension-List.md](./.dev/JSON-VSCode-Extension-List.md). These are exploratory sources, not a promise that every proposal will ship. Milestone status is tracked in [`scripts/progress-status.json`](./scripts/progress-status.json).
