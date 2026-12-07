# JSON Studio Plan

## Current release

The current 0.1.0 foundation provides JSON/JSONC transformations, a keyboard-navigable structural Explorer available from the editor context menu with guarded JSON Pointer and exact-value copy actions, version-checked source navigation, size guards, worker-backed processing, and a local JSONL/NDJSON line index with paged virtualized browsing, asynchronous bounded column sampling, cancellable whole-file text search, per-record raw-line copy, and conservative per-source index cleanup. Superseded generations are pruned on reopen only when clearly older; ambiguous or in-use indexes are preserved. Per-source sidecars store absolute local paths; when an index is opened, orphan cleanup runs at most once per 24 hours per extension host and removes indexes at least 30 days old only after confirming the source path is missing. Metadata remains for future sweeps; older indexes without sidecars cannot be associated with deleted sources until the source is reopened. Repair rejects JSONC comments rather than discarding them, sorting remains strict-JSON-only, Escape/Unescape coverage verifies selected-text and whole-document round trips, and cursor paths copy as JSON Pointer or JSONPath for escaped keys and array indices. The brand kit includes a transparent 256x256 favicon source, repeatable transparent PNG/ICO exports, and pixel-level generation tests; the product preview remains illustrative. Search counts all searchable matches while retaining at most 10,000 result offsets; lines larger than 1 MiB are skipped. Display pages remain capped at 50 records and 2 MiB of record data. VS Code's built-in JSON language service remains the schema provider; custom discovery was evaluated and deferred because no distinct value beyond the native service was established. Extension Host tests cover local-schema diagnostics and property completion for JSON and JSONC on minimum version 1.90.0, representative intermediate 1.120.0, and current test host 1.149.0. GitHub Actions runs checks across these VS Code versions and uploads a packaged VSIX on pushes and pull requests. The workspace includes a tested F5 Extension Host launch configuration that compiles before starting the development host. A tag matching the manifest version runs release checks and compatibility tests before creating an unsigned draft GitHub release with the VSIX attached; a maintainer must review and publish it.

## Committed product priorities

1. **Make JSON and JSONC dependable** for core editing and Explorer workflows, document effective size limits, and add compatibility-focused tests.
2. **Finish JSONL/NDJSON workflows** with consistent columns across pages, reliable large-file behavior, and clear, tested bounds.
3. **Integrate with VS Code's JSON Schema service** and verify that JSON Studio complements native validation and completion rather than duplicating them.

These are committed product priorities. Optional formats and speculative product ideas are tracked separately in [MAYBE.md](./MAYBE.md).

The repository also includes reproducible synthetic fixtures for JSON, JSONC, JSONL, and NDJSON at four size tiers; see [test-fixtures/README.md](./test-fixtures/README.md).

<!-- AUTO-PROGRESS:START -->
**Roadmap progress:** [#########-] 92% (11/12 complete).
**Updated:** 2026-12-07 16:12 UTC
**Workspace changes since the latest commit:**
  - `.github/workflows/ci.yml`
  - `.github/workflows/release.yml`
  - `.vscode/launch.json`
  - `.vscodeignore`
  - `MAYBE.md`
  - `README.md`
  - `esbuild.js`
  - `media/brand-mark.svg`
  - `media/favicon-16.png`
  - `media/favicon-32.png`
  - `media/favicon-48.png`
  - `media/favicon.ico`
  - `media/favicon.png`
  - `media/favicon.svg`
  - `media/icon-256.png`
  - `media/icon.png`
  - `media/logo-dark.svg`
  - `media/logo-light.svg`
  - `media/preview.png`
  - `media/preview.svg`
  - `package-lock.json`
  - `package.json`
  - `scripts/generate-fixtures.js`
  - `scripts/generate-media.js`
  - `scripts/validate-release-tag.js`
  - `src/extension.ts`
  - `src/jsonl-index.ts`
  - `src/jsonl.ts`
  - `src/size-limit.ts`
  - `src/worker.ts`
  - `test-fixtures/README.md`
  - `test-fixtures/json/big.json`
  - `test-fixtures/json/large.json`
  - `test-fixtures/json/medium.json`
  - `test-fixtures/json/small.json`
  - `test-fixtures/jsonc/big.jsonc`
  - `test-fixtures/jsonc/large.jsonc`
  - `test-fixtures/jsonc/medium.jsonc`
  - `test-fixtures/jsonc/small.jsonc`
  - `test-fixtures/jsonl/big.jsonl`
  - `test-fixtures/jsonl/large.jsonl`
  - `test-fixtures/jsonl/medium.jsonl`
  - `test-fixtures/jsonl/small.jsonl`
  - `test-fixtures/ndjson/big.ndjson`
  - `test-fixtures/ndjson/large.ndjson`
  - `test-fixtures/ndjson/medium.ndjson`
  - `test-fixtures/ndjson/small.ndjson`
  - `tests/extension/index.js`
  - `tests/fixtures.test.js`
  - `tests/jsonl-index.test.js`
  - `tests/jsonl.test.js`
  - `tests/manifest.test.js`
  - `tests/media.test.js`
  - `tests/release-tag.test.js`
  - `tests/run-extension-tests.js`
  - `tests/size-limit.test.js`
  - `tests/worker.test.js`

This section refreshes during `npm run watch` and before `npm run compile`.
<!-- AUTO-PROGRESS:END -->

## Roadmap

1. **Foundation and reliability** — core commands, worker isolation, regression tests, and extension-host coverage.
2. **Scalable data workflows** — large-file reading, JSONL/NDJSON indexing, whole-file search, and virtualized exploration.
3. **Schema workflows** — dependable integration and compatibility coverage for VS Code's built-in JSON Schema service.
4. **Optional productivity workbench** — query tools, conversion, structural diffing, and code generation; see [MAYBE.md](./MAYBE.md).
5. **Ship confidently** — packaging checks, compatibility coverage, and release automation.

The detailed product direction and architecture tradeoffs are in [.dev/JSON-Ultimate-VS-Code-Extension.md](./.dev/JSON-Ultimate-VS-Code-Extension.md); that blueprint is exploratory, not a promise that every proposal will ship. Milestone status is tracked in [`scripts/progress-status.json`](./scripts/progress-status.json).
