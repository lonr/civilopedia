# Migration verification

## Workers Builds readiness — 2026-11-01

Current design goals, dashboard settings, build process, and test plan: [Cloudflare Workers Builds](docs/cloudflare-builds.md).

- Added a single `ci:build` entry point: validate build variables, frozen-lockfile install, runtime generation, Node tests, Astro checking, Python tests, one Astro build, and rendered-output validation. Deployment and preview scripts publish existing output without rebuilding.
- Validated the complete production CI command in an exported source tree without `node_modules`, `dist`, `.astro`, `.wrangler`, or extraction artifacts. It passed in 24.7 seconds locally; the pnpm package store was reused. This is local reproduction, not a measured Cloudflare/Linux build.
- 81 Node tests and 7 Python tests passed; Astro checking reported no errors, warnings, or hints. Regression fixtures cover missing routes/assets/JS chunks, raw data/server leaks, incorrect canonicals, invalid legacy sitemap output, indexing mismatches, and asset budgets/sizes. Invalid CI settings fail before the script's installation stage.
- Production output validation passed for all 13,671 HTML pages, 25 current/legacy XML sitemap files, catalogs, local asset references, and canonical/language-alternate URLs. The clean production output contains 13,807 files against the conservative 20,000-file Free budget. Reports are saved under ignored `artifacts/`, outside the deployment.
- SEO-disabled, production, and noindex-preview HTTP smoke checks passed. Rebuilding the default output after a noindex preview removed the preview indexing rule and all sitemap files; full output verification passed again.
- Wrangler served a reduced sample of the actual preview output with `X-Robots-Tag: noindex`, immutable caching for JS/CSS/images, and revalidation for HTML/search JSON. The full local directory previously exceeded the platform's file-watcher limit; this sample checks emitted headers without claiming a full Wrangler HTTP run.
- No Cloudflare account settings were changed and no public deployment was performed. The first actual Cloudflare build and public-origin smoke check remain operational verification steps after connecting the repository.

## Historical migration stages

Earlier commit-readiness results: [2026-10-29 review](docs/commit-review.md). Entries below record historical implementation stages and may describe behavior superseded by later entries.

Verified locally on 2026-10-27 (Asia/Shanghai).

- `pnpm build`: passed; Astro builds an on-demand Cloudflare Worker and Static Assets, rather than pre-rendering localized articles.
- `astro check`: passed with 0 errors, 0 warnings, and 0 hints.
- `node --test tests/*.test.ts`: 31 tests passed. These cover snapshot identities, relationship targets, catalogs, formatting, tabs, storage recovery, search helpers, cache eligibility, and matching compact runtime translations against original names and prose across all 12 languages.
- `wrangler deploy --dry-run`: passed without publishing. Worker upload: 1,911.92 KiB uncompressed, 283.86 KiB gzip. The generated deployment configuration resolves the `ASSETS` binding and the adapter’s default session/image bindings.
- Production Worker preview: landing, edition, overview, category, English/Chinese/French articles, runtime data, and original translation downloads returned 200. Unavailable locale/ruleset/entry routes returned 404 without cache headers.
- Additional production requests covered the Warrior article in every language and one article from every section. Referenced production JavaScript and CSS returned 200.
- Repeated article requests produced `X-Civilopedia-Cache: HIT`; a query-string request bypassed caching.
- The built client directory contains 65 files totaling 90,063,409 bytes, including original translation downloads and portraits, compact runtime dictionaries, and a 9,384-byte browser JavaScript file. The server build contains source maps and is separate from these assets.
- `git diff --check`: passed.

The production preview runs at http://localhost:4322. Run `node tools/smoke-worker.ts http://localhost:4322` to repeat HTTP checks; manage it with `pnpm astro preview status`, `logs`, and `stop`.

Browser access to localhost was declined by the browser permission gate. Visual layout and interactive browser checks were therefore not performed in this migration; the existing CSS was retained. Browser-control code is type-checked, and underlying tab/storage behavior is covered by tests.

