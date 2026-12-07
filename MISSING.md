# Known Gaps

## Not implemented yet

- The JSON/JSONC command audit is complete: Format, cursor paths, and Explorer accept JSONC; Repair explicitly rejects JSONC comments to prevent data loss; Sort is strict-JSON-only; Escape/Unescape are syntax-agnostic text operations. Extension Host tests cover JSONC comments/trailing commas, strict and rejected operations, JSON/JSONC Escape/Unescape, cursor paths, invalid-document preservation, size-limit warnings, and stale Explorer selections. `jsonStudio.editableMaxMB` limits JSON Studio transformations and Explorer only; native editor and language-service behavior follows VS Code's own limits.
- Large ordinary JSON still has no streaming custom editor; transformations and Explorer remain bounded by the configured size limit. A possible streaming editor is listed in [MAYBE.md](./MAYBE.md), not part of the current committed priorities.
- Reopening a source prunes superseded index generations for that source when their recorded change time is older than the current version. Ambiguous generations and files in use by another preview are retained; stale readers recheck the source and report that it changed. Per-source sidecars record absolute local paths for orphan discovery; when an index is opened, a sweep runs at most once per 24 hours per extension host and deletes indexes at least 30 days old only when their source path is confirmed missing. Sidecars are retained for subsequent sweeps. Legacy indexes created before sidecars existed cannot be attributed to deleted sources until the source is reopened.
- JSONL search scans the whole file, but lines larger than 1 MiB are skipped and only the first 10,000 matches can be paged through. Columns accumulate from visited pages and an asynchronous sample of up to 16 evenly spaced later records; unsampled fields are discovered as their pages are opened. Each record displays at most 32 top-level fields, and nested values are shown as compact text.
- VS Code's built-in JSON language service provides schema behavior; local-schema diagnostics and property completion are covered for JSON and JSONC on VS Code 1.90.0, representative intermediate 1.120.0, and 1.149.0. Other intermediate releases are not exhaustively covered. A separate schema catalog/validator was evaluated and is intentionally not implemented because no distinct value beyond the native service was identified.
- Query, conversion, graph, diff, and code-generation ideas are optional and tracked in [MAYBE.md](./MAYBE.md).
- Release signing and automatic public publishing are not implemented. A version-matched tag now runs verification and compatibility checks, then creates a draft GitHub Release with the unsigned VSIX attached; a maintainer must review and publish it. GitHub Actions also runs type, dependency audit, unit, extension-host compatibility, and packaging checks on pushes and pull requests; `npm run release:check` provides the local test-and-package preflight.
- The product preview artwork is illustrative rather than a screenshot of the running extension.

These are roadmap gaps, not claims that the initial release already supports those workflows. Priorities are in [PLAN.md](./PLAN.md).

<!-- AUTO-PROGRESS:START -->
**Roadmap progress:** [#########-] 92% (11/12 complete).
**Updated:** 2026-12-07 16:17 UTC
**Workspace changes since the latest commit:**
  - `README.md`
  - `package.json`
  - `tests/manifest.test.js`

This section refreshes during `npm run watch` and before `npm run compile`.
<!-- AUTO-PROGRESS:END -->
