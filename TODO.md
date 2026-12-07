# JSON Studio TODO

## Committed priorities

### 1. JSON and JSONC reliability

- [x] Audit each editing command and Explorer workflow for its supported JSON/JSONC behavior; keep strict-JSON-only operations explicit.
  - Format, cursor paths, and Explorer support JSONC; Extension Host tests verify comments, trailing commas, paths, and guarded node selection.
  - Repair rejects JSONC comments rather than losing them; key sorting is strict-JSON-only and rejects JSONC without editing the source.
  - Escape/Unescape are syntax-agnostic text operations; Extension Host tests cover round-trips for JSON and JSONC, selected text, and whole documents.
- [x] Verify JSONC formatting preserves comments and the Explorer opens for a valid JSONC document in the Extension Host.
- [x] Ensure Repair reports an error instead of silently discarding JSONC comments; cover real comments and comment-like string contents.
- [x] Verify strict-only sorting rejects JSONC without changing the document, and sorts strict JSON in the Extension Host.
- [x] Verify Escape/Unescape round-trip selected text and the whole document; preserve input and report malformed escaped text.
- [x] Verify cursor-path copying as JSON Pointer and JSONPath for JSONC keys requiring escaping, array indices, and the root.
- [x] Cover exact and over-limit UTF-8 byte boundaries for the shared JSON/JSONC size guard; cover invalid JSON parse failures in worker tests.
- [x] Verify Explorer node content/source selection and escaped JSON Pointer copying in the Extension Host.
- [x] Reject Explorer results if the document changes during parsing and ignore stale node selections after later edits.
- [x] Verify status-bar cursor-path updates, invalid-document command errors, and configured size-limit warnings in the Extension Host.
- [x] Document that `editableMaxMB` gates JSON Studio transforms and Explorer; native VS Code editor/language-service behavior has separate limits.

### 2. JSONL and NDJSON completion

- [x] Keep inferred columns stable across pages visited in the current preview session.
- [x] Sample up to 16 evenly spaced later records asynchronously so fields can be discovered early without delaying the first page.
- [x] Add boundary coverage for large files, cancellation, search-result caps, oversized lines, stale-source detection, and page budgets.
- [x] Remove safely identifiable superseded index generations for a reopened source; preserve unrelated, ambiguous, and in-use index files.
- [x] Reclaim indexes at least 30 days old for confirmed-deleted source paths using atomic per-source metadata sidecars; preserve recent/in-use indexes and retain metadata for future sweeps.

### 3. VS Code JSON Schema service integration

- [x] Verify native local-schema diagnostics for JSON and JSONC without adding a duplicate validator.
- [x] Verify schema-backed property completion for JSON and JSONC in the current Extension Host.
- [x] Verify diagnostics and completion on the minimum supported VS Code version (1.90.0) and the current test host (1.149.0).
- [x] Cover the minimum, a representative intermediate release (1.120.0), and the current test host (1.149.0); keep the intermediate host runnable with `npm run test:extension:intermediate`.
- [x] Evaluate custom schema discovery against VS Code's existing service; no distinct gap was found, so JSON Studio does not add a duplicate schema catalog or validator.

## Developer fixtures

- [x] Generate small, medium, big, and large synthetic test/template files for JSON, JSONC, JSONL, and NDJSON; validate each format and exclude the fixtures from the VSIX.

## Release follow-ups

- [x] Add an F5 Extension Host launch configuration that compiles before launch; verify it by opening the JSON Explorer in the development host.
- [ ] Capture a real Extension Host screenshot to replace the illustrative preview artwork.
- [x] Add a JSON/JSONC editor context-menu entry for opening the structural Explorer.
- [x] Add guarded Explorer actions to copy the selected node's JSON Pointer or exact source value; indicate the selected node and reject stale copy requests.
- [x] Regenerate the centered 256x256 favicon source and transparent PNG/ICO icon exports with repeatable generation and pixel-level tests.
- [x] Add a local release check that runs the full test suite and packages a dependency-bundled VSIX with the declared packager.
- [x] Add CI for types, dependency audit, unit/current-host tests, minimum/intermediate VS Code compatibility hosts, and a downloadable VSIX artifact.
- [x] Add an accessible per-record copy action to the JSONL preview, preserving the original raw line.
- [x] Add keyboard navigation and roving focus to the JSON/JSONC Explorer tree.
- [x] Add tag-triggered release checks and draft GitHub Releases with version validation and a VSIX attachment; require maintainer review before publication.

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

Update milestone status in [`scripts/progress-status.json`](./scripts/progress-status.json); the progress snapshot refreshes automatically during development.
