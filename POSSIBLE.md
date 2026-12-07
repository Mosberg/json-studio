# JSON Studio Feature Inventory

This is a researched feature catalog, not a promise, release schedule, or claim that every idea should be implemented. Status labels describe the current project:

- **Available** — already implemented and documented in the extension.
- **Workbench foundation** — implemented in the current worktree; bounded first version, not a complete visual editor.
- **Candidate** — a product idea worth evaluating and prototyping.
- **Deferred** — a candidate intentionally held back until its value, cost, safety, and compatibility are clear.

The committed priorities remain in [PLAN.md](./PLAN.md). Promote an idea into [TODO.md](./TODO.md) only after it becomes a committed task. [MAYBE.md](./MAYBE.md) remains the shorter optional-format idea list.

## What exists today

| Area | Current behavior | Boundaries |
| --- | --- | --- |
| JSON and JSONC editing | Format JSON/JSONC, repair relaxed input to strict JSON, recursively sort strict-JSON object keys, copy JSON Pointer or JSONPath at the cursor, and escape/unescape selected or whole-document text. | Repair rejects JSONC comments to prevent loss; sorting is strict-JSON-only. Transformations are bounded by `jsonStudio.editableMaxMB`. |
| Workbench webview | **Workbench foundation:** one webview opened by `JSON Studio: Open Workbench` or `JSON Studio: Open JSON Explorer`. It offers a collapsible tree, parent-child graph, focused node graph, command controls, and editable User/Workspace settings. | The workbench needs an active JSON/JSONC document. Graph view renders at most 260 nodes and 14 levels; node graph shows a selected node, its parent, and up to 32 direct children. Graphs are navigational, not editable. |
| Source navigation and copy | Selecting a tree or graph node reveals its source range. Copy actions return the node's escaped JSON Pointer or exact source text. | Parse results are version-checked; stale selections and copy requests are rejected. |
| JSONL and NDJSON | Local, indexed, paged table preview with bounded column sampling, whole-file text search, raw-line copy, and orphan-index cleanup. | Pages, record bytes, search results, sampled columns, and display fields have explicit limits; the current preview accepts local files. |
| Schemas | VS Code's built-in JSON language service provides diagnostics and schema-backed completions. | JSON Studio deliberately does not duplicate schema validation or discovery. |
| Formats | `.json`, `.jsonc`, `.jsonl`, and `.ndjson` workflows are implemented. | JSON5, BSON, GeoJSON, TopoJSON, YAML, XML, CSV, TOML, and other formats are not claimed as supported JSON Studio formats. |

The workbench exposes existing extension commands through a fixed action allowlist; it does not accept arbitrary command IDs from the webview. Settings are range-checked and saved only after the user chooses a target. The webview uses a nonce-based Content Security Policy, has no network access, and builds document-derived UI with text nodes rather than interpreting content as HTML.

## Candidate product capabilities

### Unified navigation, tree, graph, and node inspection

**Available / Workbench foundation**

- A collapsible keyboard-navigable tree, a depth-layered overview graph, and a selected-node connection graph.
- Search over tree labels, values, types, and pointers; clicking a result synchronizes the source editor.
- Copy a node's JSON Pointer or exact source value.

**Candidates for a later iteration**

- Add graph zoom, pan, fit-to-screen, collapse/expand, pinned layouts, and clearer labels for large sibling groups.
- Add graph search projections: highlight matches, show match paths, or isolate matches; report hidden matches when ancestors are collapsed.
- Allow users to choose a graph root and explore siblings, ancestors, descendants, or references.
- Add export to SVG or PNG only after addressing sensitive-data exposure, resource limits, and platform-specific rendering.
- Add an optional column browser for deep object navigation and an array inspector with type distributions, null counts, field presence, and frequency summaries.
- Add an accessible details inspector with type, source range, depth, JSON Pointer, JSONPath, and safe-integer-aware raw number text.

