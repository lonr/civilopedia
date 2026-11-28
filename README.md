# Civilopedia

A multilingual reference for Civilization V, VI and VII, built with **Solid 2 + Start Mode**. One application provides persistent client navigation, localized chapter data, prerendered article HTML and independent offline editions.

## Development

Use the pinned Node version in `.node-version` and pnpm 12.15.0:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm dev:status
pnpm dev:logs
pnpm dev:stop
```

`pnpm dev` prepares normalized inputs and starts Vite in the background at <http://127.0.0.1:4420>. `pnpm preview` serves the built static artifact in the foreground at <http://127.0.0.1:4421> (override with `PORT`). Keep preview on a separate origin so production service workers cannot control development pages. Dev prepares isolated inputs under `generated/dev/`, so builds can run alongside it. Offline installation is enabled only in built previews and production.

```sh
pnpm test
pnpm build
pnpm typecheck
pnpm preview
# In another terminal:
pnpm test:browser
```

Browser tests use installed Chrome; set `CHROME_PATH` for its executable or `PROTOTYPE_ORIGIN` for a different preview origin. They install actual offline editions, restart Chrome with networking disabled, open deep links and remove an edition independently. Reports and screenshots are generated under `artifacts/solid/`.

## Architecture

There is one application and one lockfile. A monorepo is unnecessary. `src/app` contains shared routes, article models and rendering; `src/offline` implements edition installation and the service worker. `tools/data/load.ts` validates and coordinates the three game-specific runtime adapters. Native capture/import tools live under `tools/data/civ5/`, `civ6/` and `civ7/`; build, development, deployment and verification entry points have separate directories. See the [tooling guide](tools/README.md). Pure localization and extraction helpers live in `src/lib`.

All captured article variants remain separate: V Base/Gods & Kings/Brave New World, VI Standard/Rise and Fall/Gathering Storm, and VII Antiquity/Exploration/Modern. New URLs use `/civilization/<5|6|7>/<profile>/<locale>/<chapter>/<article>/`. There are no old URL redirects or old offline cache migration readers.

The Mac language scope is **five languages for V** (English, French, Italian, German and Spanish), and **twelve languages each for VI and VII**. V is not expected to match VI/VII's locale count. Its localization audit must check missing text and fallback within those five supported languages; obtaining seven additional languages is outside this project's Mac scope.

SSG provides useful initial HTML. Solid hydrates it and retains the application shell for navigation, fetching versioned catalogs and chapter JSON rather than reloading whole pages. Article HTML embeds only compact chapter navigation; the complete catalog loads separately for browsing/search. Game strings are rendered as text and structured icon elements, never as HTML.

Offline editions contain a catalog, chapter data and referenced artwork. A cached neutral application shell opens any installed article URL, including after browser restart. Pack installation validates hashes and sizes, commits only a complete pack, and supports cancellation, retry and independent removal. Offline navigation checks the installed registry, so deleted packs cannot reappear merely because an HTTP response remains cached. Offline downloads omit generated article HTML.

## Build inputs and provenance

All three games use the same normalized dataset contract under `data/civ<game>/`: a root manifest, profile/Age content and locales, artwork maps, provenance, and content-addressed images. Prepared datasets and optimized images are tracked in Git for remote builds; raw native captures remain private. Builds do not require Steam or installed games, but every selected game must have its complete dataset. The combined build requires all three games. There is no checked-in VI fallback or special VII environment gate.

Use `pnpm data:import 5|6|7` with the corresponding native capture/artwork options. All importers use the same schema and accept `--output` and `--replace`; failed imports retain the existing dataset. See the [dataset schema and import commands](data/README.md). Checked-in extraction examples and regression fixtures are test inputs, not build inputs.

V now includes composed native prose, numbered leader/civilization histories, nested localization references and native static sidebar panels across its three profiles. Artwork includes all 2,255 article portraits, linked sidebar images and native inline glyphs. All five supported languages resolve every audited key without English fallback, using four archived Steam Base-language packs alongside the original profile captures. V remains a data preview and noindex while native-panel, grammar and visual acceptance remain incomplete. See the [V integration audit](docs/civ5-integration.md) for measured coverage, reproducible commands and remaining checks.

`public/` holds shared application icons and site assets. Game artwork is stored exclusively in normalized datasets; native exporters write private export directories. Vite uses `generated/public/` as its public directory. Only the selected client directory (`dist/client/` or `dist/civ<game>/client/`) is deployed; `dist/server/` is used to prerender and is not uploaded. No raw translations, game UI source, fonts or databases are published.

See [game artwork management](docs/game-assets.md) for checksum inventories and profile-specific artwork.

## Production candidate

```sh
SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm build
pnpm typecheck
pnpm preview
pnpm test:browser
pnpm exec wrangler deploy --config wrangler.jsonc --dry-run
```

The default build is noindex. An indexable build requires an explicit `SITE_URL`. The build generates canonical/language alternate links and bounded sitemap files, verifies every route and cross-profile destination, validates offline pack checksums, and measures output files and bytes. It warns above 90,000 files and enforces `ASSET_FILE_LIMIT` (default 100,000, the Paid Worker budget; set 20,000 for Free).

`pnpm deploy:assets` reruns the complete verifier and uploads the existing selected client artifact. Confirm the target account and hostname before a public release. No deployment is performed by normal build or browser checks. For details see [Cloudflare builds](docs/cloudflare-builds.md).

See the [documentation index](docs/README.md) and [test guide](tests/README.md) for maintained workflows and suite responsibilities.

## Data audits

```sh
python3 -m unittest discover -s tests/assets -v
pnpm test:snapshots
```

Keep the native capture, localization, fact ordering and artwork audit tests when changing adapters. Browser tests cover the Solid application; unit tests cover offline-pack transactions.

## Deployment headroom

Use per-game Workers on independent origins for production headroom. `BUILD_GAME=5`, `6` or `7` selects an entire game, including every installed profile/Age and locale. Omit it (or use `all`) for the combined application. Selection happens before extraction adapters load data; a missing selected game fails instead of producing an empty site.

```sh
BUILD_GAME=6 SITE_URL=https://civ6.civilopedia.app SITE_NOINDEX=0 pnpm build
BUILD_GAME=6 pnpm preview
# In another terminal, with the same target:
BUILD_GAME=6 pnpm test:browser
BUILD_GAME=6 pnpm deploy:assets --dry-run
# Separate public release action after account/hostname review:
BUILD_GAME=6 pnpm deploy:assets
```

The hostname above is an example, not a configured public release. Scope `SITE_URL` to the actual target origin. Target inputs, output and evidence live in `generated/civ6/`, `dist/civ6/{client,server}/` and `artifacts/solid/civ6/`; other games use their own directories. The default combined paths are unchanged. Builds can coexist without clearing another target. Keep build-only generated inventories with the release candidate for verification; upload only its client directory. Apply the same `BUILD_GAME` to preparation, build, CI, preview, browser checks, verification and deployment. Deployment selects the matching Wrangler environment/Worker automatically and does not rebuild.

Measured after V integration on 2026-11-13: the combined build has 99,693 files and only 307 files free. V has 20,328 files (79,672 free), VI 53,182 (46,818 free), and VII 26,213 (73,787 free) under the Paid 100,000-file limit. All exceed the Free 20,000-file limit. Run `pnpm verify:targets` after building all four candidates to compare their route union, profile inventories and offline content checksums. Full measurements and topology tradeoffs are in [Cloudflare builds](docs/cloudflare-builds.md).

Each origin serves its own root shell, service worker, catalogs, artwork, sitemap and offline library. URLs keep their existing `/civilization/<game>/…` shape; offline editions remain JSON and artwork, without article HTML. Game targets list only their own game. Offline installs do not transfer between origins. Sharing a hostname across Workers would require an additional routing and service-worker design and is not this deployment topology. There is still one Solid application, root package and lockfile; no repository restructuring is needed.

## Copyright and license

This is an unofficial fan project. Game text and artwork belong to their respective owners.

The source code in this repository is licensed under [CC BY-NC-SA 4.0 International](https://creativecommons.org/licenses/by-nc-sa/4.0/). The website logo and article-landscape assets are excluded from this license. See [LICENSE](LICENSE) for the full text.
