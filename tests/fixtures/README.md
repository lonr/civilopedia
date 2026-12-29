# Regression fixtures

The VI Standard fixture preserves 1,121 entries from the original native capture. The [normalized Standard profile](../../data/civ6/manifest.json) comes from a later capture with 1,115 entries. Keep fixture expectations tied to their original capture. Builds read only the normalized datasets.

| Path | Used for |
| --- | --- |
| `civ6/standard/content.json` | Chapter/group ordering, layouts, native facts and research relationship regression tests. |
| `civ6/standard/translations/` | The twelve source locale dictionaries, including grammar metadata. |
| `civ6/standard/native-fact-expressions.json` | Native expression dependencies retained with the captured content. |
| `civ6/catalogs/` | Expected localized identities and title coverage. |
| `civ6/runtime/` | Resolved strings for native fact and localization checks. |

The fixture uses native locale identifiers such as `en_US` and `zh_Hans_CN`. [Normalized datasets](../../data/README.md#dataset-contract) use `en-US` and `zh-Hans-CN`.

## Matching evidence

The [native facts audit](../../docs/native-layout-audit.md) covers this fixture. [Research relationship tests](../data/research-facts.test.ts) use the [SQL audit](../../docs/audits/civ6/research-facts-audit.json) for technology and civic prerequisites and progression.

[Layout replay](../../tools/data/civ6/audit_layouts.ts) regenerates the layout and research reports using matching private sources. Review fixture changes with the corresponding [audit files](../../docs/audits/civ6/).

For a routine [VI capture](../../docs/snapshot-workflow.md#extract-a-candidate-per-ruleset), specify a new private `--output` directory and matching `--snapshot`. Standard capture without either option writes to tracked fixture and report directories.
