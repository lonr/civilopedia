# Civilization V integration audit — 2026-11-13

V remains a **data preview**, with `pilot` profile status, per-route `noindex` metadata, an explicit `/civilization/5/*` noindex response-header rule, and exclusion from sitemaps. Required-key coverage in all five supported languages, native static sidebar replay and requested artwork coverage pass the measured checks below. Full matched live-game panel, grammar and visual acceptance remains open. Do not remove the preview safeguards based on the absence of visible text tokens.

The same Solid application serves V, VI and VII. Base, Gods & Kings and Brave New World retain their original inventories, article identities, static values, and five locale variants. No captures, databases, translation dictionaries or installed game files are copied into the deployed artifact.

## Measured coverage

| Profile | Articles | Required keys | Resolved per EN/FR/DE/IT/ES | Missing per locale | English fallback per locale | Numbered history sections | Artwork requests resolved |
|---|---:|---:|---:|---:|---:|---:|---:|
| Base | 1,080 | 3,972 | 3,972 | 0 | 0 | 450 | 657 / 657 |
| Gods & Kings | 1,315 | 4,966 | 4,966 | 0 | 0 | 605 | 788 / 788 |
| Brave New World | 1,562 | 5,913 | 5,913 | 0 | 0 | 720 | 953 / 953 |

Counts include selected native chapter headings, paragraph bodies, quotes, reference names, technology templates/arguments and the closure of nested references across all five locales. Structural prefixes are excluded. English fallback is measured by missing source keys, never by equality with English text. These are key counts, not translation percentages for whole articles. All five supported languages have zero missing/fallback keys in all three profiles. This certifies the audited text-key inventory, not every native grammatical form or live-player panel.

The audit independently compares 4,384 / 5,580 / 6,659 exported fields against the three checksum-verified gameplay captures. It checks numbered heading/body pairs in order and finds no exported articles without prose. It does not certify every static sidebar calculation or grammatical form against the running game.

The three original gameplay captures contain 12,406 English Base records and no other Base languages. Steam installs V's Base language packs when its language setting changes; they must be archived before another switch. The French capture `artifacts/snapshots/civ5-french-2026-11-13-01` and language archive `artifacts/localization/civ5-fr_FR-2026-11-13-01` now preserve 12,405 French Base records and all 44 installed French XML files. Every cached French row matches its XML after outer text whitespace trimming; gender and plurality match exactly. The English Base records match all three original captures exactly, on Steam build 4390913.

The German capture `artifacts/snapshots/civ5-german-2026-11-13-01` and archive `artifacts/localization/civ5-de_DE-2026-11-13-01` preserve another 12,405 Base rows and 44 XML files. They pass the same XML/cache, grammar metadata, Steam-build and English Base compatibility checks. Steam removed the installed French Base XML during the German switch; the archived French source reproduced identical French dictionaries without requiring those files to remain installed.

The Italian capture `artifacts/snapshots/civ5-italian-2026-11-13-01` and archive `artifacts/localization/civ5-it_IT-2026-11-13-01` preserve 12,404 Base rows and 44 XML files. All Italian cached rows match installed XML after outer whitespace trimming; gender/plurality, Steam build and English Base compatibility checks pass. Both previous archived languages reproduce identical dictionaries after Steam removed their installed files.

The Spanish capture `artifacts/snapshots/civ5-spanish-2026-11-13-01` and archive `artifacts/localization/civ5-es_ES-2026-11-13-01` preserve the final 12,404 Base rows and 44 XML files. Every cached Spanish row matches its XML after outer whitespace trimming, including exact gender/plurality metadata. Steam build and English Base compatibility checks pass.

The French, German, Italian and Spanish supplements fill only absent keys. Existing profile-specific DLC/expansion text wins on overlaps, preserving 366 / 1,648 / 2,741 required rows per supplemented language while adding the missing 3,493 / 3,190 / 3,016 Base rows. Gameplay inventories, static fields and artwork records are unchanged. Adding Spanish preserved the English, French, German and Italian dictionaries exactly. All four additional Base language packs are now archived; no further Steam language switches are required for the supported Mac locale scope.

## Composition and artwork

`tools/data/civ5/content.py` follows the shipped Civilopedia handlers for concept summaries/extended information/design notes; game info, strategy and history panels; numbered civilization/leader headings and bodies; leader titles, dates, traits and factoids; religion/belief summaries; and league-project rewards. Building help identical to strategy is omitted once. Native tab indentation and the malformed shipped Robotics newline marker are normalized at rendering time; raw source text and hashes remain intact. The shared safe-text renderer recognizes explicit list markers exactly, so `[NEWLINE]` produces a line break without a bullet. Technology abilities include the native movement/yield templates and static embarkation/diplomacy/bridge flags. Unit free-promotion names, links and available icons are retained. Dynamic game-speed/player/league calculations remain outside this static reference export.

The artwork extractor resolves the captured profile's atlas name, portrait index and largest available size up to 256 pixels. It searches local loose textures and DX9 FPKs, rejects conflicting same-name source bytes, reconstructs 2-, 4- and 8-pixel packed atlases, and validates trimmed index bounds. DDS, index and decoded portrait SHA-256 hashes remain in the private report. A source row without an artwork request is recorded separately and is not counted as a missing portrait.

