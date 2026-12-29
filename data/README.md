# Normalized game datasets

Every game uses the same build-ready schema. There are no alternate input paths,
implicit profile substitutions, legacy bundle readers or VII environment gates.

```text
data/civ<5|6|7>/
  manifest.json
  profiles/<profile-or-age>/
    content.json
    locales/<BCP-47-locale>.json
    artwork.json
    provenance.json
    expressions.json          # VI native text expressions
    audit.json                # optional extraction audit
  images/<sha256>.webp
```

Schema version 2 requires prepared lossy WebP images and an `imageEncoding` record linking original PNG hashes, output paths and quality settings. The manifest declares the game, complete ordered profile set, supported locales,
article counts and every file's byte size and SHA-256. Each profile uses the same
file names; its native content fields are interpreted by that game's adapter.
Locale filenames use identifiers such as `en-US` and `zh-Hans-CN`. All artwork
maps use game-relative `images/` references and optional sprite-cell geometry.
Source evidence is recorded separately in `provenance.json`.

Website-authored translations live in `data/shared/locales/<BCP-47-locale>.json`.
Each locale provides interface messages, labels for website-authored article
sections, and name templates. Data preparation checks the message keys and
placeholders against `en-US.json`. Game adapters retain official translations
from the captured game files. Preparation writes the resolved interface messages
into each locale catalog, which is included in the offline edition.

Wikipedia footer links live in `data/shared/wikipedia.json`. Each Wikidata item
lists reviewed Civilopedia article identities by game. Start with the English
in-game history and verify that the Wikipedia article covers the same person,
place, object, event, institution, practice, or historical concept. Record the
Wikidata QID for that article.
Different personas of the same person can share a QID. Leave an entry unlinked
when the available article covers a broader topic, an inspiration, or a
different subject with the same name. Skip fictional game projects and
generic entries with no specific real-world subject.

To add a match, add its QID and game-scoped identities and run
`pnpm data:wikipedia` to populate or refresh the localized Wikipedia titles.
The command reads Wikidata in batches of up to 50 and updates the file once
all batches succeed. Review the resulting diff before committing. The site
build and saved editions use the checked-in titles. The refresh also fetches
Mainland Simplified and Hong Kong Traditional footer labels in batches from
Chinese Wikipedia. Links use the canonical sitelink and request the matching
Wikipedia rendering. Run `pnpm data:wikipedia --chinese-titles` to refresh the
Chinese labels using the existing sitelinks.

Run `pnpm data:wikipedia:coverage` to count mapped and unmapped leaders and
wonders by game. Each identity counts once per game across its editions or
Ages. The report excludes chapter introductions and Civilization VI city
projects. Its totals include generic wonders with no direct Wikipedia match.
Use `pnpm data:wikipedia:coverage --all` for totals across the full inventory.

All three profiles/Ages are required for a selected game. V requires ten languages.
VI and VII require twelve each. `BUILD_GAME=5|6|7` reads only that
game. The default combined build requires all three complete datasets. Missing
inputs, incomplete profile sets, unregistered artwork, invalid geometry and
checksum failures stop the build. Known Finder metadata is ignored uniformly.

Complete normalized datasets, including optimized images, are tracked in Git so remote builds receive matching inputs directly from the checkout. Raw extraction captures and original PNGs remain private under ignored `artifacts/`. Rebuild datasets explicitly through
one import command and the matching native extraction adapter:

```sh
pnpm data:import 5 --base /path/to/base --gods-and-kings /path/to/gods \
  --brave-new-world /path/to/bnw --windows-xml /private/windows-xml.zip \
  --artwork /path/to/base-art --artwork /path/to/gods-art --artwork /path/to/bnw-art \
  --chapters /path/to/chapter-manifest.json --chapter-image /path/to/chapters.png
pnpm data:import 6 --standard /path/to/standard --rise-and-fall /path/to/rise \
  --gathering-storm /path/to/storm
pnpm data:import 7 --candidate /path/to/three-age-capture --artwork /path/to/portraits \
  --chapter-manifest /path/to/chapter-manifest.json --chapter-image /path/to/chapters.png \
  --inline-manifest /path/to/inline-manifest.json --inline-image /path/to/inline.png
```

VI candidates are self-contained: `ui-art.json` references only their own `data/artwork/` images. There is no shared/public-image lookup. For VI, first run the native artwork audit and `tools/data/civ6/artwork.py` on each capture candidate; this produces the per-candidate `ui-art.json` and decoded artwork without an old preview project.

Repeat `--artwork` for V's separate native profile exports. Every importer accepts
`--output` and `--replace`. Replacement stages and validates the complete dataset
before swapping it into place; a failed import leaves the old dataset intact.
Checksums are regenerated for this normalized schema. Native source checksums are
provenance, not a reason to preserve native filesystem layouts.

Native capture formats remain specific to each extraction adapter. They are not
accepted directly by the build. Checked-in VI extraction examples and regression
inputs live in `tests/fixtures/civ6/`; they are never a build fallback. Native image exporters require an explicit `--output` directory and write their images and checksum manifest together there. Checked-in V/VII extraction manifests under `tools/data/civ<game>/manifests/` retain source metadata for regression checks; image payloads are read from the normalized datasets. Builds resolve game artwork exclusively inside the selected normalized dataset.

`generated/` and `dist/` retain their target-specific output layout. Deploy only
the matching client artifact. See [artwork management](../docs/game-assets.md).

## Image optimization and remote builds

Native extraction preserves decoded original PNGs in private export directories under `artifacts/`. Final image optimization happens once in the shared `Bundle.image` importer for V, VI and VII. Every normalized image is lossy WebP with default quality **85**; alpha is preserved at quality 100 and dimensions are unchanged. Imports accept original PNGs, not already-lossy WebP inputs. Ordinary site builds validate and copy these prepared images without running an encoder.

The shared policy is `tools/data/shared/artwork-encoding.json`. Leave `quality` at 85. Add a `qualityOverrides` entry keyed by an original PNG's full SHA-256 only when that particular image needs a higher setting, for example 95. The source hashes and applied qualities are recorded in `manifest.json` under `imageEncoding.sources`. Regenerate from the retained PNG originals after changing quality, then re-import and validate the complete dataset.

Cloudflare Builds must receive the complete optimized `data/civ<game>/` inputs before tests/build. Keeping normalized datasets together ensures image references and checksums match. Raw captures, source PNGs, databases, logs and screenshots under `artifacts/` are not remote build inputs.

Git is the dataset delivery method: complete `data/civ5/`, `data/civ6/` and `data/civ7/` inputs are checked in together. Cloudflare Builds can consume them directly after checkout; no private archive download or encoder is needed. The current complete Node test suite needs all three datasets, including during per-game CI validation.
