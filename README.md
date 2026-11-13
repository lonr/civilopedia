# Civilopedia VI

A multilingual Civilization VI reference built with Astro and TypeScript. Every localized route is generated as static HTML and deployed with Cloudflare Workers Static Assets. The browser uses TypeScript for name search, language selection, reading preferences, and appearance.

The bundled Standard snapshot contains **1,121 entries in 17 sections and 12 languages**. The importer, formatter, artwork, and URLs were migrated from the earlier Next.js project. No game installation or runtime database is required to browse the site.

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

The development site is at `http://localhost:4321`. Locale dictionaries are cached in the build process and compiled into each generated page.

```sh
pnpm test
pnpm typecheck
python3 -m unittest discover -s tests/assets -v
pnpm build
pnpm astro preview --background --port 4322
node tools/smoke-worker.ts http://localhost:4322
pnpm astro preview stop
```

The smoke test checks all language routes, section samples, artwork, search catalogs, repeatable static responses, and removed assets. Without `--site`, it requires canonical/language-alternate URLs to be absent and sitemaps to return 404. To verify an SEO-enabled build, pass the same canonical origin used at build time (the preview address can be different):

```sh
SITE_URL=https://your-domain.example pnpm build
pnpm astro preview --background --port 4322
node tools/smoke-worker.ts http://localhost:4322 --site https://your-domain.example
pnpm astro preview stop
```

With `--site`, the smoke test validates canonical URLs, all language alternates, the robots.txt sitemap declaration, and the exact URL inventory of the sitemap index and all 12 locale sitemaps at both current and legacy URLs. HTTP requests time out after 15 seconds and unexpected redirects fail.

`pnpm build` prepares compact locale dictionaries and emits every localized overview, section, and article route into `dist`. The current snapshot produces 13,671 HTML pages and approximately 13,800 output files.

## Cloudflare deployment

Use [Workers Builds](docs/cloudflare-builds.md) for Git-based Cloudflare builds. Set the dashboard build command to `pnpm run ci:build`, deploy command to `pnpm run deploy:assets`, and `SKIP_DEPENDENCY_INSTALL=1`; the CI command performs the frozen-lockfile install. Set `SITE_URL` to the public HTTPS origin. Production uses `SITE_NOINDEX=0`; previews use `SITE_NOINDEX=1` and the preview command `pnpm run preview:assets`. The linked guide defines the design goals, full dashboard configuration, build stages, test matrix, asset budgets, and release checks.

The CI build generates runtime data, runs Node/Python tests and type checking, builds once, and validates every rendered route, sitemap, local asset reference, cache/indexing rule, and the Free asset budget. `pnpm run verify:build` validates existing output using the same environment settings and writes `artifacts/build-report.json`.

The project deploys to Cloudflare Workers Static Assets without a Worker script. No adapter, session storage, D1, KV, or R2 setup is needed.

Choose the public origin first. A custom domain is optional: an account with a configured Workers subdomain can use `https://civilopedia.<account-subdomain>.workers.dev`. Confirm the target account and Worker name (`civilopedia` in `wrangler.jsonc`) before publishing.

```sh
pnpm exec wrangler login
pnpm exec wrangler whoami
SITE_URL=https://your-public-origin.example pnpm build
pnpm exec wrangler deploy --config wrangler.jsonc --dry-run
pnpm exec wrangler deploy --config wrangler.jsonc
node tools/smoke-worker.ts https://your-public-origin.example --site https://your-public-origin.example
```

Replace the example origin with the real public address. `SITE_URL` is a **build-time** setting: it enables canonical URLs, language alternates, `/sitemap.xml`, and one sitemap per language. Legacy `/sitemaps/<locale>.xml` URLs serve the same valid XML directly. Without it, canonicals/alternates are omitted and no sitemap files are emitted, so sitemap requests return 404. `pnpm deploy` rebuilds before publishing, so set `SITE_URL` on that command too if using it instead of the separate build/deploy commands above. A change of hostname requires rebuilding with the new origin. Deployment commands explicitly select `wrangler.jsonc` so ignored configuration left by the former SSR adapter cannot redirect deployment to its removed server bundle.

The root URL opens the current language's overview, remembering the last language used in this browser and otherwise using browser preferences (English fallback). Article routes are `/<BCP-47 locale>/<ruleset>/<section>/<entry>/`.

After deployment, run the smoke test against the public origin and record the deployed version. Roll back with `pnpm exec wrangler rollback <previous-version-id> --config wrangler.jsonc` if necessary. Rebuild and redeploy for a data refresh.

## Data and generated assets