There are 2,398 resolved artwork requests: 2,255 article portraits, five additional native sidebar references and 138 inline glyph requests across the three profiles. Lossless, profile-specific sprite sheets use the application's existing image geometry. The installer preserves individual images for auditing; builds publish only the 33 referenced sheets. Every crop is compared byte-for-byte with its decoded portrait before acceptance. This avoids exhausting the combined deployment file limit with individual images.

### Native sidebar capture

The generic V reference-field box is replaced by the shipped article handlers' actual visible narrow-column panels, ordered by each profile's native XML. `tools/data/civ5/panels.lua` records control text, visibility and linked buttons while the Lua 5.1 bridge executes `SelectArticle` with `Game` absent. This retains native static/menu formulas and filters without simulating live player state. It captures 2,143 / 2,597 / 3,039 visible panels (7,779 total), including resource yields, terrains/features and improvements; terrain movement/defense and resources; improvement yields and valid locations; unit combat/cost/abilities/requirements/upgrades; technology prerequisites and unlocks; building costs/yields/maintenance/specialists; policy requirements; civilization uniques and leader dates/titles. Empty native groups stay absent. Dates and titles move from prose into their native sidebar positions.

`tools/data/civ5/audit_panels.py` replays all 3,912 non-introduction articles and compares every exported sidebar and positional expression. Independent SQL checks cover all 105 resource articles. In each profile, Gems has +3 Gold; Jungle, Grassland, Plains, Desert, Tundra and Hill; and Mine. The website displays their native images, visible names and valid article links. Native inline glyphs come from captured `IconFontMapping` and shipped GGXML geometry, with explicit Base/shared/expansion font texture precedence and documented legacy aliases. Source fonts, DDS files and GGXML remain private; only raster artwork is published.

```sh
artifacts/civ5-venv/bin/python -m tools.data.civ5.audit_panels \
  --assets '/absolute/path/to/Civilization V.app/Contents/Assets'
```

## Reproduce and verify

The verified gameplay captures are `artifacts/snapshots/civ5-base-2026-11-06`, `artifacts/snapshots/civ5-gods-and-kings-2026-11-06` and `artifacts/snapshots/civ5-observed-2026-11-06` (Brave New World). The current normalized candidates are `artifacts/candidates/civ5-<profile>-native-panels-03`; their artwork reports are `artifacts/research/civ5-base-artwork-native-panels-03` and `artifacts/research/civ5-<gods-and-kings|brave-new-world>-artwork-native-panels-02`. These directories are private and ignored.

Run the pilot and artwork commands separately for each profile, always using the matching capture. The exporter reads captured merged localization first and only fills holes from XML paths named by that capture's component databases. Source paths, hashes and missing-file evidence remain in the candidate manifest. Pass all four archives to each pilot command: `--base-localization artifacts/localization/civ5-fr_FR-2026-11-13-01`, `--base-localization artifacts/localization/civ5-de_DE-2026-11-13-01`, `--base-localization artifacts/localization/civ5-it_IT-2026-11-13-01` and `--base-localization artifacts/localization/civ5-es_ES-2026-11-13-01`. Supplements require the same Steam build and identical English Base records, and cannot replace captured profile values. Re-export old bundles: builds reject inventories that lack composed chapters.

Archive each newly downloaded Steam Base pack after loading the Civilopedia and exiting V:

```sh
pnpm snapshot capture --game civ5 --output artifacts/snapshots/civ5-<language>-<unique-id>
python3 -m tools.data.civ5.localization \
  --snapshot artifacts/snapshots/civ5-<language>-<unique-id> \
  --assets '/absolute/path/to/Civilization V.app/Contents/Assets' \
  --locale fr_FR \
  --output artifacts/localization/civ5-fr_FR-<unique-id>
```

Use `de_DE`, `it_IT` or `es_ES` for subsequent languages. DLCs may remain enabled; loading an existing game and opening the Civilopedia is sufficient for the successful French capture. A new game or save is not required. The archive verifies and preserves the downloaded XML and captured Base rows independently of future Steam language switches.

```sh
python3 -m tools.data.civ5.import_data \
  --base /path/to/base-candidate \
  --gods-and-kings /path/to/gods-candidate \
  --brave-new-world /path/to/bnw-candidate \
  --artwork /path/to/base-artwork \
  --artwork /path/to/gods-artwork \
  --artwork /path/to/bnw-artwork \
  --replace

pnpm audit:civ5
# Optional installed-file evidence and full sprite crop verification (Pillow):
artifacts/civ5-venv/bin/python -m tools.data.civ5.audit \
  --assets '/absolute/path/to/Civilization V.app/Contents/Assets' \
  --decode-artwork

BUILD_GAME=5 SITE_URL=https://civ5.civilopedia.app SITE_NOINDEX=0 pnpm build
BUILD_GAME=5 pnpm verify:civ5
BUILD_GAME=5 pnpm preview
# In another terminal, against the same target and preview:
BUILD_GAME=5 pnpm test:browser
```

`artifacts/research/civ5-coverage.json` records per-key missing/fallback/unavailable lists, capture hashes, native field checks, numbered prose checks, missing portraits, absent native artwork requests and acceptance flags. `artifacts/solid/civ5/civ5-pages.json` audits every localized article's emitted text, chapter membership, portrait checksum, preview notice and noindex metadata. These reports stay private; this document is the checked-in coverage summary.

Outstanding release checks are a matched live-game review of native panels and grammar, and visual sampling of the expanded portrait inventory. No missing translation keys or English fallback remain in the current five-language audit. Requested portrait extraction coverage alone does not certify all possible UI artwork or font glyphs.
