# Civilization V integration audit

All three Civ V profiles are marked `verified`. The ten locales cover 39,570 localized articles across 30 offline editions. Each locale resolves 4,046 keys for Base, 5,052 for Gods & Kings and 6,006 for Brave New World, including chapter introductions and nested references. No required key uses English fallback.

## Windows XML import

Keep the private download outside Git. Extract only the inner `windows-xml.zip` for the importer. Its manifest identifies the source files, SHA-256 checksums and Steam depot manifests. The Windows build ID is unknown. The five additional languages have XML provenance and no Windows cache verification. The existing macOS gameplay captures still determine profile structure and the original five dictionaries.

`tools/data/civ5/windows_xml.py` verifies archive membership and checksums. It reads each XML language table and selects the highest enabled source for each required key. Base is followed by shared DLC, Gods & Kings and Brave New World in that order. The four alternate map-pack files are excluded. A missing, empty or conflicting winning value fails the import. This precedence has been checked for the current Civilopedia inventories.

For each profile the importer compares English, French, German, Italian and Spanish against the captured dictionaries. It trims outer XML text whitespace and compares gender and plurality exactly. All 75,520 control rows match. Japanese, Korean, Polish, Russian and Traditional Chinese add 75,520 rows. Counts include repeated keys across profiles. Import recomputes nested references across all ten dictionaries and records the source manifest digest, depot IDs and active layers in `provenance.json`.

The display formatter selects one-based grammatical forms in Polish and Russian and repairs malformed icon and line-break tags. The Japanese Astronomy ability duplicates a city-founding tutorial prompt in the XML. Only that exact value for `TXT_KEY_ABLTY_OCEAN_EMBARK_STRING` receives a Japanese display correction. Normalized dictionaries preserve the original value. No raw XML or translation dictionary is copied to the static site.

## Historical macOS coverage

These measurements describe the 2026-11-13 native-sidebar candidate. Later dataset changes include additional text for chapter introductions.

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

The audited candidate resolved 2,398 artwork requests across the three profiles, including 2,255 article portraits, five additional native sidebar references and 138 inline glyphs. Private exports retain the individual PNGs and 33 lossless portrait and glyph sheets. The crop audit compares those sheets with the decoded PNGs pixel for pixel. The normalized importer encodes the referenced sheets and the separate native chapter sprite as lossy WebP. [Artwork workflow](game-assets.md)

### Native sidebar capture

The generic V reference-field box is replaced by the shipped article handlers' actual visible narrow-column panels, ordered by each profile's native XML. `tools/data/civ5/panels.lua` records control text, visibility and linked buttons while the Lua 5.1 bridge executes `SelectArticle` with `Game` absent. This retains native static/menu formulas and filters without simulating live player state. It captures 2,143 / 2,597 / 3,039 visible panels (7,779 total), including resource yields, terrains/features and improvements; terrain movement/defense and resources; improvement yields and valid locations; unit combat/cost/abilities/requirements/upgrades; technology prerequisites and unlocks; building costs/yields/maintenance/specialists; policy requirements; civilization uniques and leader dates/titles. Empty native groups stay absent. Dates and titles move from prose into their native sidebar positions.

`tools/data/civ5/audit_panels.py` replays all 3,912 non-introduction articles and compares every exported sidebar and positional expression. Independent SQL checks cover all 105 resource articles. In each profile, Gems has +3 Gold; Jungle, Grassland, Plains, Desert, Tundra and Hill; and Mine. The website displays their native images, visible names and valid article links. Native inline glyphs come from captured `IconFontMapping` and shipped GGXML geometry, with explicit Base/shared/expansion font texture precedence and documented legacy aliases. Source fonts, DDS files and GGXML remain private; only raster artwork is published.

## Reproduce and verify

The verified gameplay captures are `artifacts/snapshots/civ5-base-2026-11-06`, `artifacts/snapshots/civ5-gods-and-kings-2026-11-06` and `artifacts/snapshots/civ5-observed-2026-11-06` (Brave New World). The audited private capture exports are `artifacts/candidates/civ5-<profile>-native-panels-03`. Their artwork exports are `artifacts/research/civ5-base-artwork-native-panels-03` and `artifacts/research/civ5-<gods-and-kings|brave-new-world>-artwork-native-panels-02`.

For a fresh export, use a Python environment with `lupa.lua51` and Pillow. Run the capture and artwork commands once per profile with the matching snapshot and new output directories. The exporter reads captured merged localization first and fills gaps from XML named by the component databases and from the archived Base packs. Supplements require the same Steam build and identical English Base records. Captured profile values take precedence.

