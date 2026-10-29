# Civilopedia VI

A multilingual Civilization VI reference built with Astro, TypeScript, and the official Cloudflare adapter. Articles render on demand in a Worker and share cached HTML. The browser uses TypeScript for name search, navigation history, collapsible entry groups, language selection, reading preferences, and appearance.

The bundled Standard snapshot contains **1,121 entries in 17 sections and 12 languages**. The importer, formatter, artwork, and URLs were migrated from the earlier Next.js project. Legacy tab-storage data remains readable for history titles; the current interface shows the ten most recent visits in a session history strip. No game installation or runtime database is required to browse the site.

## Development

Use Node 24.18.0 (`.node-version`) and pnpm 12.15.0 (`packageManager` in `package.json`). The minimum supported Node version is declared in `engines`:


```sh
pnpm install --frozen-lockfile
pnpm prepare:data
pnpm astro dev --background
pnpm astro dev status
pnpm astro dev logs
pnpm astro dev stop
```

The development site is at `http://localhost:4321`. Development bypasses HTML caching so template edits appear immediately. Its dictionaries load through Vite; production loads them through the Worker’s `ASSETS` binding.

```sh
pnpm test
pnpm typecheck
python3 -m unittest discover -s tests/assets -v
pnpm build
pnpm astro preview --background --port 4322
node tools/smoke-worker.ts http://localhost:4322
pnpm astro preview stop
```

The smoke test checks all language routes, section samples, artwork, search catalogs, cache behavior, and removed assets. Without `--site`, it requires canonical/language-alternate URLs to be absent and sitemaps to return 404. To verify an SEO-enabled build, pass the same canonical origin used at build time (the preview address can be different):

```sh
SITE_URL=https://your-domain.example pnpm build
pnpm astro preview --background --port 4322
node tools/smoke-worker.ts http://localhost:4322 --site https://your-domain.example
pnpm astro preview stop
```

With `--site`, the smoke test validates canonical URLs, all language alternates, the robots.txt sitemap declaration, and the exact URL inventory of the sitemap index and all 12 locale sitemaps. HTTP requests time out after 15 seconds, unexpected redirects fail, and cache checks allow asynchronous writes to finish.

`pnpm build` prepares compact runtime dictionaries, calculates the cache version, and builds `dist/client` (Static Assets) plus `dist/server` (Worker). It does not emit thousands of article documents or React navigation payloads. Wrangler uses the adapter-generated configuration through `.wrangler/deploy/config.json`.

## Cloudflare deployment

The project deploys to Cloudflare Workers with Static Assets. Sessions and image transformations are disabled in `astro.config.mjs`; only the `ASSETS` binding is required. No D1, KV, or R2 setup is needed.

Choose the public origin first. A custom domain is optional: an account with a configured Workers subdomain can use `https://civilopedia.<account-subdomain>.workers.dev`. Confirm the target account and Worker name (`civilopedia` in `wrangler.jsonc`) before publishing.

```sh
pnpm exec wrangler login
pnpm exec wrangler whoami
SITE_URL=https://your-public-origin.example pnpm build
pnpm exec wrangler deploy --dry-run
pnpm exec wrangler deploy
node tools/smoke-worker.ts https://your-public-origin.example --site https://your-public-origin.example
```

Replace the example origin with the real public address. `SITE_URL` is a **build-time** setting: it enables canonical URLs, language alternates, `/sitemap.xml`, and one sitemap per language. Without it, canonicals/alternates are omitted and sitemaps return 404. `pnpm deploy` rebuilds before publishing, so set `SITE_URL` on that command too if using it instead of the separate build/deploy commands above. A change of hostname requires rebuilding with the new origin.

The root URL opens the current language's overview, remembering the last language used in this browser and otherwise using browser preferences (English fallback). Article routes are `/<BCP-47 locale>/standard/<section>/<entry>/`.

After deployment, inspect Worker errors and CPU usage, particularly uncached requests. The smoke test validates response content and cache behavior, not production CPU capacity. Record the deployed version; rollback with `pnpm exec wrangler rollback <previous-version-id>` if necessary. Rebuild and redeploy for a data refresh.

## Data and generated assets

