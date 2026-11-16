# Documentation

The application is Solid 2 + Start Mode with one normalized dataset contract for V, VI and VII. Start with the [project README](../README.md), [dataset contract](../data/README.md) and [tooling guide](../tools/README.md).

| Maintained guide | Scope |
| --- | --- |
| [Native capture workflow](snapshot-workflow.md) | Capture private inputs, extract candidates/artwork, import complete datasets and verify them. |
| [Game artwork](game-assets.md) | Normalized image ownership, encoding, provenance and publication. |
| [VI BLP extraction](blp-extraction.md) | Supported decoder formats, commands and validation. |
| [V integration audit](civ5-integration.md) | Source coverage, language scope and outstanding acceptance checks. |
| [Cloudflare builds](cloudflare-builds.md) | Selected-target build, preview, verification and deployment. |
| [VI native facts audit](native-layout-audit.md) | Standard regression-fixture comparison; not a current all-profile visual audit. |
| [Test guide](../tests/README.md) | Suite responsibilities, fixtures, dependencies and commands. |

`reference/` holds the [native VI artwork inventory](reference/native-civilopedia-assets.md) and its machine-readable source evidence. It inventories the game, including interface textures the application no longer publishes.

`audits/civ6/` holds measured source/import reports. The native-layout and research-facts reports describe the checked-in Standard regression fixture; the latter is consumed by tests. These are evidence for their captured inputs, not fresh release verification. Keep them with their source hashes; regenerate them only against matching inputs.

Current release evidence is in [VERIFICATION.md](../VERIFICATION.md); generated reports belong under ignored `artifacts/`.

When changing a workflow, update its maintained guide and affected links. Record dated measurements with their candidate identity and validation scope. Keep test fixtures separate from application build inputs.
