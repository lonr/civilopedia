# Game artwork management

V, VI and VII share one normalized input and validation contract. The application
uses custom interface styling, native portraits, sidebar artwork and inline
glyphs. V and VII use native chapter icons. VI uses an AI-generated chapter
sprite shared across its three rulesets, and V and VI use AI-generated 64px
inline icon sheets (`design/civ5-icons-sheet.png` and `design/civ6-icons-sheet.png`)
mapped in `tools/data/civ5/manifests/inline-icons.json` and
`tools/data/civ6/manifests/inline-icons.json`. See the [dataset schema](../data/README.md).

## Sources and normalized inputs

Native extraction adapters record image and source checksums. V portrait and
glyph exports store PNGs in profile subdirectories alongside their export reports.
V chapter and VII artwork exports use export-relative `images/` references. VI
stores decoded native PNGs under the candidate's `data/artwork/`. `public/`
contains shared site assets only.

The V and VII manifests under `tools/data/civ<game>/manifests/` retain extraction
provenance and icon mappings for regression checks. Builds read game artwork
from the normalized datasets.

Every game importer uses `cwebp` to encode referenced PNGs as lossy WebP at
quality 85 by default, then writes the optimized images into the dataset's `images/`
directory with full content hashes as filenames. Profiles receive the same
`artwork.json` structure: `chapters`, `icons` (small/large variants) and
`portraits`. Sprite records contain a dataset-relative `src` and, for atlases,
`cell`, `x`, `y`, `width` and `height`. Per-profile mappings preserve native
ruleset/Age differences without shared UI fallback icons.

The root manifest covers all normalized files, including localization, image
maps and decoded images. Builds validate complete game/profile/locale inventories,
file hashes, image references and sprite geometry through the same validator.
A missing or invalid selected dataset stops the build.

## Published output

Preparation registers only referenced images under
`/media/<game>/<sha256>.webp`. The generated public directory contains selected
runtime JSON and media, plus shared application icons. Each offline pack lists
its profile and locale catalog, chapter JSON and referenced artwork. Saving a VII
edition installs the selected language for all three Ages together. Published
pages and JSON contain resolved text. Source translation dictionaries, provenance
and raw captures stay private.

Vite uses the generated public directory. `public/` is not copied wholesale.
The shared UI has no direct imports of game atlases.

## Updating artwork

Regenerate the source PNGs, then re-import the complete game dataset. To raise the
quality of a specific image, add its original PNG SHA-256 to `qualityOverrides`
in `tools/data/shared/artwork-encoding.json`. The encoder preserves alpha at
quality 100. The dataset manifest records the applied policy and original/output hashes.
Do not patch a normalized file and retain its old manifest checksum. Importers
stage the complete result before replacing a dataset and preserve original
capture checksums in profile provenance.

Keep whole atlases when referenced cells need them. Native extraction exporters write only to their selected output directory.
Historical source evidence is retained in `docs/audits/` and private `artifacts/`;
regression fixtures remain separate from build inputs.

Verify changes with Node and Python tests, typechecking, combined and per-game
builds, split/combined parity, and browser tests against the matching previews.
