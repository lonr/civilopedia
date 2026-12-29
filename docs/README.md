# Documentation

Start with the [project README](../README.md) to run the site locally. All commands assume the repository root.

## Development and releases

| Task | Guide |
| --- | --- |
| Find the source for a build step or select a game | [Tooling and build targets](../tools/README.md) |
| Run automated checks, review accessibility or locate reports | [Testing and verification](../tests/README.md) |
| Check chapter, entry and Facts ordering across languages | [Civilopedia ordering](civilopedia-order.md) |
| Package a combined build, preview the four Workers or configure Workers Builds | [Cloudflare builds](cloudflare-builds.md) |
| Stage two releases and manage a coordinated rollback | [Serialized releases](partitioned-release-compatibility.md) |

## Data and artwork

| Task | Guide |
| --- | --- |
| Update site text, Wikipedia links or a normalized dataset | [Dataset contract and imports](../data/README.md) |
| Capture private game caches and prepare import candidates | [Native capture workflow](snapshot-workflow.md) |
| Reproduce V localization, sidebar and artwork checks | [Civilization V integration](civ5-integration.md) |
| Trace image sources, update sprites or change encoding quality | [Game artwork](game-assets.md) |
| Decode and verify VI interface textures | [Civilization VI BLP extraction](blp-extraction.md) |

## Civilization VI reference material

The [Standard regression fixture](../tests/fixtures/README.md) has its own [native facts comparison](native-layout-audit.md) and [audit reports](audits/civ6/). Keep the reports with their matching source hashes. They describe the fixture, which differs from the Standard dataset used by the site.

The [native artwork inventory](reference/native-civilopedia-assets.md) and [source records](reference/native-civilopedia-assets.json) include interface textures found in the game. For images used by the site, consult each profile's `artwork.json`.