```sh
assets='/absolute/path/to/Civilization V.app/Contents/Assets'
profile=base
snapshot=artifacts/snapshots/civ5-base-2026-11-06
candidate="artifacts/candidates/civ5-$profile-refresh"
artwork="artifacts/research/civ5-$profile-artwork-refresh"

python3 -m tools.data.civ5.capture \
  --profile "$profile" --snapshot "$snapshot" --assets "$assets" --output "$candidate" \
  --base-localization artifacts/localization/civ5-fr_FR-2026-11-13-01 \
  --base-localization artifacts/localization/civ5-de_DE-2026-11-13-01 \
  --base-localization artifacts/localization/civ5-it_IT-2026-11-13-01 \
  --base-localization artifacts/localization/civ5-es_ES-2026-11-13-01
python3 -m tools.data.civ5.artwork \
  --snapshot "$snapshot" --candidate "$candidate" --assets "$assets" --output "$artwork"
```

Archive each newly downloaded Steam Base pack after loading the Civilopedia and exiting V:

```sh
pnpm snapshot capture --game civ5 --output artifacts/snapshots/civ5-french-my-session
python3 -m tools.data.civ5.localization \
  --snapshot artifacts/snapshots/civ5-french-my-session \
  --assets '/absolute/path/to/Civilization V.app/Contents/Assets' \
  --locale fr_FR \
  --output artifacts/localization/civ5-fr_FR-my-session
```

Use `de_DE`, `it_IT` or `es_ES` for subsequent languages. DLCs may remain enabled; loading an existing game and opening the Civilopedia is sufficient for the successful French capture. A new game or save is not required. The archive verifies and preserves the downloaded XML and captured Base rows independently of future Steam language switches.

Export the shared native chapter sprite once, then import all three candidates and their matching artwork. The import uses Pillow to compare each sprite crop with its recorded PNG portrait. Run it in the same Python environment and keep `cwebp` on `PATH`.

```sh
python3 -m tools.data.civ5.chapters --assets "$assets" \
  --output artifacts/research/civ5-chapters-refresh
pnpm data:import 5 \
  --windows-xml /private/windows-xml.zip \
  --base /path/to/base-candidate \
  --gods-and-kings /path/to/gods-candidate \
  --brave-new-world /path/to/bnw-candidate \
  --artwork /path/to/base-artwork \
  --artwork /path/to/gods-artwork \
  --artwork /path/to/bnw-artwork \
  --chapters artifacts/research/civ5-chapters-refresh/chapter-icons.json \
  --chapter-image artifacts/research/civ5-chapters-refresh/images/*.png \
  --replace
```

The source audits take a private `--captures` directory with verified candidates named `base/`, `gods-and-kings/` and `brave-new-world/`. The coverage audit also expects a merged `artwork-report.json` keyed by artwork request, a merged `artwork-coverage.json` keyed by profile, and the reported PNG paths under `portraits/`. Each per-profile artwork export provides the report entries and PNGs for this audit directory. Both audits look up the dated gameplay snapshots named above. The panel audit also uses the archived Base packs under `artifacts/localization/`.

```sh
python3 -m tools.data.civ5.audit_panels \
  --captures /path/to/v-audit-inputs --assets "$assets"
python3 -m tools.data.civ5.audit \
  --captures /path/to/v-audit-inputs --decode-artwork
```

```sh
BUILD_GAME=5 SITE_URL=https://civ5.civilopedia.app SITE_NOINDEX=0 pnpm build
BUILD_GAME=5 pnpm verify:civ5
BUILD_GAME=5 pnpm preview
# In another terminal, against the same target and preview:
BUILD_GAME=5 pnpm test:browser
```

`artifacts/research/civ5-coverage.json` records per-key missing, fallback and unavailable lists, capture hashes, native field checks, numbered prose checks, missing portraits, absent native artwork requests and acceptance flags.

On 2026-11-29, the scoped V build and its static verifier passed. The dedicated `BUILD_GAME=5 pnpm verify:civ5` page audit passed for all 19,785 articles across three profiles and five languages, including chapter introductions. It checked pilot profile status and rendered noindex metadata. The scoped Chrome suite stopped at the breadcrumb entry-list scrolling assertion, before the offline restart checks.

On 2026-12-02, a manual comparison of the web Civilopedia with the live Brave New World Civilopedia in English and German found no remaining issues in the pages reviewed.

Further matched live-game review of panels, grammar and portraits is deferred. User feedback will guide follow-up fixes for the remaining combinations. The five-language text audit found zero missing keys and zero English fallbacks.