**Important distinction:** JSON syntax forms a tree, not an arbitrary graph. Reference links such as `$ref` or repeated application-level IDs should be rendered as a separate relationship layer rather than misrepresented as parent-child edges.

### Data tables and large-file workbench

- Extend the existing JSONL/NDJSON table with opt-in column sorting, structured filters, row selection, export, and summaries.
- Add a virtualized grid for arrays of objects, with stable columns, nested-value previews, and explicit handling for missing, null, and mixed-type fields.
- Consider dataset formats surfaced by the research (for example Arrow, Avro, Parquet, and Excel) only as separate adapters with clear dependency and licensing review.
- For ordinary JSON beyond the current size limit, prototype a read-only/lazy inspector before proposing editing. Define paging, memory budgets, stale-source detection, file-system provider support, remote-workspace fallback, save semantics, and cancellation first.
- Preserve raw numeric tokens in visual and tabular views where converting them to JavaScript `Number` could change precision.

### Query and transformation tools

- Add a query playground with source, expression, and output panes; preview results without mutating the source.
- Evaluate JSONPath-style extraction first because JSON Studio already computes paths. Treat jq and JSONata as separate optional engines with dialect, diagnostics, timeout, and install/licensing decisions.
- Offer explicit JSON parse/stringify, minify, and selection transforms where they solve a demonstrated workflow.
- Add structured search tokens such as `key:`, `value:`, `type:`, `path:`, and depth comparisons; do not make a search expression execute code.
- Every transform should preview changes or clearly identify whether it modifies a selection, current document, or a new document.

### Validation and schemas

- Keep VS Code's JSON language service as the default source of syntax, diagnostics, schema completion, and schema associations.
- Candidate: a schema quick-pick or session-only association if it demonstrably saves steps without injecting `$schema` into the user's data.
- Candidate: SchemaStore catalog browsing only if it complements rather than duplicates the built-in service.
- Candidate: specialized domain validation (for example GeoJSON) only with a documented dialect/version and tests for real-world documents.
- Avoid a second general-purpose JSON Schema engine until host gaps are reproduced and a concrete compatibility requirement exists.

### Conversion, code generation, diff, and sample generation

- Candidate conversions include JSON with YAML, XML, CSV, TSV, TOML, INI, ENV, HCL, Docker Compose, and Properties. These formats have different data models; conversion must disclose lossy mappings, duplicate keys, scalar coercion, ordering, and unsupported types.
- Candidate code generation includes TypeScript interfaces, JSON Schema inference, and selected target languages. Provide a preview and output destination; do not overwrite source by default.
- Candidate structural diff can normalize object-key order while preserving array order and raw values. Keep VS Code's native text diff available and explain normalization before applying it.
- Candidate schema-driven mock/example generation should be deterministic when seeded, respect required fields and references, and avoid sending schemas or examples to external services.

### Other niche or high-impact integrations

- **Debugger visualization:** display selected debugger variables as bounded JSON/tree data; keep runtime objects in-memory and never serialize them to disk without an explicit action.
- **Local mock server:** serve a selected JSON document only after a user starts it; bind to loopback by default, display the port, and provide an obvious stop action.
- **Translation:** deferred. The researched example calls a hosted translation service. Any future integration needs an explicit opt-in, provider disclosure, secret handling, a local-only alternative, and a preview of changed strings.
- **Color-token helpers:** recognize color-like values and offer editor color previews only when detection is bounded and does not interfere with JSON validation.
- **Template-aware validation:** only if a documented preprocessor can validate rendered output without modifying the source or masking template errors.

## Candidate settings and configuration

Existing settings are `jsonStudio.editableMaxMB` (1–100 MiB, default 10) and `jsonStudio.explorerMaxNodes` (100–20,000, default 5,000). The Workbench exposes both and asks whether to save them to User or Workspace settings.

Potential settings below are design candidates, not current configuration keys:

