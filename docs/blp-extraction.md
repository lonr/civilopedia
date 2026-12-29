# Extracting Civilization VI UI artwork

Use the read-only extractor for **Firaxis CIVBLP version 2 UI packages** when [preparing VI artwork](snapshot-workflow.md#prepare-vi-artwork-and-localization).

The extractor uses Python 3.9 or newer and the standard library. It produces transparent RGBA PNGs from two supported layouts.

- RGBA tile dictionaries with 1-, 2-, or 4-byte tile indices, including partial edge tiles and aligned index streams.
- Named subregions of embedded RGBA8 texture pages with mipmaps. The exported PNG uses the full-resolution mip.

Shared-buffer aliases are resolved through the texture page index. The tool does not claim to be a general decoder for 3D models, animations, arbitrary material textures, or every future BLP variant. Unsupported records are reported explicitly.

## Commands

The batch command preserves Base and DLC directory names under the output root.

```sh
python3 -m tools.data.shared.batch_extract \
  --assets '/absolute/path/to/Civ6.app/Contents/Assets' \
  --out artifacts/blp
```

To inspect a single package, pass its filename directly.

```sh
python3 -m tools.data.shared.extract_blp \
  '/absolute/path/to/Assets/Base/Platforms/Windows/BLPs/UI/Icons.blp' \
  --out artifacts/blp-base-icons
```

Use `--only UnitPortraits256_1 --only FontIcons` with the Base `Icons.blp` above to select two named textures. A selected export writes `extraction-selected.json`, preserving any previous complete report.

Verify the source packages and exported images, then run the decoder tests.

```sh
python3 -m tools.data.shared.verify_extraction artifacts/blp
python3 -m unittest discover -s tests/assets -p 'test_extract_blp.py' -v
```

## Outputs and validation

For the batch command above, each package gets a directory under `artifacts/blp/` with named PNGs and `extraction.json`. `summary.json` lists package results and errors. The verifier writes `verification.json` after checking package and PNG hashes, PNG dimensions, chunk CRCs and scanlines. Review the error and unsupported counts in these reports for extraction coverage. The per-package report records the source package SHA-256, texture names, record and buffer offsets, dimensions, encoding details and PNG SHA-256 hashes.

The decoder checks the CIVBLP signature/version, declared file size, metadata/payload boundaries, FNV-1a name hashes, buffer sizes, index-stream alignment, tile dictionary bounds, mip-chain lengths, and page-region bounds. It refuses to overwrite a different image at the same output path. Batch reruns reuse complete outputs only after confirming the source hash and each output file/hash.

Keep the extracted tree private. The [game import](../data/README.md#import-a-game) encodes the selected artwork for the site.
