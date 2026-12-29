# Civilization V capture and verification

V uses separate gameplay captures for `base`, `gods-and-kings` and `brave-new-world`. All three [normalized profiles](../data/civ5/manifest.json) are verified and support ten languages. The site represents the static Civilopedia. It does not simulate player bonuses or changing game conditions.

## Prepare the language sources

Capture each profile using the [snapshot workflow](snapshot-workflow.md#capture-installed-game-caches). Use a Python environment with Pillow and Lupa's Lua 5.1 runtime (`lupa.lua51`).

The macOS captures supply English, French, German, Italian and Spanish. If a Base language is missing, install that language through Steam, load the Civilopedia and exit the game. Archive the pack before switching languages again. For example, to preserve French, run the following commands.

```sh
assets='/absolute/path/to/Civilization V.app/Contents/Assets'
pnpm snapshot capture --game civ5 --output artifacts/snapshots/civ5-fr_FR
python3 -m tools.data.civ5.localization \
  --snapshot artifacts/snapshots/civ5-fr_FR --assets "$assets" \
  --locale fr_FR --output artifacts/localization/civ5-fr_FR
```

Repeat for `de_DE`, `it_IT` and `es_ES` as needed. The exporter checks the Steam build and English Base records before using a supplement. Archived packs fill missing keys. Captured expansion and DLC values take precedence.

Keep the private `windows-xml.zip` for import. [The XML reader](../tools/data/civ5/windows_xml.py) checks the archive inventory and hashes, excludes alternate map packs and applies Base, shared DLC, Gods & Kings and Brave New World in profile order. Missing, empty or conflicting winning values fail import.

The importer compares the five macOS dictionaries with the XML, including gender and plurality, then adds Japanese, Korean, Polish, Russian and Traditional Chinese. These five languages have XML provenance without Windows cache verification. The importer checks nested references across all ten dictionaries and records source details in `provenance.json`.

## Export each profile

The example assumes a matching snapshot named `civ5-base` and four archived Base packs. Change `profile` and the snapshot path for each export. Use new output directories.

```sh
profile=base
snapshot="artifacts/snapshots/civ5-$profile"
candidate="artifacts/candidates/civ5-$profile"

python3 -m tools.data.civ5.capture \
  --profile "$profile" --snapshot "$snapshot" --assets "$assets" --output "$candidate" \
  --base-localization artifacts/localization/civ5-fr_FR \
  --base-localization artifacts/localization/civ5-de_DE \
  --base-localization artifacts/localization/civ5-it_IT \
  --base-localization artifacts/localization/civ5-es_ES
python3 -m tools.data.civ5.artwork \
  --snapshot "$snapshot" --candidate "$candidate" --assets "$assets" \
  --output "artifacts/research/civ5-$profile"
```

[Content extraction](../tools/data/civ5/content.py) composes prose, numbered histories, rewards and technology abilities. [Panel capture](../tools/data/civ5/panels.py) runs the shipped `SelectArticle` handlers with `Game` absent and records visible controls, expressions and linked entries in native XML order. [Text formatting](../tools/data/civ5/text.ts) handles grammatical forms and malformed markup while preserving the original dictionary values.

The artwork exporter reconstructs native atlases from loose textures and DX9 FPKs. Its reports distinguish pages without an artwork request from unresolved requests. Import verifies that each export belongs to its candidate and compares sprite crops with the original portraits.

## Import and verify

Export the shared chapter sprite once.

```sh
python3 -m tools.data.civ5.chapters --assets "$assets" \
  --output artifacts/research/civ5-chapters
```

Use the [V import command](../data/README.md#import-a-game) with all three candidates and artwork exports. After updating `data/civ5/`, check the rendered articles and run the [browser suite](../tests/README.md#built-application-verification).

```sh
BUILD_GAME=5 pnpm build
BUILD_GAME=5 pnpm verify:civ5
```

The [page audit](../tools/verify/civ5-pages.ts) checks all supported locales for unresolved markup, fallback text, panel counts and portrait references. It checks robots metadata against the build setting and V sitemap coverage on indexable builds. Manual comparisons with the live game are still useful for grammar, layout and portrait selection.

## Replaying the original source audits

These optional checks depend on private source archives. Both scripts expect `civ5-base-2026-11-06`, `civ5-gods-and-kings-2026-11-06` and `civ5-observed-2026-11-06` (Brave New World) under `artifacts/snapshots/` by default. Keep the language archives named by the manifests under `artifacts/localization/`.

Supply a `--captures` directory with exports named `base/`, `gods-and-kings/` and `brave-new-world/`. The coverage check also reads a merged `artwork-report.json` keyed by request, `artwork-coverage.json` keyed by profile and the reported PNG paths under `portraits/`.

```sh
python3 -m tools.data.civ5.audit_panels --captures /path/to/v-audit-inputs --assets "$assets"
python3 -m tools.data.civ5.audit --captures /path/to/v-audit-inputs --decode-artwork
```

The panel audit replays static handlers and independently checks resource relationships against SQL. The coverage audit compares source fields, the five macOS languages and portrait exports. It predates the Windows XML supplement. Use the normalized profile audits and rendered-page checks for ten-language coverage.