No public deployment, real Cloudflare edge CPU measurements, or custom-domain checks have been performed. The optional SITE_URL-enabled canonical/sitemap output has not been exercised against a real deployment address. Expansion snapshots, packed artwork, full game grammar, and specialized layout fidelity retain the limitations documented in README.md.

## In-game UI redesign

- Rebuilt the visual hierarchy from the installed `CivilopediaScreen.xml`: horizontal chapter tabs, grouped entry rail, parchment reading surface, full-width article title, and a portrait/statistics column.
- Published 67 selected, content-addressed atlas/chrome PNGs. The authoritative sprite manifest covers 978 entries and all 17 chapters; seven monk promotions and generic prose/front pages retain explicit fallback behavior. Inline font glyphs use the extracted font atlas where available.
- Updated default appearance to parchment while preserving saved dark/light preferences and browser-local reading tabs. Added narrow-screen layout rules and text wrapping.
- Node tests: 33 passed, including actual PNG geometry/bounds and known game icon identity checks. Astro checking: 0 errors, warnings, or hints. Production build and `git diff --check`: passed.
- Production HTTP checks: all 12 language routes, one article in every section, concept/unit layout markup, JavaScript/CSS, all 67 published PNGs, 404 behavior, and cache hit/bypass behavior passed. Preview refreshed at http://localhost:4322.
- Visual browser and interaction checks remain unperformed because the earlier browser permission gate declined localhost access. The responsive rules were implemented but have not been verified in a browser viewport.

## Native texture/control implementation

- Independently rebuilt the shell and article presentation from native game XML and extracted artwork. No HDCivilopedia code or prepared images were copied.
- Window, ledge, chapter states/selection arrow, entry/group states, headings, page/statistics/quote frames, portrait and compass footer now use native images. Published artwork selection: 95 PNGs; four native Latin OTF fonts total 635,236 bytes. CJK text uses system fallbacks.
- Added keyboard-accessible name search with loading/retry/dismissal handling, encyclopedia session history, chapter keyboard navigation, persisted collapsible groups and compact saved-entry/settings menus. Desktop panes scroll independently; mobile uses a collapsed entry index and document scrolling.
- `pnpm test`: 40 passed, including six Happy DOM interaction tests and a lossless state-crop pixel comparison. `pnpm typecheck`: 0 errors, warnings, or hints. `pnpm build`: passed.
- Refreshed production preview at http://localhost:4322. `node tools/smoke-worker.ts http://localhost:4322`: all 12 locales, 17 section samples, 95 published PNGs, all search catalogs, four font files, native control markup, JS/CSS delivery, 404s, and cache HIT/bypass checks passed.
- Happy DOM tests do not render CSS. Browser visual/viewport inspection remains unperformed because localhost access was previously declined. Native proportions and responsive behavior are implemented without a pixel-perfect rendering claim. See `docs/native-ui-implementation.md` for web adaptations and texture-state decisions.

## Chapter ledge fix — 2026-10-29

- Separated the decorative ledge from the scrolling chapter links. Source corners 194×18 now map to displayed corners 52×26 on a 61px-high frame. The fill tiles at 259×27 within a centered 639×27 region above the frame; controls draw above both.
- Converted the identified premultiplied ledge to straight alpha for browser PNG compositing. Original extraction retained; alpha and opaque pixels are unchanged. Added a regression check using known fade pixels and checking alpha preservation throughout the texture.
- `pnpm test`: 41 passed. `pnpm typecheck`: 0 errors/warnings/hints. `pnpm build`, HTTP smoke checks (96 PNGs, 12 locales, 17 chapter samples), and `git diff --check`: passed. Preview refreshed at http://localhost:4322.
- No browser visual inspection was performed; the earlier localhost permission restriction remains respected.

## Screenshot-based native UI fixes — 2026-10-29

