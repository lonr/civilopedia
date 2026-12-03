# Documentation

The application is Solid 2 + Start Mode with one normalized dataset contract for V, VI and VII. Start with the [project README](../README.md), [dataset contract](../data/README.md) and [tooling guide](../tools/README.md).

| Maintained guide | Scope |
| --- | --- |
| [Native capture workflow](snapshot-workflow.md) | Capture private inputs, extract candidates/artwork, import complete datasets and verify them. |
| [Civilopedia order](civilopedia-order.md) | Chapter, group, entry, and Facts ordering rules with comparison pages for V, VI, and VII. |
| [Game artwork](game-assets.md) | Normalized image ownership, encoding, provenance and publication. |
| [VI BLP extraction](blp-extraction.md) | Supported decoder formats, commands and validation. |
| [V integration audit](civ5-integration.md) | Source coverage, language scope and outstanding acceptance checks. |
| [Cloudflare builds](cloudflare-builds.md) | Combined Worker packaging, capacity checks and local dry runs. |
| [VI native facts audit](native-layout-audit.md) | Standard regression-fixture comparison; not a current all-profile visual audit. |
| [Test guide](../tests/README.md) | Suite responsibilities, fixtures, dependencies and commands. |

`reference/` holds the [native VI artwork inventory](reference/native-civilopedia-assets.md) and its machine-readable source evidence. It inventories the game, including interface textures the application no longer publishes.

`audits/civ6/` holds the import, native-layout and research-facts reports for the checked-in 1,121-page Standard regression fixture. Tests read the research-facts report. The normalized Standard release dataset comes from a later capture and contains 1,115 articles. Keep the reports with their source hashes and regenerate them only against matching inputs.

The [verification log](../VERIFICATION.md) records dated release checks. Builds and browser tests write fresh reports under `artifacts/solid/` or `artifacts/solid/civ<game>/` for a scoped target.

When changing a workflow, update its maintained guide and affected links. Record dated measurements with their candidate identity and validation scope. Keep test fixtures separate from application build inputs.
