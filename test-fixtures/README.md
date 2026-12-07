# JSON Studio test fixtures

These deterministic, synthetic examples can be used to try JSON Studio's supported file workflows and size behavior. They contain no real user data and are not included in the packaged VSIX.

Generate or refresh the files with:

```sh
npm run generate:fixtures
```

Each format directory contains `small`, `medium`, `big`, and `large` files with minimum sizes of 2 KiB, 64 KiB, 512 KiB, and 2 MiB respectively. The actual size is slightly larger when needed to finish a complete record. Git preserves these fixtures with LF line endings so their byte tiers stay consistent across platforms.

| Directory | Extension | Structure |
| --- | --- | --- |
| `json/` | `.json` | Strict JSON document with a metadata object and records array |
| `jsonc/` | `.jsonc` | JSONC document with a comment and intentional trailing commas |
| `jsonl/` | `.jsonl` | One strict JSON record per line |
| `ndjson/` | `.ndjson` | One strict JSON record per line |

`npm test` verifies that all 16 generated files exist, stay within their expected size tier, and parse according to their file format.