| Location | Purpose | Published? |
|---|---|---|
| `data/content.json`, `shell.json`, `ui-art.json` | Snapshot, translated navigation labels, and sprite mappings | Compiled into static HTML |
| `data/translations/` | Original localization records and grammatical metadata | No; build/test inputs |
| `data/native-fact-expressions.json` | Captured localized fact expressions | No; build input |
| `data/*report.json`, `data/*audit.json` | Import/artwork provenance and verification records | No |
| `data/runtime-version.json` | Generated snapshot/template version | No; build metadata |
| `data/runtime/` | Generated dictionaries consumed while building localized HTML | No; build/test inputs |
| `public/data/catalogs/`, `languages.json` | Browser name-search catalogs and language metadata | Yes |
| `public/images/game/` | Selected compressed WebP atlases and interface textures | Yes |
| `artifacts/` | Local extraction intermediates and screenshots | No; ignored by Git |

Keep the snapshot, original translations, catalogs, selected artwork, and audit records in the repository so a fresh checkout can build without the game. `pnpm prepare:data` regenerates runtime dictionaries and the snapshot version; builds run this automatically. Runtime dictionaries are also checked in for direct test runs. They live outside `public/` and are never copied into the deployment.

## HTML caching

Game images use content-hashed filenames and `public/_headers` gives `/images/game/*` a one-year immutable browser cache lifetime. Astro emits content-hashed CSS and JavaScript under `/_astro/`, which receives the same one-year immutable policy. Updating an image must generate a new filename through the artwork pipeline; never replace its contents at the same URL. Unversioned HTML and data files retain the platform's default revalidation policy. Cloudflare serves matching files directly from Static Assets, so article requests do not invoke a Worker or consume Worker CPU. Themes and reading preferences stay in browser storage and do not personalize the shared HTML.

Astro preview does not apply Cloudflare `_headers`. To verify browser caching locally, run `pnpm exec wrangler dev --config wrangler.jsonc --port 8789` and, once ready, `node tools/smoke-worker.ts http://localhost:8789 --check-headers` (add `--site <canonical origin>` for an SEO-enabled build). Public-origin smoke checks always verify headers, including revalidation for HTML and search catalogs.

## Building the three Civilization VI presets

With the reviewed normalized bundles available, install them in this order:

```sh
python3 tools/install-civ6-profiles.py /path/to/clean-standard /path/to/rise-and-fall /path/to/gathering-storm
ASSET_FILE_LIMIT=100000 SITE_NOINDEX=1 pnpm build
ASSET_FILE_LIMIT=100000 SITE_NOINDEX=1 pnpm verify:build
```

Each input contains normalized content, translations, fact expressions, capture provenance, and a localization audit under `data/`. Expansion bundles also supply `data/ui-art.json` and the artwork it references under `public/images/game/`. The installer creates a checksummed, git-ignored `data/profiles/` directory. Copy that directory to another checkout to reproduce the expanded build. The build reads it directly and works without the game, raw captures, or preview directories. A checkout without `data/profiles/` builds the bundled 1,121-entry Standard snapshot.

The expanded Standard catalog has 1,115 entries. The six retired Standard article URLs show a coverage notice and link to the corresponding Gathering Storm articles. See the [expansion plan](docs/expansion-execution-plan.md) for the remaining release checks.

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

The checked-in fallback snapshot includes some optional Standard content. An expanded build uses separate clean Standard, Rise and Fall, and Gathering Storm presets. Name search lazily loads the catalog for the active ruleset and language. It matches names only, with exact, prefix, and substring ranking.

Some UI labels use English; article prose and names follow the selected game language. Missing Caesar localization is filled from the installed DLC XML without overriding existing cache translations. All 985 detailed pages use facts captured from the native layout scripts, including their conditional rows, separators, costs, yields, unlocks, placement rules, and icon links. See [the facts audit](docs/native-layout-audit.md) for scope and results. Full game grammar remains follow-up work. Local UI BLP extraction is implemented; the interface uses native texture frames, button-state crops, and atlas sprites for 978 entries, all 17 chapter icons, and inline glyphs. See [BLP extraction](docs/blp-extraction.md) for the Python-only tools and output locations. Statistics are base database values, not values adjusted to a live match.

Game text and artwork belong to Firaxis Games, 2K, Take-Two Interactive, and their respective owners. This is an unofficial fan project.

## In-game visual design

The interface follows the installed `CivilopediaScreen.xml` arrangement: chapter icons across the top, an always-expanded grouped entry rail, parchment article content, and a portrait/statistics column. The default appearance is parchment. Native window and panel textures use sliced borders; chapter buttons show normal, hover, and pressed states without a current-chapter selection marker. Search, the 250px entry list, and the article reading surface follow the game layout. The dark option remains in the settings menu. There is no in-app visit-history strip; browser back and forward remain available. Narrow screens use a horizontally scrollable chapter strip and keep the entry list in normal document flow. The app does not restore chapter-strip, sidebar, or article scroll positions. Below 900px, descriptions and unique abilities appear before portraits and facts, followed by the remaining prose. This uses shared source identifiers rather than translated headings, including city-state traits with no heading. Hidden chapter labels retain hover and keyboard-focus tooltips. Reading options include an optional Comfortable typography switch for increased prose line spacing; it defaults off and is saved in the browser.

