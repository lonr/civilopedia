# Game artwork

Builds read game images exclusively from [normalized datasets](../data/README.md#dataset-contract). `public/` contains shared site assets. Keep original game textures and decoded PNGs in private extraction directories.

## Sources by game

| Game | Portraits and chapters | Inline icons |
| --- | --- | --- |
| [V](civ5-integration.md) | Per-profile portrait exports and one native chapter sprite | Native glyphs, resource portraits and selected overrides from [the V sheet](../tools/data/civ5/manifests/inline-icons.json) |
| [VI](snapshot-workflow.md#prepare-vi-artwork-and-localization) | Native images in each candidate's `data/artwork/` and a shared [chapter sheet](../tools/data/civ6/manifests/chapter-icons.json) | Candidate icons, resource portraits and selected overrides from [the VI sheet](../tools/data/civ6/manifests/inline-icons.json) |
| [VII](snapshot-workflow.md#civilization-vii) | Native portraits for the three Ages and a native chapter sprite | Native glyphs exported as a separate sprite |

The V and VI inline sheets and VI chapter sheet are AI-generated artwork in `design/`. Their importers check the source PNG hashes and dimensions against the linked mappings. V and VII chapter exports and VII inline exports pair a manifest with an image under `images/` in the selected output directory. Pass the matching files to the [importer](../data/README.md#import-a-game).

The [VI BLP decoder](blp-extraction.md) and [native texture inventory](reference/native-civilopedia-assets.md) cover additional game interface artwork. Only images registered by the adapters enter the site.

## Encoding and updates

1. Regenerate the affected PNGs from the original sources. For a changed design sheet, update its mapping, dimensions and checksum.
2. Check the [encoding policy](../tools/data/shared/artwork-encoding.json). The default lossy WebP quality is 85, with alpha quality 100. To increase quality for one image, add its original PNG SHA-256 and desired quality to `qualityOverrides`.
3. Reimport the complete game. [Bundle.image](../tools/data/bundle.py) encodes original PNGs using `cwebp`, deduplicates images and records the applied quality and output path under `imageEncoding.sources` in the game manifest.
4. Run [source, build and browser checks](../tests/README.md). Inspect the affected articles in each relevant ruleset or Age, including offline.

## From dataset to browser

Each profile's `artwork.json` maps `chapters`, `icons` (small and large variants) and `portraits`. A sprite uses a dataset-relative `src` with `cell`, `x`, `y`, `width` and `height` for atlas cells. The shared validator checks references and bounds.

Preparation copies registered WebP files to `/media/<game>/<sha256>.webp` without re-encoding. Offline packs list the artwork used by their catalogs and chapters. The client receives resolved text, sprite coordinates and optimized images. Source dictionaries, provenance, raw archives, fonts and databases stay out of the upload.
