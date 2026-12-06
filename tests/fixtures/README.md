# Regression fixtures

`civ6/` preserves the original VI Standard native-schema snapshot. It is intentionally distinct from the clean Standard profile in `data/civ6/`: the fixture contains 1,121 entries, while the normalized clean Standard dataset contains 1,115. Do not change the expected fixture inventory to match a newer extraction.

| Path | Used for |
| --- | --- |
| `civ6/standard/content.json` | Chapter/group ordering, layouts, native facts and research relationship regression tests. |
| `civ6/standard/translations/` | The twelve source locale dictionaries, including grammar metadata. |
| `civ6/standard/native-fact-expressions.json` | Native expression dependencies retained with the captured content. |
| `civ6/catalogs/` | Expected localized identities and title coverage. |
| `civ6/runtime/` | Resolved strings for native fact and localization checks. |

Locale filenames retain native identifiers (`en_US`, `zh_Hans_CN`, etc.). They are not the canonical locale paths used by normalized application datasets.

Matching source audit evidence lives in `docs/audits/civ6/`. `research-facts-audit.json` independently records SQL prerequisite/progression edges checked by `tests/data/research-facts.test.ts`. `tools/data/civ6/audit_layouts.ts` regenerates those research/native-layout reports using matching private game sources and the fixture; it is not part of ordinary tests or builds.

The low-level VI capture tool still has an explicit fixture-writing mode when invoked without an output directory. For routine capture work, always provide a new private `--output` and matching snapshot as shown in the [capture guide](../../docs/snapshot-workflow.md). Review fixture changes together with their matching audit evidence. Application builds read only complete normalized `data/civ<game>/` datasets and never fall back to these fixtures.