`data/ui-art.json` maps icon identifiers to bounds-checked sprite regions. Selected, content-addressed WebP atlases and chrome live in `public/images/game/`; source PNGs and the full extraction tree stay outside the deployment. `GameIcon.astro` renders CSS sprites and fluid SVG atlas views without a client runtime. Typography prefers locally installed Myriad Pro for body text and Minion Pro for headings, followed by generic UI/system fonts and platform fallbacks. East Asian text includes language-appropriate local fallbacks. No font files are downloaded or bundled. Missing entry-specific icons use explicit chapter symbols in navigation.

To regenerate the selected artwork after running the extractor, install the WebP tools (`brew install webp` on macOS) so `cwebp` is on your PATH:

```sh
python3 tools/assets/prepare_ui.py --assets '/absolute/path/to/Civ6.app/Contents/Assets' --cache '/absolute/path/to/Cache'
pnpm build
```

The publisher compares lossless WebP against lossy WebP at quality 85 and publishes the smaller result. Both use encoding effort 6, preserve dimensions, and keep alpha lossless; lossy color channels can change. `data/artwork-encoding.json` controls quality and a `forceLossless` list of source stems (for example, `FontIcons` or `Controls_Compass_Civilopedia`). Add a stem to that list when artifacts are visible or exact RGB values are required, then regenerate. To re-encode without the game, run `python3 tools/assets/reencode_ui.py --source-dir /path/to/original-pngs`; this requires `cwebp` and `dwebp` and accepts original names or names with content hashes. It always starts from PNG originals, avoiding repeated lossy encoding. The original PNGs from the initial migration are locally backed up in ignored `artifacts/webp-conversion/png/`; retain those or recover them from Git history for future regeneration. Filenames hash the encoded WebP bytes. Normal builds use the checked-in artwork and do not require WebP tools. The generated artwork manifest participates in the HTML cache version. Atlas source records and mapping coverage are recorded in `data/ui-art-report.json`.

Native asset paths and XML geometry are documented in [the asset inventory](docs/native-civilopedia-assets.md). Implementation choices and web adaptations are documented in [the native UI notes](docs/native-ui-implementation.md).

## Repository checks

See the [Cloudflare build and test plan](docs/cloudflare-builds.md) for the current SSG workflow and acceptance criteria. The [commit readiness review](docs/commit-review.md) records earlier implementation checks.

Before committing, run the tests, type check, production build, and smoke checks above. Decoder tests require Python 3.9+; importing a new game snapshot additionally requires the game files and Lua. Keep `dist/`, `.astro/`, `.wrangler/`, `.env*` (except examples), credentials, and local extraction output out of commits.

Run `pnpm audit --registry=https://registry.npmjs.org` to query the public advisory service if your configured registry does not support audits. `pnpm-workspace.yaml` temporarily overrides affected Undici 7 releases with 7.30.1 for Miniflare; revisit the override when upstream updates its pin.

Game text and artwork remain third-party content; the fan-project notice does not grant a license to those assets. This repository does not bundle installed Lua/XML source or font files.

## Offline reading

Production builds register `/sw.js`. After a page finishes loading and saving,
recent articles and the current language's name-search catalog can be used offline.
Search still lists unsaved entries; opening one shows an offline explanation until
connectivity returns. The launch page and offline fallback are retained, alongside
up to 80 recent pages, 220 assets, and 36 catalogs. Browser storage can be evicted;
this is a convenience cache rather than a guaranteed offline download.

HTML and catalogs refresh from the network when available. Fingerprinted assets
use the cache first. A source-derived worker version isolates releases, and an
update prompt lets the reader choose when to reload. The previous release's cache
is retained for older open tabs. Development does not register the worker.

Manual browser check: serve a production build, open an article, wait for saving,
then enable offline mode and reload. Check artwork, search, an unsaved result, and
closing/reopening the installed app. Deploy a changed build and confirm the update
prompt reloads only when selected.

Settings offers a separate download for each ruleset and language. Switch to the
ruleset you want, then choose a language to save its articles, artwork, and search.
The size estimate uses built-file sizes. Each download stores its own copy of
shared artwork, scripts, and styles. Keep the page open while saving. Settings
shows progress and lets you cancel or remove a download.

While offline, the saved pack takes priority over recently visited pages and
catalogs at the same URLs. Downloads from an earlier release remain readable
and appear as earlier releases in settings once connected. A replacement keeps
the earlier copy until all files are saved. The download checks the HTML and
search catalog against its manifest and stops if the served files change during
the transfer. Removing a pack leaves recently visited entries available in the
automatic cache.