- Browser and native game screenshot access succeeded; visual QA is now performed rather than blocked. The game exposes a window/screenshot but no individual in-game controls in its accessibility tree.
- Corrected window geometry/title clipping/blue footer, sidebar texture repetition and group backgrounds, native introduction map, group ordering/default collapse, article sizing, and compass tint. Preserved the user's ledge implementation.
- 43 Node tests passed, including native group order and default collapsed-state regressions. Astro check: 0 errors/warnings/hints. Production build and HTTP checks across 12 locales and 17 sections passed.
- Browser checks passed for the introduction composition, list expand/collapse, keyboard search opening Warrior, portrait/statistics columns, and mobile initial collapse. At the 390×844 viewport test, document scroll width equaled client width; the normal viewport was restored afterward.
- Saved the final preview to `artifacts/previews/native-intro.jpg`. Preview remains at http://localhost:4322/en-US/standard/CONCEPTS/INTRO/.

## Native page-family layout audit

Audited all 22 `CivilopediaPage_*.lua` page families against the Standard
snapshot and saved declared/rendered sidebar box inventories in
`data/native-layout-audit.json` (summary: `docs/native-layout-audit.md`).
No unexpected sidebar box titles remain. Conditional panels without snapshot
content are listed explicitly. Corrected leader portraits/quotes, inherited
city-state abilities, native sidebar grouping, boosts and paragraph headings.
Live game screenshots for Catherine/Gandhi and browser samples were compared;
not every entry was individually visually compared in the running game.
Native game click control encountered focus/window errors, so broad comparison
uses the authoritative local Lua/XML as well as screenshots. Quotation audio
is not provided. Static database facts do not reflect current-player modifiers.

Validation: 48 tests passed; Astro check reported no errors, warnings or hints;
production build passed. Production smoke verified all 12 locales, 17 article
samples, cache behavior and assets. Additional HTTP checks covered all 22 page
families in English and Chinese (44 routes) with no unresolved localization.

## Deployment asset reduction — 2026-10-29

- Moved all 12 original localization exports from `public/data/translations/` to `data/translations/`; updated the importer, runtime preparation, native-layout audit, and localization tests. Sources remain available for builds/tests without being publicly served.
- Removed 21 unused loose portraits (the current snapshot has no `portrait` fields) and 24 atlas PNGs absent from the current manifest and source references. All 89 manifest-referenced PNGs remain available.
- Static build reduced from 180 files / 114,981,510 bytes to 123 files / 51,667,006 bytes: 63,314,504 bytes removed (55.1%). Runtime dictionaries and search catalogs for all 12 languages are retained.
- 70 tests passed; Astro check reported 0 errors, warnings, or hints; production build and `git diff --check` passed. Updated obsolete landing/control smoke expectations and checked removed asset URLs return 404.
- Production HTTP smoke passed across all 12 locales, 17 section samples, 89 PNGs, search catalogs, JS/CSS, cache HIT/query bypass, and 404s. Refreshed the existing background preview at http://localhost:4321.

## Deployment smoke checks — 2026-10-29

- Added explicit `--site <canonical origin>` verification for canonical URLs, all language alternates, robots.txt, XML sitemap roots/namespaces, duplicate URLs, the sitemap index, and exact URL coverage across all 12 locale sitemaps. Without `--site`, verify SEO URLs are absent and sitemaps return 404. Invalid locale sitemaps always return 404.
- Added 15-second HTTP timeouts and redirect rejection; cache checks poll for asynchronous writes and verify query, cookie, and authorization bypasses.
- SEO-enabled validation caught stale HTML after changing only SITE_URL. Included build-time SITE_URL in the runtime cache version hash, so changing it invalidates cached HTML.
- Passed the full smoke suite against both a `SITE_URL=https://civilopedia.example` build and a build without SITE_URL, on the same preview origin/cache storage. A deliberately wrong expected canonical origin correctly failed.
- All 70 tests, Astro check (0 errors/warnings/hints), production builds, and `git diff --check` passed. Restored the default build without SITE_URL; background preview remains at http://localhost:4321.