| Candidate | Why it may help | Safety and UX constraint |
| --- | --- | --- |
| Graph node/depth limits | Tune graph detail for varied files and machines. | Keep strict hard upper bounds; never allow unbounded DOM/SVG creation. |
| Graph layout and label density | Improve readability for wide or deeply nested data. | Persist only stable presentation settings, not document contents. |
| Search scope and projection | Choose labels, values, paths, and match presentation. | Search locally; cap work and show truncation. |
| JSONL page, line, and sample budgets | Match memory and responsiveness needs. | Enforce absolute maximums and keep oversized-line behavior explicit. |
| Default command behavior | Choose output destination or formatting preference. | Avoid source-changing defaults and use VS Code editor settings when appropriate. |
| Optional engine paths/timeouts | Configure jq or other local tools. | Do not download or execute binaries silently; validate paths and report failures. |
| Schema catalog/cache behavior | Control future catalog refresh. | Network access must be opt-in, visible, and isolated from document contents. |
| Conversion/code-generation defaults | Select output format or target language. | Warn about lossy conversions and preserve the original document. |

Add a setting only when a real preference is identified. Prefer VS Code's existing editor and JSON language settings over duplicate controls.

## Format and file-type boundaries

The `.dev` format inventory contains JSON-related file types and dialects, but being listed there does not make them supported by the extension.

| Category | Examples to investigate | Considerations |
| --- | --- | --- |
| JSON dialects and streams | JSON, JSONC, JSON5, JSONL, NDJSON | JSON5 is not equivalent to JSONC; JSON Lines has independent per-line parsing and recovery. |
| JSON-based domain formats | GeoJSON, TopoJSON, package/config manifests | These remain JSON syntax with domain-specific rules; offer domain-aware inspection only as an explicit feature. |
| Binary interchange | BSON | Requires a binary parser and a documented mapping for dates, ObjectIds, decimals, binary values, and 64-bit integers. |
| Conversion sources/targets | YAML, XML, CSV, TSV, TOML, INI, ENV, HCL, Properties | Distinct types, comments, duplicate keys, ordering, and schema rules create conversion loss and security concerns. |
| Analytical datasets | Arrow, Avro, Parquet, Excel | Treat as separate data adapters, not JSON parsers; review dependency size, licensing, and large-file behavior. |

## 48 GitHub repositories reviewed

The entries below are references from [.dev/JSON-VSCode-Extension-List.md](./.dev/JSON-VSCode-Extension-List.md). At the research snapshot on 2026-12-07, repository README content and root extension/package metadata were reviewed when available. Descriptions summarize advertised concepts and are inspiration only; repository availability, maintenance, and behavior can change. No source code or assets were copied.

### Visualization and exploration

