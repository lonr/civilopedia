# Solid replacement execution plan

Updated 2026-11-13. The user has confirmed there are no VI end users requiring compatibility. This supersedes the staged Astro migration proposal.

## Architecture decision

Replace the frontend in place with one Solid 2 + Start Mode application. Keep game-specific extraction and view adapters, with a shared browsing shell, text renderer, routing, search and offline library. A monorepo is unnecessary: there is one application, one dependency graph and parameterized deployment artifacts. Introduce workspace packages only when independently maintained applications or tools require them.

Remove Astro pages, components, scripts, styles, configuration and dependencies. Preserve validated normalized content, native fact capture, localization utilities, artwork, extraction tools and data audits. Do not build redirects, old URL support, old offline manifest readers or an Astro fallback.

## Content

Preserve every captured article variant. VII keeps Antiquity, Exploration and Modern separately. VI keeps clean Standard, Rise and Fall and Gathering Storm with applicable packs. V keeps Base, Gods & Kings and Brave New World; its known text/composition/artwork gaps remain explicit and V stays noindex until data review is complete.

The user confirmed the Mac language scope: V supports English, French, Italian, German and Spanish (five locales); VI and VII each support twelve. V's five-locale inventory is complete in scope, not a seven-language extraction deficit. Remaining V localization work concerns missing keys, nested references, numbered prose and English fallback within the supported five. Do not expand V to twelve locales as an acceptance requirement.

New URLs are `/civilization/<5|6|7>/<profile>/<locale>/<chapter>/<article>/`. Entity identity is separate from route placement so a profile switch can find a moved article without merging variants.

## Implementation

1. Replace root toolchain and application with pinned Solid 2 + Start Mode. Keep a single root lockfile.
2. Build all installed normalized game bundles into localized chapter JSON, catalogs, artwork and explicit route inventories. Validate provenance before preparation.
3. Generate meaningful HTML for initial visits, hydrate persistent client navigation, and fetch full catalogs/chapter data for search and subsequent navigation. Embed only compact current-chapter navigation in article HTML.
4. Implement a neutral offline shell, independent edition packs, integrity checking, cancellation, atomic install and removal. Packs contain JSON and artwork, not each article HTML file. Offline navigation must check the installed registry, rather than trusting the browser HTTP cache after removal.
5. Verify the complete route/data/asset inventory, per-game captured counts, Worker file/size budgets, safe text rendering and browser behavior across all games. Test actual offline browser restart and independent removal.
6. Produce a release candidate and test Workers deployment configuration locally. Public deployment is a separate release action.

## Acceptance

- No Astro application, dependency or compatibility implementation remains.
- All captured profile/Age article counts are preserved and variant links resolve.
- Initial HTML, hydration, search, profile/language switching, history and keyboard navigation work.
- Offline deep links, search, facts and artwork survive browser restart; failed/cancelled installs do not replace a complete pack; removing one edition preserves another.
- Only `dist/client` deploys. File count, total bytes, largest file, JS bytes, build time and memory are measured. Warn above 90,000 files and enforce the configured 20,000/100,000 limit.
- V extraction limitations are visible and excluded from indexing; frontend replacement does not claim to solve unavailable source content.

## Hosting

One Paid Worker is acceptable only if the final measured artifact fits. Splitting by game can reuse the same source and build pipeline if additional headroom is needed; it does not require a monorepo or copied applications. Offline downloads being smaller does not remove prerendered HTML from the online deployment file inventory.

## Verified replacement candidate — 2026-11-13

Release input digest: `53f99f7b635fe5c4`. The complete production-settings build passed with all nine captured profiles/Ages: 97,296 HTML pages, 99,662 output files, 87 offline editions and 850 artwork files. The file-budget headroom is only 338 below the configured 100,000 Paid Worker limit. Raw output is approximately 3.78 GB; shared client JS is 30.0 KiB gzipped. Prerendering took 46.0 seconds; peak RSS was approximately 2861 MiB.

The final checks passed 40 Node tests, 13 Python snapshot tests, 7 Python texture-decoder tests, type checking, every generated route/variant/native-fact destination, pack checksums and the Workers deployment dry run. Chrome 157.0.8103.52 verified all three games, VI native unlock names/links, persistent navigation, languages, offline deep links/search/artwork after a browser restart, independent pack removal, and keyboard/mobile behavior, with no runtime or hydration errors. Offline edition caches contain no article HTML.

The normal static preview runs at <http://127.0.0.1:4420/>. Public deployment was not performed. The optional full-tree local Workers dev check encountered the platform directory-watcher limit and was stopped; it is not recorded as a passed HTTP/header check. V's incomplete source-data coverage remains explicit and noindex.

## Deployment headroom implemented — 2026-11-13

The measured 338-file combined margin is insufficient for routine content growth. Production should use `BUILD_GAME=5|6|7` and independent Worker origins, reusing the one application and pipeline. The combined build remains available for development and parity verification. No workspace, package split or game-specific frontend copies are justified: deployment scope is the only independent boundary.

Selection runs before adapter loading and preserves every installed profile/Age and locale. Generated inputs, client/server outputs and reports are isolated by target. Each deployment retains useful article HTML plus all JSON offline editions. The matching Wrangler environments select `civilopedia-civ5`, `civilopedia-civ6` and `civilopedia-civ7`; the deployment command verifies the selected candidate before dry run or upload.

All four full builds passed. The split route union is exactly 97,295 routes; all nine inventories and 87 offline packs remain present. Catalog/chapter/artwork sizes and SHA-256 checksums match the combined candidate after normalizing release URL prefixes. Scoped Chrome tests install two profiles/Ages, restart offline, open deep links, search, remove one edition and retain the other. The combined three-game browser checks also pass. No public deployment occurred.

See [Cloudflare builds](cloudflare-builds.md) for the measured budgets, commands and origin boundaries. The original replacement-candidate measurements above are historical; the headroom table records the current artifacts.
