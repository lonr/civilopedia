# Civilopedia

A multilingual reference for Civilization V, VI and VII, built with **Solid 2 + Start Mode**. One application provides persistent client navigation, localized chapter data, prerendered article HTML and independent offline editions.

## Development

Use the Node version in `.node-version` and the pnpm version in `package.json`.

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

V includes composed native prose, numbered leader/civilization histories, nested localization references and native static sidebar panels across its three profiles. Artwork includes all 2,255 article portraits, linked sidebar images and native inline glyphs. All five supported languages resolve every audited key without English fallback, using four archived Steam Base-language packs alongside the original profile captures. All three profiles are marked verified. See the [V integration audit](docs/civ5-integration.md) for measured coverage, reproducible commands and the scope of the manual review.

`public/` holds shared application icons and site assets. Game artwork is stored exclusively in normalized datasets; native exporters write private export directories. Vite uses `generated/public/` as its public directory. Worker packaging reads the combined client directory (`dist/client/`); `dist/server/` is used to prerender and is not uploaded. No raw translations, game UI source, fonts or databases are published.

See [game artwork management](docs/game-assets.md) for checksum inventories and profile-specific artwork.

## Production candidate

```sh
SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm build
pnpm typecheck
pnpm preview
pnpm test:browser
pnpm workers package "$BUILD_SOURCE_COMMIT"
pnpm workers dry-run "$BUILD_SOURCE_COMMIT"
```

The default build is noindex. An indexable build requires an explicit `SITE_URL`. The build generates canonical/language alternate links and bounded sitemap files, verifies every route and cross-profile destination, validates offline pack checksums, and measures output files and bytes. Workers Builds uses `pnpm build:workers` to build and verify one combined release, then `pnpm deploy:all` to deploy the four Worker partitions. Dashboard settings and local verification commands are in the [Cloudflare guide](docs/cloudflare-builds.md).

See the [documentation index](docs/README.md) and [test guide](tests/README.md) for maintained workflows and suite responsibilities.

## Data audits

```sh
python3 -m unittest discover -s tests/assets -v
pnpm test:snapshots
```

Keep the native capture, localization, fact ordering and artwork audit tests when changing adapters. Browser tests cover the Solid application; unit tests cover offline-pack transactions.

## Deployment headroom

Production packaging splits a combined release across four assets-only Workers at `https://civilopedia.app`. Core owns the root shell, service worker and offline library. Each game Worker owns the pages below its existing game prefix. `BUILD_GAME=5|6|7` selects a focused development build. Use the same target for preview, browser checks and logical verification.

## Copyright and license

This is an unofficial fan project. Game text and artwork belong to their respective owners.

The source code in this repository is licensed under [CC BY-NC-SA 4.0 International](https://creativecommons.org/licenses/by-nc-sa/4.0/). The website logo and article-landscape assets are excluded from this license. See [LICENSE](LICENSE) for the full text.
