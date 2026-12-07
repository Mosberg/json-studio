# Known Gaps

## Not implemented yet

- The unified JSON Studio Workbench is a bounded first version: its tree, parent-child graph, focused node graph, command controls, and editable User/Workspace settings are implemented. Graphs are navigation-only, limited to 260 nodes and 14 levels; the focused graph shows at most 32 direct children. Pan/zoom, saved layouts, graph export, advanced graph search, array grids, query, conversion, diff, and code generation remain candidates in [POSSIBLE.md](./POSSIBLE.md), not current features.
- Workbench Extension Host verification is pending: the tests are implemented, but local runs on VS Code 1.149.0 and 1.90.0 activate the extension and then stall without returning a result. CI on Windows confirmed all 63 unit tests pass, including the fixture-size assertions, but the current-host and 1.90.0/1.120.0 Extension Host launches stalled and were canceled. The host output includes Copilot session/Chat registry warnings; this does not establish that the warnings cause the stall. Type checks, dependency audit, and local VSIX packaging pass. Rerun the host suite in a clean test environment before marking the Workbench milestone complete.
- The Workbench must be opened from an active JSON/JSONC document. It exposes the existing commands and settings rather than every VS Code command or every future JSON Studio feature. The webview rejects command IDs outside its allowlist and reports invalid settings; broader customization and command discovery are not implemented.
- The JSON/JSONC command audit is complete: Format, cursor paths, and Explorer accept JSONC; Repair explicitly rejects JSONC comments to prevent data loss; Sort is strict-JSON-only; Escape/Unescape are syntax-agnostic text operations. Extension Host tests cover JSONC comments/trailing commas, strict and rejected operations, JSON/JSONC Escape/Unescape, cursor paths, invalid-document preservation, size-limit warnings, and stale Explorer selections. `jsonStudio.editableMaxMB` limits JSON Studio transformations and Explorer only; native editor and language-service behavior follows VS Code's own limits.
- Large ordinary JSON still has no streaming custom editor; transformations and Explorer remain bounded by the configured size limit. A possible streaming editor is listed in [MAYBE.md](./MAYBE.md), not part of the current committed priorities.
- Reopening a source prunes superseded index generations for that source when their recorded change time is older than the current version. Ambiguous generations and files in use by another preview are retained; stale readers recheck the source and report that it changed. Per-source sidecars record absolute local paths for orphan discovery; when an index is opened, a sweep runs at most once per 24 hours per extension host and deletes indexes at least 30 days old only when their source path is confirmed missing. Sidecars are retained for subsequent sweeps. Legacy indexes created before sidecars existed cannot be attributed to deleted sources until the source is reopened.
- JSONL search scans the whole file, but lines larger than 1 MiB are skipped and only the first 10,000 matches can be paged through. Columns accumulate from visited pages and an asynchronous sample of up to 16 evenly spaced later records; unsampled fields are discovered as their pages are opened. Each record displays at most 32 top-level fields, and nested values are shown as compact text.
- VS Code's built-in JSON language service provides schema behavior; local-schema diagnostics and property completion are covered for JSON and JSONC on VS Code 1.90.0, representative intermediate 1.120.0, and 1.149.0. Other intermediate releases are not exhaustively covered. A separate schema catalog/validator was evaluated and is intentionally not implemented because no distinct value beyond the native service was identified.
- Query, conversion, graph, diff, and code-generation ideas are optional and tracked in [MAYBE.md](./MAYBE.md).
- Release signing and automatic public publishing are not implemented. A version-matched tag now runs verification and compatibility checks, then creates a draft GitHub Release with the unsigned VSIX attached; a maintainer must review and publish it. GitHub Actions also runs type, dependency audit, unit, extension-host compatibility, and packaging checks on pushes and pull requests; `npm run release:check` provides the local test-and-package preflight.
- The product preview artwork is illustrative rather than a screenshot of the running extension.

These are roadmap gaps, not claims that the initial release already supports those workflows. Priorities are in [PLAN.md](./PLAN.md); the broader researched candidate list and referenced repositories are in [POSSIBLE.md](./POSSIBLE.md).

<!-- AUTO-PROGRESS:START -->
**Roadmap progress:** [#########-] 86% (12/14 complete; 1 in progress).
**Updated:** 2026-12-07 17:36 UTC
**Workspace changes since the latest commit:**
  - No source changes detected since the latest commit.

This section refreshes during `npm run watch` and before `npm run compile`.
<!-- AUTO-PROGRESS:END -->
