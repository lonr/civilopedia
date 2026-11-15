# Game artwork management

V, VI and VII share one normalized input and validation contract. The application
uses custom interface styling with native chapter icons, portraits, sidebar
artwork and inline glyphs. See the [dataset schema](../data/README.md).

## Sources and normalized inputs

Native extraction adapters record image and source checksums. Their exporters preserve original PNGs in explicit private directories with image payloads and manifests together. VI uses candidate-relative `artwork/` references; V/VII sprite exports use export-relative `images/` references. `public/` contains shared site assets only.

The duplicate checked-in game images and unused VI fixture-image maintenance tools have been removed. Checked-in V/VII manifests retain extraction provenance and icon mappings for regression checks; their image integrity is checked against the canonical normalized dataset. These manifests are not alternate runtime lookup locations.

Every game importer encodes referenced original PNGs as lossy WebP at quality 85, then writes the optimized images into the dataset's `images/`
directory with full content hashes as filenames. Profiles receive the same
`artwork.json` structure: `chapters`, `icons` (small/large variants) and
`portraits`. Sprite records contain a dataset-relative `src` and, for atlases,
`cell`, `x`, `y`, `width` and `height`. Per-profile mappings preserve native
ruleset/Age differences without shared UI fallback icons.

The root manifest covers all normalized files, including localization, image
maps and decoded images. Builds validate complete game/profile/locale inventories,
file hashes, image references and sprite geometry through the same validator.
They do not read a VI snapshot when a dataset is missing, accept native V bundle
paths, or require a special VII environment variable.

## Published output

Preparation registers only referenced images under
`/media/<game>/<sha256>.webp`. The generated public directory contains selected
runtime JSON and media, plus shared application icons. Offline editions contain
their catalog, chapter JSON and referenced artwork. Native translations,
provenance and raw capture files are not copied into published output.

Vite uses the generated public directory. `public/` is not copied wholesale.
The shared UI has no direct imports of game atlases.

## Updating artwork

Regenerate native extraction PNGs, then re-import the complete game dataset. The default is lossy quality 85 for every game and image category, with exact alpha. Per-original-PNG quality overrides can raise individual images later; the importer records the applied policy and original/output hashes in the dataset manifest.
Do not patch a normalized file and retain its old manifest checksum. Importers
stage the complete result before replacing a dataset and preserve original
capture checksums in profile provenance.

Keep whole atlases when referenced cells need them. Native extraction exporters write only to their selected output directory.
Historical source evidence is retained in `docs/audits/` and private `artifacts/`;
regression fixtures remain separate from build inputs.

Verify changes with Node and Python tests, typechecking, combined and per-game
builds, split/combined parity, and browser tests against the matching previews.
