# Civilopedia data

The repository tracks complete normalized game datasets and site-authored content. An ordinary build reads these files directly. Only a refresh of game data requires private captures and image encoding.

## Site translations

Edit [shared/locales/](shared/locales/) for interface messages, article section labels and name templates. The English home page description is `messages.metaDescription` in [en-US.json](shared/locales/en-US.json). The same translation key supplies the localized app manifest description.

[Locale validation](../tools/data/site-locales.ts) compares keys and placeholders with English. Preparation includes translated messages in the offline catalogs. Official in-game text comes from the individual game datasets.

## Wikipedia links

[shared/wikipedia.json](shared/wikipedia.json) maps Wikidata QIDs to article identities by game. Check the English in-game history against the Wikipedia article before adding a match. Multiple personas of one person can share a QID. Leave entries unlinked when the topic is broader, fictional or ambiguous.

```sh
pnpm data:wikipedia
pnpm data:wikipedia:coverage
```

The refresh fetches sitelinks in batches of up to 50, retrieves Simplified and Traditional Chinese display titles and writes the file once all batches succeed. Review the diff. Use `pnpm data:wikipedia --chinese-titles` to refresh only Chinese labels from the saved sitelinks. Builds and offline editions use the checked-in titles.

Coverage counts each identity once per game across profiles or Ages. The default report covers leaders and wonders, excluding VI city projects from wonders. Generic wonders can remain unmatched. Add `--all` to count all article identities except introductions and front pages.

## Dataset contract

[The validator](../src/lib/game-data.ts) checks schema version 2, complete ordered profiles, [required locales](../src/lib/required-locales.json), file sizes, SHA-256 hashes, registered artwork and sprite bounds. A selected game must include every profile or Age.

| Game | Profile IDs in manifest order | Languages per profile |
| --- | --- | ---: |
| [V](civ5/manifest.json) | `base`, `gods-and-kings`, `brave-new-world` | 10 |
| [VI](civ6/manifest.json) | `standard`, `rise-and-fall`, `gathering-storm` | 12 |
| [VII](civ7/manifest.json) | `antiquity`, `exploration`, `modern` | 12 |

```text
data/civ<game>/
  manifest.json
  profiles/<id>/
    content.json
    locales/<locale>.json
    artwork.json
    provenance.json
    audit.json             # V localization audit
    expressions.json       # VI native text expressions
  images/<sha256>.webp
```

Locale filenames use canonical identifiers such as `en-US` and `zh-Hans-CN`. The manifest includes article counts, a file inventory and `imageEncoding` records linking original PNG hashes to optimized images. Each adapter interprets its game's content. [Regression fixtures](../tests/fixtures/README.md) are separate test inputs.

## Import a game

First prepare the matching [native candidates](../docs/snapshot-workflow.md) and [artwork](../docs/game-assets.md). Run the importer with Python 3, Node and `cwebp` on `PATH`. V also needs Pillow for sprite comparisons. The examples below write to **new private directories** for review. Substitute your actual paths.

```sh
pnpm data:import 5 --output artifacts/imports/civ5 \
  --base artifacts/candidates/civ5-base \
  --gods-and-kings artifacts/candidates/civ5-gods-and-kings \
  --brave-new-world artifacts/candidates/civ5-brave-new-world \
  --windows-xml /private/windows-xml.zip \
  --artwork artifacts/research/civ5-base \
  --artwork artifacts/research/civ5-gods-and-kings \
  --artwork artifacts/research/civ5-brave-new-world \
  --chapters artifacts/research/civ5-chapters/chapter-icons.json \
  --chapter-image artifacts/research/civ5-chapters/images/*.png

pnpm data:import 6 --output artifacts/imports/civ6 \
  --standard artifacts/candidates/civ6-standard \
  --rise-and-fall artifacts/candidates/civ6-rise-and-fall \
  --gathering-storm artifacts/candidates/civ6-gathering-storm

pnpm data:import 7 --output artifacts/imports/civ7 \
  --candidate artifacts/candidates/civ7-three-ages \
  --artwork artifacts/research/civ7-portraits \
  --chapter-manifest artifacts/research/civ7-chapters/chapter-icons.json \
  --chapter-image artifacts/research/civ7-chapters/images/*.png \
  --inline-manifest artifacts/research/civ7-inline/inline-icons.json \
  --inline-image artifacts/research/civ7-inline/images/*.png
```

To update the checkout, replace `--output artifacts/imports/civ<game>` with `--replace` in the corresponding command. The default destination is `data/civ<game>/`. An existing destination requires `--replace`. The importer stages the entire dataset and runs the build's validator before swapping directories. A failed import preserves the previous dataset.

Run the [verification checks](../tests/README.md) against the updated checkout. Commit the manifest, profile files and optimized images together. Keep captures, original game PNGs, databases and logs in ignored `artifacts/` or other private storage.