| Repository | Research signal |
| --- | --- |
| [mohitkumartoshniwal/jsonlens](https://github.com/mohitkumartoshniwal/jsonlens) | Interactive JSON graph visualization, including web and VS Code use and light/dark presentation. |
| [AykutSarac/jsoncrack.com](https://github.com/AykutSarac/jsoncrack.com) | Interactive graph visualization across JSON, YAML, XML, and CSV; a useful reference for format-adapter boundaries. |
| [ManuelGil/vscode-json-flow](https://github.com/ManuelGil/vscode-json-flow) | Node-based graph explorer with structured key/value/type/path/depth search and match projection concepts. |
| [sunmorgus/vscode-json-editor](https://github.com/sunmorgus/vscode-json-editor) | Tree-oriented JSON preview/editing, with a configurable theme. |
| [ccimage/jsonviewer](https://github.com/ccimage/jsonviewer) | JSON validation and tree viewing. |
| [ChaunceyKiwi/json-tree-view](https://github.com/ChaunceyKiwi/json-tree-view) | Generate a tree view from a JSON file. |
| [dutchigor/json-grid-viewer](https://github.com/dutchigor/json-grid-viewer) | Hierarchical grid presentation for JSON. |
| [lehoanganh298/json-lines-viewer](https://github.com/lehoanganh298/json-lines-viewer) | Preview JSON Lines data. |
| [datmt/Rapid-JSON-Search-VS-Code-Plugin](https://github.com/datmt/Rapid-JSON-Search-VS-Code-Plugin) | Search within the current JSON file. |
| [RandomFractals/vscode-data-preview](https://github.com/RandomFractals/vscode-data-preview) | Dataset preview, slicing, charting, and export across JSON and additional analytical formats. |

### Paths, validation, schemas, and completion

| Repository | Research signal |
| --- | --- |
| [weijunyu/vscode-json-path](https://github.com/weijunyu/vscode-json-path) | JSONPath extraction and path-oriented commands. |
| [richie5um/vscode-statusbar-json-path](https://github.com/richie5um/vscode-statusbar-json-path) | Current-node path surfaced in the status bar. |
| [MaloPolese/copy-json-path](https://github.com/MaloPolese/copy-json-path) | Copy the current JSON node path. |
| [nidu/vscode-copy-json-path](https://github.com/nidu/vscode-copy-json-path) | Copy the current node path from the editor. |
| [rioj7/vscode-json-validate](https://github.com/rioj7/vscode-json-validate) | Validate JSON fragments, JSON-with-comments, and JSON Lines separately. |
| [remcohaszing/vscode-schemastore](https://github.com/remcohaszing/vscode-schemastore) | Integrate schemas from the SchemaStore catalog. |
| [bhshawon/node-json-autocomplete](https://github.com/bhshawon/node-json-autocomplete) | Completion ideas for JSON imported into JavaScript or TypeScript. |

### Formatting, repair, and text transforms

| Repository | Research signal |
| --- | --- |
| [clemenspeters/vscode-extension-format-json](https://github.com/clemenspeters/vscode-extension-format-json) | Convert editor content to JSON language mode and format it. |
| [euskadi31/vscode-json-pretty-printer](https://github.com/euskadi31/vscode-json-pretty-printer) | JSON pretty-printing. |
| [randrade23/vscode-beautify-json](https://github.com/randrade23/vscode-beautify-json) | JSON beautification. |
| [supperchong/pretty-json](https://github.com/supperchong/pretty-json) | JSON formatting. |
| [vthiery/vscode-prettify-selected-json](https://github.com/vthiery/vscode-prettify-selected-json) | Format selected JSON. |
| [oliversturm/vscode-fix-json](https://github.com/oliversturm/vscode-fix-json) | Tolerant parsing and reformatting; preserve dialect/comment boundaries when considering similar behavior. |
| [zardoy/vscode-fix-all-json](https://github.com/zardoy/vscode-fix-all-json) | JSON fixes and individually configurable code actions. |
| [NextFaze/vscode-json-parse-stringify](https://github.com/NextFaze/vscode-json-parse-stringify) | Switch between stringified and parsed JSON. |
| [Ganesan-Chandran/vscode-json-utility](https://github.com/Ganesan-Chandran/vscode-json-utility) | JSON/TypeScript conversion, repair, and beautification commands. |
| [andyyaldoo/vscode-json](https://github.com/andyyaldoo/vscode-json) | Beautify, minify, escape, unescape, and validation utilities. |

### Conversion and code generation

| Repository | Research signal |
| --- | --- |
| [anhthang/vscode-xml2json](https://github.com/anhthang/vscode-xml2json) | Convert XML from a document, selection, or clipboard to JSON. |
| [hilleer/vscode-yaml-plus-json](https://github.com/hilleer/vscode-yaml-plus-json) | YAML/JSON conversion. |
| [Chukwuamaka/csvtojson-converter](https://github.com/Chukwuamaka/csvtojson-converter) | CSV/JSON conversion. |
| [khaeransori/vscode-json2csv](https://github.com/khaeransori/vscode-json2csv) | Bidirectional JSON/CSV conversion. |
| [GregorBiswanger/VSCode-json2ts](https://github.com/GregorBiswanger/VSCode-json2ts) | Generate TypeScript interfaces from JSON. |
| [doggy8088/quicktype-vscode-refresh](https://github.com/doggy8088/quicktype-vscode-refresh) | Generate code from JSON for multiple languages. |
| [rerodrigues/vscode-json-to-js](https://github.com/rerodrigues/vscode-json-to-js) | Convert JSON strings into JavaScript objects. |

### Sorting and organizing

| Repository | Research signal |
| --- | --- |
| [chen86860/vscode-extension-json-sorter](https://github.com/chen86860/vscode-extension-json-sorter) | Sort JSON objects. |
| [R35007/sort-json-vscode-extension](https://github.com/R35007/sort-json-vscode-extension) | Sort JSON objects and arrays. |
| [richie5um/vscode-sort-json](https://github.com/richie5um/vscode-sort-json) | Sort JSON object keys. |
| [fvclaus/vsc-sort-json-array](https://github.com/fvclaus/vsc-sort-json-array) | Sort array values. |

### Generation, productivity, debugging, and specialized tools

| Repository | Research signal |
| --- | --- |
| [DadroitOrganization/JSONGeneratorExtension](https://github.com/DadroitOrganization/JSONGeneratorExtension) | Generate random JSON data from custom templates. |
| [mine2chow/JSON-Helper](https://github.com/mine2chow/JSON-Helper) | Navigation improvements for JSON files. |
| [pranesh239/json-helper](https://github.com/pranesh239/json-helper) | Minify and beautify JSON strings. |
| [teddylun/json-utils](https://github.com/teddylun/json-utils) | A collection of JSON utilities. |
| [jpoehls/vscode-json-escaper](https://github.com/jpoehls/vscode-json-escaper) | Escape and unescape JSON text. |
| [codegrue/auto-translate-json](https://github.com/codegrue/auto-translate-json) | Translate JSON language files with a hosted translation service; treat data egress as an explicit privacy decision. |
| [timheuer/jsondbg](https://github.com/timheuer/jsondbg) | Display debugger values in a JSON-oriented webview. |
| [sarthikbhat/json-server-vscode](https://github.com/sarthikbhat/json-server-vscode) | Run a local JSON server from a file; evaluate bind address and lifecycle safety before adopting. |
| [YECHUNAN/json-color-token](https://github.com/YECHUNAN/json-color-token) | Detect color values and provide color previews/editing. |
| [ZainChen/vscode-json](https://github.com/ZainChen/vscode-json) | JSON language support and analysis utilities. |

## Research sources and constraints

- [.dev/JSON-Ultimate-VS-Code-Extension.md](./.dev/JSON-Ultimate-VS-Code-Extension.md) — architecture blueprint, large-file constraints, worker isolation, webview security, schemas, query, conversion, diff, and code generation. Its recommendations are exploratory and benchmark claims are not treated as independently verified.
- [.dev/JSON-VSCode-Extension-List.md](./.dev/JSON-VSCode-Extension-List.md) — curated GitHub project list and category labels.
- [.dev/JSON-List-of-File-Formats.md](./.dev/JSON-List-of-File-Formats.md) — candidate dialects, domain JSON, and conversion formats.
- [.dev/JSON-Extension-Naming-Guide.md](./.dev/JSON-Extension-Naming-Guide.md) — product naming and positioning context.
- Current behavior is defined by the extension source, `package.json`, tests, [README.md](./README.md), and [MISSING.md](./MISSING.md), not by the research list.

Any future network-backed catalog, translation, remote preview, or download feature must be opt-in, disclose what leaves the machine, and avoid transmitting document contents by default. Large-file features must have tested byte, node, depth, row, and time limits. All conversion and editing features must preserve the original on parse or validation failure and report lossy behavior before applying it.