| Location | Purpose | Published? |
|---|---|---|
| `data/content.json`, `shell.json`, `ui-art.json` | Snapshot, translated navigation labels, and sprite mappings | Bundled into the Worker |
| `data/translations/` | Original localization records and grammatical metadata | No; build/test inputs |
| `data/native-fact-expressions.json` | Captured localized fact expressions | No; build input |
| `data/*report.json`, `data/*audit.json` | Import/artwork provenance and verification records | No |
| `data/runtime-version.json` | Generated content/template cache version | Bundled into the Worker |
| `public/data/runtime/` | Generated dictionaries, fetched by the Worker when rendering | Yes |
| `public/data/catalogs/`, `languages.json` | Browser name-search catalogs and language metadata | Yes |
| `public/images/game/` | Selected compressed WebP atlases and interface textures | Yes |
| `artifacts/` | Local extraction intermediates and screenshots | No; ignored by Git |

Keep the snapshot, original translations, catalogs, selected artwork, and audit records in the repository so a fresh checkout can build without the game. `pnpm prepare:data` regenerates runtime dictionaries and the cache version; builds run this automatically. Runtime dictionaries are also checked in for direct test runs. Updating `SITE_URL`, content, source, dependencies, or configuration changes the cache version.

## HTML caching

Game images use content-hashed filenames and `public/_headers` gives `/images/game/*` a one-year immutable browser cache lifetime. The Cloudflare adapter also adds immutable caching for `/_astro/*` during builds. Updating an image must generate a new filename through the artwork pipeline; never replace its contents at the same URL. Unversioned data files retain the platform's default revalidation policy. The Worker smoke test checks the image cache headers in production preview or against a deployed site; development server headers do not establish production cache behavior.

`src/middleware.ts` uses the Workers Cache API. Public, query-free GET requests can share successful HTML for 24 hours. The key contains the origin, complete localized route, and a SHA-256-derived content/template version. Each build hashes the snapshot, compact translations, source files, shell data, configuration, build-time `SITE_URL`, and lockfile. Rebuilding after changes creates new cache identities; old entries expire naturally.

Authorization headers, cookies, range requests, query strings, and non-GET methods bypass the cache. Errors, redirects, cookies, private responses, and varying responses are not stored. `X-Civilopedia-Cache: MISS` or `HIT` makes behavior inspectable. Themes, reading preferences, and navigation history stay in browser storage and do not personalize the shared HTML.

This Cache API cache is local to each Cloudflare location. A miss or eviction runs Astro again. Cache hits still execute the Worker middleware; this is not the newer Cloudflare cache layer that can bypass Worker execution. Local preview verifies cache logic, while real edge behavior and CPU limits must be verified after deployment.

## Refreshing the game snapshot

The normalized snapshot is committed along with original localization sources in `data/translations/`. To import a fresh **Standard** cache from your own installation:

Importing requires Python 3 and a local Lua interpreter (tested with Lua 5.5). Browsing, building, and deploying the saved snapshot require neither. The importer executes the installed Civilopedia layout scripts in an offline adapter, recording ordered facts rather than inferring them from generic database columns. Installed game source is not included in the website.

```sh
pnpm import -- --cache '/absolute/path/to/Cache' --assets '/absolute/path/to/Civ6.app/Contents/Assets'
pnpm prepare:data
node tools/audit-native-layouts.ts '/absolute/path/to/Civ6.app/Contents/Assets' '/absolute/path/to/Cache'
pnpm test
pnpm build
```

The importer opens SQLite read-only and writes normalized content, localized navigation catalogs, and reports. Runtime dictionaries contain only the strings used by the site, with nested translations and English fallbacks resolved during preparation. Raw translation files retain grammatical metadata in `data/translations/` for builds and tests; they are not published.

## Coverage

Rise and Fall and Gathering Storm remain unavailable until separate verified snapshots are imported. Standard reflects the installed content snapshot and can include optional content. Name search is connected to the native-style search field and lazily loads the selected language’s catalog. It matches names only, with exact, prefix, and substring ranking.

