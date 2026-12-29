# Native capture workflow

Use this guide to refresh a game's [normalized dataset](../data/README.md). Ordinary builds use the files already in Git. Keep game caches, candidate exports, original PNGs and logs under ignored `artifacts/` or in other private storage.

1. Capture a separate session for each profile or Age and verify the snapshot.
2. Prepare [V](civ5-integration.md), [VI](#civilization-vi) or [VII](#civilization-vii) candidates with the matching assets.
3. [Import and verify](#import-and-verify) the complete game.

## Capture installed game caches

Run the command for the game you are updating, changing the output name for each profile or Age. Verify each capture before extraction.

```sh
pnpm snapshot capture --game civ5 --output artifacts/snapshots/civ5-base
pnpm snapshot capture --game civ6 --output artifacts/snapshots/civ6-gathering-storm
pnpm snapshot capture --game civ7 --output artifacts/snapshots/civ7-antiquity
pnpm snapshot verify artifacts/snapshots/civ6-gathering-storm
```

The defaults target macOS Steam caches. Use `--cache`, `--log` and `--steam-manifest` for other locations. Keep the matching component log for VI and VII.

SQLite databases are opened read-only and copied using SQLite's backup API, including committed WAL data. Each copied database passes `quick_check`. Source database, WAL, journal and supplied log/manifest signatures must remain unchanged during the operation. A change discards the staged output. Backups time out instead of waiting indefinitely for a busy game. Capture after the game has finished loading and stopped changing its caches, preferably after exit. Confirm that the log and databases belong to the same session.

Review these files after capture.

- `manifest.json` — schema version, game/build, hashes, source paths, modification times, observed profile and explicit limitations.
- `cache/` — SQLite backups for extraction.
- `component-evidence.json` — parsed component-log evidence, including VI's final target-package/application sequence when available.
- `inventory.json` — query-derived VI/VII article identities, active sections, rejected rows and limitations. The generic V snapshot inventory does not enumerate articles. Use the [V Lua adapter](civ5-integration.md).
- `localization-report.json` — per-locale record counts and missing article-name keys. This is not a full prose/grammar coverage audit.

VII binds the single active Age from the database. A capture with zero or multiple active Ages fails. VI expansion inference requires a gameplay table marker and completed component log evidence. Standard requires a completed gameplay log with no active gameplay mods, no expansion marker tables, and Standard as the only configured ruleset. Modes and scenario remain unknown until separately established. All captured profiles are `observed-not-certified`.

## Civilization VI

### Compare page inventories

```sh
pnpm snapshot compare \
  --before tests/fixtures/civ6/standard/content.json \
  --after artifacts/snapshots/civ6-gathering-storm/inventory.json \
  --output artifacts/research/civ6-gathering-storm-diff.json
```

This example compares the [Standard fixture](../tests/fixtures/README.md) with a Gathering Storm capture. It reports added and removed routes and unambiguous page moves. For differences in prose and facts, compare completed candidates below.

### Extract a candidate per ruleset

Repeat the following steps for `standard`, `rise-and-fall` and `gathering-storm` with the corresponding snapshot and candidate paths. Install Lua 5.4 or newer with the executable available as `lua`. The extractor also calls `python3` for snapshot verification and localization replay.

```sh
pnpm capture:civ6 \
  --cache artifacts/snapshots/civ6-gathering-storm/cache \
  --snapshot artifacts/snapshots/civ6-gathering-storm \
  --assets '/absolute/path/to/Civ6.app/Contents/Assets' \
  --ruleset gathering-storm \
  --experimental \
  --output artifacts/candidates/civ6-gathering-storm
```

Use a new output directory for every attempt. Keep `--snapshot` and `--experimental` for all three rulesets. The extractor verifies the snapshot checksums and checks that the requested ruleset and cache directory match the manifest. **Without `--output` and `--snapshot`, Standard capture writes the tracked fixtures and audit reports.**

Native fact sources resolve in Expansion2 → Expansion1 → Base order for Gathering Storm, and Expansion1 → Base for Rise and Fall. Selected source paths and hashes are recorded in `data/capture-provenance.json`. Mode and third-party UI overrides are not supported. This explicit overlay is provisional until verified against each profile's applied import actions.

`candidate-status.json` starts as `incomplete` and changes to `extracted-unverified` only after the exporter finishes. Both states have `publishable: false`. Discard partial candidates marked `incomplete`. The candidate contains native-schema articles, translations, catalogs, captured native facts and a research relationship audit.

The independent technology/civic audit checks direct prerequisite/progression edges. XP2 `RandomPrereqs` suppresses displayed prerequisites as the native layouts do. Progression checks and checks for other missing edges still run.

### Prepare VI artwork and localization

Extract UI packages with the [BLP tools](blp-extraction.md), then run these steps in order. The artwork step updates the candidate’s `content.json` and writes `ui-art.json` and `artwork-publication.json`.

```sh
python3 -m tools.data.civ6.audit_artwork \
  --snapshot artifacts/snapshots/civ6-gathering-storm \
  --candidate artifacts/candidates/civ6-gathering-storm \
  --assets '/absolute/path/to/Civ6.app/Contents/Assets' \
  --extracted artifacts/blp \
  --output artifacts/candidates/civ6-gathering-storm/data/artwork-audit.json
python3 -m tools.data.civ6.artwork \
  --candidate artifacts/candidates/civ6-gathering-storm --extracted artifacts/blp
python3 -m tools.data.civ6.inline_icons \
  --candidate artifacts/candidates/civ6-gathering-storm \
  --snapshot artifacts/snapshots/civ6-gathering-storm \
  --assets '/absolute/path/to/Civ6.app/Contents/Assets' \
  --extracted artifacts/blp
```

The audit resolves captured native icon requests and records source hashes, atlas geometry and unresolved cases. Resolve gaps against the matching game session before importing. Native candidates keep artwork under their own `data/artwork/` directory. Builds reject unresolved inline tokens.

The [artwork guide](game-assets.md) explains how the importer combines these files with the shared chapter and inline sheets.

Expansion text replay follows the completed gameplay component sequence. For a localization comparison, take a **newer** snapshot of the same ruleset on the same recorded Steam build. The example uses `civ6-gathering-storm-recheck`. The second command compares fields across two completed candidates from the same Steam build.

```sh
mkdir -p artifacts/research
python3 -m tools.data.civ6.compare_localization \
  --candidate artifacts/candidates/civ6-gathering-storm \
  --snapshot artifacts/snapshots/civ6-gathering-storm-recheck \
  --output artifacts/research/civ6-localization-comparison.json
python3 -m tools.data.civ6.compare_candidates \
  --before artifacts/candidates/civ6-standard \
  --after artifacts/candidates/civ6-gathering-storm \
  --output artifacts/research/civ6-profile-fields.json
```

## Civilization VII

VII needs one verified capture per Age. The capture adapter uses Node to run the shipped Civilopedia model against read-only caches.

```sh
assets='/absolute/path/to/CivilizationVII.app/Contents/Resources'
python3 -m tools.data.civ7.capture --assets "$assets" \
  --output artifacts/candidates/civ7-three-ages \
  artifacts/snapshots/civ7-antiquity \
  artifacts/snapshots/civ7-exploration \
  artifacts/snapshots/civ7-modern
```

The adapter exports inventories with and without SSO. The normalized importer uses `withSSO`. Export portraits, chapter icons and inline glyphs using the installed assets, Pillow and a local BLP Studio checkout. Use a new private directory for each export.

```sh
python3 -m tools.data.civ7.portraits \
  --assets "$assets" --blp-studio /absolute/path/to/blp-studio \
  --candidate artifacts/candidates/civ7-three-ages \
  --output artifacts/research/civ7-portraits
python3 -m tools.data.civ7.chapters \
  --assets "$assets" --blp-studio /absolute/path/to/blp-studio \
  --output artifacts/research/civ7-chapters
python3 -m tools.data.civ7.inline_icons \
  --assets "$assets" --blp-studio /absolute/path/to/blp-studio \
  --candidate artifacts/candidates/civ7-three-ages \
  --output artifacts/research/civ7-inline
```

The audited BLP Studio parser revision was `396f1a08d628bf649f7082d228e278978519772e`.

## Import and verify

Use the [import command for your game](../data/README.md#import-a-game). After updating the checkout, run the [source checks and matching build and browser checks](../tests/README.md). A single-game build is useful for testing. [Production packaging](cloudflare-builds.md) requires the combined build.

To compare VII against its original private captures, run the following command. Include `--assets` for native panel comparisons.

```sh
node tools/verify/civ7-data.ts --assets "$assets" \
  artifacts/snapshots/civ7-antiquity \
  artifacts/snapshots/civ7-exploration \
  artifacts/snapshots/civ7-modern
```
