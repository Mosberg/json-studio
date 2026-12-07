# JSON Studio Maybe Backlog

This is an optional idea bank, not a commitment or a claim that the features exist. The bounded Tree/Graph/Node Graph Workbench is tracked as a committed foundation in [PLAN.md](./PLAN.md); the broader product and repository research is in [POSSIBLE.md](./POSSIBLE.md). Promote additional ideas into [PLAN.md](./PLAN.md) and [TODO.md](./TODO.md) only after deciding they are worth building.

## Optional format support

### GeoJSON and TopoJSON inspectors

**Potential value:** Give geospatial users a domain-aware view beyond generic JSON editing.

**Possible features and commands**

- `JSON Studio: Inspect GeoJSON` for `Feature`, `FeatureCollection`, `GeometryCollection`, and geometry types.
- Show feature counts, geometry types, properties, bounding boxes, and coordinate extents.
- Offer an optional local map preview with feature selection linked to the source JSON and no network-backed map tiles by default.
- Validate GeoJSON structure and coordinate nesting; keep validation distinct from generic JSON syntax diagnostics.
- `JSON Studio: Inspect TopoJSON` for topology objects and shared arcs.
- Convert selected TopoJSON objects to GeoJSON only through an explicit command, preserving the original file.

**Possible options:** Map preview visibility, coordinate precision, and whether to show geometry/property summaries. Do not add settings until a prototype demonstrates a real preference need.

**Compatibility requirements:** Test every supported geometry type, malformed coordinates, empty collections, large feature collections, TopoJSON arc references, and round-trip behavior for any conversion. Do not silently reinterpret coordinate reference systems.

### JSON5

**Potential value:** Edit configuration files using JSON5 syntax without first converting them to strict JSON.

**Possible features and commands**

- Recognize `.json5` files and use a JSON5-aware parser rather than treating JSONC as equivalent.
- Provide dialect-aware formatting and diagnostics while preserving comments, quote style, unquoted keys, trailing commas, and other supported JSON5 syntax.
- Consider `JSON Studio: Format JSON5` and `JSON Studio: Convert JSON5 to JSON` as separate operations; conversion must disclose syntax that cannot be represented in strict JSON.
- Integrate with JSON Schema only if VS Code's native service supports the required JSON5 document behavior.

**Possible options:** Quote style, indentation, and trailing-comma style. Prefer VS Code editor settings where possible and avoid overlapping settings.

**Compatibility requirements:** Pin the supported JSON5 grammar and test syntax-preserving edits, comments, strings, numeric forms, malformed input, and conversion loss. JSONC support alone does not provide JSON5 compatibility.

### BSON import and export

**Potential value:** Interoperate with applications that exchange BSON documents; this is a binary conversion workflow, not ordinary text editing.

**Possible features and commands**

- `JSON Studio: Import BSON as JSON` and `JSON Studio: Export JSON to BSON`, both user-triggered.
- Provide an explicit, documented mapping for BSON-specific types such as ObjectId, dates, binary values, 64-bit integers, and decimals.
- Keep BSON documents out of the text editor until a successful decode; never silently treat arbitrary binary files as JSON.

**Possible options:** Extended-JSON representation, numeric precision policy, and a maximum conversion size. Defaults must preserve type information or clearly explain any lossy mapping.

**Compatibility requirements:** Assess codec dependency maintenance, licensing, security, and supported BSON versions before implementation. Test binary fixtures, malformed/truncated input, special types, large documents, and JSON-to-BSON round trips.

## Other speculative product capabilities

- **Streaming large-JSON editor:** A read-only or lazy tree/preview for files beyond current transformation and Explorer limits; consider a custom editor only after specifying editing, save, undo, and remote-workspace behavior.
- **Advanced data workbench:** Query playground, array-field analysis, richer graph visualization, structural diff, cross-format conversion, and code generation. Each should be a separate, testable module rather than an all-at-once feature bundle.
- **Dedicated schema discovery:** SchemaStore catalog lookup or schema-selection helpers only if they improve on VS Code's native JSON Schema service without duplicating validation or changing source files.
- **Schema-driven sample generation:** Create example documents from an active schema with deterministic output and explicit handling of required fields and references.

These ideas have no committed commands, settings, release dates, or compatibility guarantees yet.