Some UI labels use English; article prose and names follow the selected game language. Missing Caesar localization is filled from the installed DLC XML without overriding existing cache translations. All 985 detailed pages use facts captured from the native layout scripts, including their conditional rows, separators, costs, yields, unlocks, placement rules, and icon links. See [the facts audit](docs/native-layout-audit.md) for scope and results. Full game grammar remains follow-up work. Local UI BLP extraction is implemented; the interface uses native texture frames, button-state crops, and atlas sprites for 978 entries, all 17 chapter icons, and inline glyphs. See [BLP extraction](docs/blp-extraction.md) for the Python-only tools and output locations. Statistics are base database values, not values adjusted to a live match.

Game text and artwork belong to Firaxis Games, 2K, Take-Two Interactive, and their respective owners. This is an unofficial fan project.

## In-game visual design

The interface follows the installed `CivilopediaScreen.xml` arrangement: chapter icons across the top, a grouped entry rail, parchment article content, and a portrait/statistics column. The default appearance is parchment. Native window and panel textures use sliced borders; chapter buttons use 51px sprite states and a separate selection arrow. Search, the 250px entry list, and the independently scrolling article follow the game layout. The dark option remains in the settings menu; the history strip shows up to ten visits beside the back/forward controls. Narrow screens use a scrolling chapter strip and an initially collapsed entry list.

`data/ui-art.json` maps icon identifiers to bounds-checked sprite regions. Selected, content-addressed WebP atlases and chrome live in `public/images/game/`; source PNGs and the full extraction tree stay outside the deployment. `GameIcon.astro` renders CSS sprites and fluid SVG atlas views without a client runtime. Typography prefers locally installed Myriad Pro for body text and Minion Pro for headings, followed by generic UI/system fonts and platform fallbacks. East Asian text includes language-appropriate local fallbacks. No font files are downloaded or bundled. Missing entry-specific icons use explicit chapter symbols in navigation.

To regenerate the selected artwork after running the extractor, install the WebP tools (`brew install webp` on macOS) so `cwebp` is on your PATH:

```sh
python3 tools/assets/prepare_ui.py --assets '/absolute/path/to/Civ6.app/Contents/Assets' --cache '/absolute/path/to/Cache'
pnpm build
```

The publisher compares lossless WebP against lossy WebP at quality 85 and publishes the smaller result. Both use encoding effort 6, preserve dimensions, and keep alpha lossless; lossy color channels can change. `data/artwork-encoding.json` controls quality and a `forceLossless` list of source stems (for example, `FontIcons` or `Controls_Compass_Civilopedia`). Add a stem to that list when artifacts are visible or exact RGB values are required, then regenerate. To re-encode without the game, run `python3 tools/assets/reencode_ui.py --source-dir /path/to/original-pngs`; this requires `cwebp` and `dwebp` and accepts original names or names with content hashes. It always starts from PNG originals, avoiding repeated lossy encoding. The original PNGs from the initial migration are locally backed up in ignored `artifacts/webp-conversion/png/`; retain those or recover them from Git history for future regeneration. Filenames hash the encoded WebP bytes. Normal builds use the checked-in artwork and do not require WebP tools. The generated artwork manifest participates in the HTML cache version. Atlas source records and mapping coverage are recorded in `data/ui-art-report.json`.

Native asset paths and XML geometry are documented in [the asset inventory](docs/native-civilopedia-assets.md). Implementation choices and web adaptations are documented in [the native UI notes](docs/native-ui-implementation.md).

## Repository checks

See the [commit readiness review](docs/commit-review.md) for the latest findings, fixes, and validation scope.

Before committing, run the tests, type check, production build, and smoke checks above. Decoder tests require Python 3.9+; importing a new game snapshot additionally requires the game files and Lua. Keep `dist/`, `.astro/`, `.wrangler/`, `.env*` (except examples), credentials, and local extraction output out of commits.

Run `pnpm audit --registry=https://registry.npmjs.org` to query the public advisory service if your configured registry does not support audits. `pnpm-workspace.yaml` temporarily overrides affected Undici 7 releases with 7.30.1 for Miniflare; revisit the override when upstream updates its pin.

Game text and artwork remain third-party content; the fan-project notice does not grant a license to those assets. This repository does not bundle installed Lua/XML source or font files.
