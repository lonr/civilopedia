# Extracting Civilization VI UI artwork

The repository includes a custom, read-only extractor for the **Firaxis CIVBLP version 2 UI packages** found in the local macOS game installation. These are a different format from Warcraft/World of Warcraft BLP files.

## Required software

**Python 3.9 or newer, standard library only.** No pip packages, Pillow, ImageMagick, Windows VM, ModBuddy, or Civilization VI SDK installation is needed for the supported formats. The extractor runs on macOS and writes ordinary RGBA PNG images with transparency.

It supports the two layouts verified in these game files:

- RGBA tile dictionaries with 1-, 2-, or 4-byte tile indices, including partial edge tiles and aligned index streams.
- Named subregions of embedded RGBA8 texture pages with mipmaps. The exported PNG uses the full-resolution mip.

Shared-buffer aliases are resolved through the texture page index. The tool does not claim to be a general decoder for 3D models, animations, arbitrary material textures, or every future BLP variant. Unsupported records are reported explicitly.

## Commands

Export every UI BLP under an Assets folder, preserving the Base/DLC directory namespaces:

```sh
python3 -m tools.data.shared.batch_extract \
  --assets '/absolute/path/to/Civ6.app/Contents/Assets' \
  --out artifacts/blp
```

Extract a single package:

```sh
python3 -m tools.data.shared.extract_blp \
  '/absolute/path/to/Assets/Base/Platforms/Windows/BLPs/UI/Icons.blp' \
  --out artifacts/blp/base-icons
```

Use `--only Units256 --only FontIcons` to select named textures. A selected export writes `extraction-selected.json`, preserving any previous complete report.

The recorded local extraction produced **5,458 PNGs from all 179 UI packages**, with no unsupported named texture records and no package errors. Empty UI packages produce no images. Non-UI packages containing 3D models or material data are outside this batch.

Verify source packages and every exported PNG:

```sh
python3 -m tools.data.shared.verify_extraction artifacts/blp
```

Run the decoder tests:

```sh
python3 -m unittest discover -s tests/assets -v
```

## Outputs and validation

The completed local batch is in `artifacts/blp/`. Each package has a directory of named PNGs plus `extraction.json`; `summary.json` lists package results. The source package SHA-256, texture name, record offsets, embedded buffer offsets, dimensions, encoding details, and PNG SHA-256 are recorded for reproducibility.

The decoder checks the CIVBLP signature/version, declared file size, metadata/payload boundaries, FNV-1a name hashes, buffer sizes, index-stream alignment, tile dictionary bounds, mip-chain lengths, and page-region bounds. It refuses to overwrite a different image at the same output path. Batch reruns reuse complete outputs only after confirming the source hash and each output file/hash.

Tests cover synthetic packages, known name hashes, tile placement, partial edges, 16-bit indices, corrupt indices/alignment, RGBA page regions, and unsupported formats. Several real atlases were visually inspected, including units, resources, chapter icons, and inline font icons. Extraction does not automatically prove complete visual parity for every animation or specialized game widget.

The extracted tree is ignored by Git and is not automatically copied into the Worker’s Static Assets. Import selected artwork through the [normalized dataset pipeline](game-assets.md); builds publish only the registered normalized images. Original game files are never modified. No third-party website images are used in these extracted outputs.
