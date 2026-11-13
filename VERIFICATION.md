# Solid verification

Current commands and release requirements are documented in [README.md](README.md) and [docs/cloudflare-builds.md](docs/cloudflare-builds.md).

Generated evidence lives under ignored `artifacts/solid/`:

- `build-report.json`: complete route, asset, offline pack and file-budget validation.
- `prerender-report.json`: render time, concurrency and peak RSS.
- `browser-report.json`: three-game interactive checks and offline browser restart/removal.
- `desktop.png`, `mobile.png`: visual review.

The source preserves native data/unit tests and Python snapshot/texture decoder tests. The removed Astro frontend has no compatibility test requirements.

## Verified replacement candidate — 2026-11-13

Release input digest: `53f99f7b635fe5c4`. The complete production-settings build passed with all nine captured profiles/Ages: 97,296 HTML pages, 99,662 output files, 87 offline editions and 850 artwork files. The file-budget headroom is only 338 below the configured 100,000 Paid Worker limit. Raw output is approximately 3.78 GB; shared client JS is 30.0 KiB gzipped. Prerendering took 46.0 seconds; peak RSS was approximately 2861 MiB.

The final checks passed 40 Node tests, 13 Python snapshot tests, 7 Python texture-decoder tests, type checking, every generated route/variant/native-fact destination, pack checksums and the Workers deployment dry run. Chrome 157.0.8103.52 verified all three games, VI native unlock names/links, persistent navigation, languages, offline deep links/search/artwork after a browser restart, independent pack removal, and keyboard/mobile behavior, with no runtime or hydration errors. Offline edition caches contain no article HTML.

The normal static preview runs at <http://127.0.0.1:4420/>. Public deployment was not performed. The optional full-tree local Workers dev check encountered the platform directory-watcher limit and was stopped; it is not recorded as a passed HTTP/header check. V's incomplete source-data coverage remains explicit and noindex.

## Deployment headroom verified — 2026-11-13

The new release measurements are in [Cloudflare builds](docs/cloudflare-builds.md#measured-headroom--2026-11-13). The combined candidate is now `3d41d46fb8b79879`; the historical replacement measurement above remains as the baseline.

- Full production builds and static verifiers passed for `BUILD_GAME=all`, `5`, `6` and `7`. Scoped file counts are 20,297 / 53,182 / 26,213, leaving 79,703 / 46,818 / 73,787 files under the Paid limit; the combined candidate remains 99,662 files.
- `pnpm verify:targets` passed: exact union of 97,295 routes, all nine profile/Age inventories, 87 editions, and equal catalog/chapter/artwork SHA-256 hashes and sizes. Target isolation checks reject other-game routes/data/media. Every locale has an offline pack.
- 42 Node tests, 7 Python extraction/texture-decoder tests, 13 Python snapshot tests and type checking passed. Target tests cover isolated directories and invalid selectors.
- Chrome 157.0.8103.52 passed combined and all three scoped previews. Checks include initial HTML, hydration, persistent navigation/search/history/languages, scoped game lists/404s, offline installation of two editions, browser restart without networking, deep links/search, independent removal, keyboard/mobile layout, and no runtime/hydration errors. The combined test retains cross-game removal and V artwork checks; scoped VI/VII also exercise removal across profiles/Ages. V's documented language fallback is allowed.
- Per-game and combined Workers dry runs passed. A negative verification with `BUILD_GAME=5 ASSET_FILE_LIMIT=20000` failed as expected at 20,297 files. No public deployment was attempted.

Evidence is isolated under `artifacts/solid/civ5/`, `civ6/`, `civ7/` and the combined `artifacts/solid/`: `build-report.json`, `build-timing.json`, `prerender-report.json`, `browser-report.json` and screenshots. `artifacts/solid/target-comparison.json` records cross-target preservation. Keep the selected `generated/` inventories and matching client artifact for release verification; server and generated files are build-only.
