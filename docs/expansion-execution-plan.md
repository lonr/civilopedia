# Civilopedia expansion plan

Updated 2026-11-07. This replaces the original execution tracker. The [cross-game research](cross-game-research.md) preserves the original findings, and the [snapshot workflow](snapshot-workflow.md) records the capture commands and evidence.

Publication is on hold while local Civilopedia refinement continues.

**Frontend direction updated 2026-11-13:** the [Solid replacement plan](solid-production-migration.md) replaces the Astro implementation in place. No legacy URL or offline-download compatibility is required. All captured article variants and native data audits are retained. The records below describe the historical extraction and Astro validation baseline.

## Current progress

| Area | Verified so far | Remaining |
|---|---|---|
| Baseline and capture | Preserved the existing checkout and 1,121-entry website dataset. Added checksummed SQLite capture, log evidence, inventories, and field comparisons. | Declare the exact package and mode settings in release metadata. Current capture manifests still mark modes and scenarios as unknown. |
| Civilization VI content | Captured four same-build profiles. The importer replays DLC localization in log order and exports native Civilopedia facts, governors, promotions, moments, and artwork. | Retain the documented capture and formatter limitations in the release notes. |
| Civilization VI build | The normal Astro build renders all three presets from checksummed local inputs. Verified switch destinations, assets, search catalogs, and 36 offline manifests. Chrome passed full English Standard and Gathering Storm downloads, offline search after restart, and an upgrade from the earlier Standard build. | Continue reviewing local reading, search, and preset behavior. |
| Civilization V | Ran the shipped Lua for Base, Gods & Kings, and Brave New World. Measured 1,080, 1,315, and 1,562 articles respectively and matched two Brave New World articles and portraits in game. | Resolve localization gaps and extend native article composition before site integration. |
| Civilization VII | Ran the shipped model on all three Age captures, checked one in-game unit per Age and decoded all 678 exported portrait references. Measured 1,215 distinct articles with SSO and audited text in 12 locales. | Review the integrated preview before a public release decision. |

The VI profiles were captured on Steam build 15296837.

| Profile | Articles | Net change from clean Standard | Audited text keys per locale |
|---|---:|---:|---:|
| Clean Standard | 1,115 | — | 5,295 |
| Rise and Fall alone | 1,405 | +290 | 6,431 |
| Gathering Storm alone | 1,545 | +430 | 7,042 |
| Gathering Storm with applicable official packs | 1,776 | +661 | 9,017 |

All listed keys resolve in each of the 12 exported locales. This audit covers referenced keys. The debug localization file can predate gameplay loading, so expansion exports depend on replaying the applicable DLC text actions. In-game checks covered representative governor, Historic Moment, power, and unit upkeep values. The release retains the reviewed option A artwork for Globalization, Social Media, China, and Mongolia. The paired images depict the same symbols with differences in scale or edge treatment. The exact in-game atlas priority remains unverified. Hero Relic and Lifespan specify 22px atlas cells, but their extracted textures measure 20×20 and 18×18. Neither glyph is referenced by the rendered presets, so the candidate leaves both unmapped.

Gathering Storm with official packs adds 231 articles over Gathering Storm alone and changes exported fields on 156 shared articles. Compared with clean Standard, the full profile adds 703 routes and removes 42, with 19 matched entity moves and 521 matched articles with changed exported fields. The comparison includes layout and link changes. Individual pack attribution requires separate captures.

The combined local preview contains **52,228 HTML files, 52,615 total files, and 2.03 GiB**. Its largest file is 961,672 bytes. It assembles three staged builds. It has yet to run through the main build and release pipeline. [Local preview](http://127.0.0.1:4395/) · [Build report](../artifacts/previews/civ6-combined-local-01/build-report.json)

The integrated Astro preview builds **52,299 generated HTML pages, 52,710 total files, and 2.18 GiB** with SEO enabled against a test origin and preview indexing disabled. The largest asset is 961,672 bytes. One local run took 57 seconds and reported a maximum resident set size of about 807 MiB. A separate build without the installed profiles verified the existing 1,121-entry fallback. [Integrated preview](http://127.0.0.1:4396/) · [Build instructions](../README.md#building-the-three-civilization-vi-presets)

Clean Standard excludes Aztec, Julius Caesar, Montezuma, Tlachtli, Huey Teocalli, and Eagle Warrior. All six old paths remain reachable in all 12 languages with a coverage notice and a link to the equivalent Gathering Storm article. Julius Caesar and Montezuma moved from the Leaders section to Civilizations. These notices stay outside the clean Standard catalog and sitemap.

## Revised plan

- **Release VI first through the existing Astro project.** Build clean Standard, Rise and Fall, and Gathering Storm with official packs as the initial three named presets. Keep Gathering Storm alone as a comparison fixture. Move profile routing and offline behavior out of the preview assembly and into the normal build.
- **Use a small content contract now.** Keep stable entity identity separate from article placement. Record build, ruleset, applied packages, capture evidence, locale coverage, and asset provenance per profile. Keep existing VI article and fact structures where they work. Extract shared packages after the V pilot exposes the real common boundary.
- **Defer arbitrary pack and mode combinations.** Start with a concise comparison between known profiles. Add optional controls once individual pack and mode captures establish dependencies and overrides. Keep the original sequence of V after the VI release candidate and VII after the V pilot. Revisit Solid only for a concrete interaction that warrants a measured prototype.
- **Use the measured build for hosting decisions.** One Workers Paid deployment is the initial candidate for the three VI presets, subject to the production build and account choice. The production-settings build exceeds the 20,000 Free limit and leaves 47,290 files below the 100,000 Paid limit. The official-pack Gathering Storm preview alone has 21,857 files, so assigning VI its own Free Worker would still exceed its limit. Reassess splitting once V and VII have measured builds or a separate release boundary is needed. [Cloudflare Static Assets limits](https://developers.cloudflare.com/workers/platform/limits/#static-assets)

## Next actions and acceptance gates

| Order | Action | Acceptance gate |
|---|---|---|
| 1 | Add a versioned VI profile registry and import the three reviewed candidate datasets through the normal build. Separate stable entity keys from route placement, retain reproducible provenance, and keep raw caches, logs, and extracted intermediates private. | A fresh checkout with the approved normalized inputs can build the presets without the installed games or the private preview directories. Each profile validates against its manifest and audited inventory. |
| 2 | Make Astro routes, rule and language switching, search catalogs, and artwork read the active profile. Compare the existing 1,121-entry website inventory with clean Standard and explicitly account for legacy URLs. | Tests cover a shared article, a moved leader, an absent article, a language change, and a legacy URL. Every selector destination and rendered asset reference exists, and search stays within the selected profile and locale. |
| 3 | Integrate profile-aware offline downloads and run a real browser test. Include migration of existing Standard saves, cancellation and retry, and cache separation across release versions. | Download two rulesets in the same language. Go offline, navigate and search both, restart the browser, then remove one download and confirm the other still works. Check upgrade behavior for an existing Standard download. |
| 4 | Prepare and validate the VI release candidate. Review the four remaining atlas choices and the two glyph cases, then measure the actual production output and record build duration, peak memory, and rollback steps. | A production build passes type, route, asset, localization, and offline checks. Its file count and largest asset fit the chosen budget. The current build is recoverable before any production release. |
| 5 | Pilot Civilization V with Brave New World. Extract native Lua page organization, stable identifiers, prose, facts, five available language families, and representative DDS or FPK artwork. | Produce a measured native inventory and representative in-game article matches. Then capture Base and Gods & Kings to measure their differences. |
| 6 | Build Civilization VII’s adapter from separate Age captures. Resolve module load order, shipped translations, runtime exclusions, and native artwork and sidebar references. | Verify Antiquity, Exploration, and Modern individually, then measure the combined inventory with stable identities and Age-specific variants. |

Actions 1 through 3 are verified locally. Chrome downloaded 1,238 files for Standard and 2,080 for Gathering Storm in English. The checks covered cancellation, an HTTP failure, retry, rejection of a page from the wrong release, replacement of a legacy Standard pack, search after a browser restart with networking disabled, and independent removal. The earlier Standard pack retained its own search catalog after the new service worker activated. The build verifier checked all 36 offline manifests, including page and catalog checksums. [Offline preview](http://127.0.0.1:4398/)

Action 4 passed locally with the production canonical origin `https://civilopedia.app` and indexing enabled. CI and HTTP smoke checks verified 52,299 generated pages, 25 sitemaps, all 36 search catalogs and offline manifests, and 52,710 output files. The build took 49.7 seconds, and the full CI run took 85.8 seconds with about 1.54 GiB maximum resident memory. The largest asset was 961,672 bytes. Wrangler's deployment dry run passed. The full HTTP smoke ran in Astro preview, and a representative set of cache headers and the custom 404 passed under local Wrangler. [Release candidate](http://127.0.0.1:4400/) · [Build report](../artifacts/releases/civ6-rc.0E9GzA/artifacts/build-report.json)

Cloudflare showed version `5f71b035-64e9-48c1-af3e-ff1f34e93ba9` at 100% of traffic on 2026-11-06. Wrangler resolved that version, and the separate pre-expansion source snapshot passed checksum verification. Recheck the active version immediately before a release. If the public smoke fails after a deployment, restore the recorded version using the [rollback procedure](cloudflare-builds.md#publishing-the-three-preset-release).

Action 5 passed the local pilot gate. On Steam build 4390913, the observed Base-to-Brave New World comparison added 513 routes and removed 31. The expansion states were verified against gameplay markers. The controls retain the other packs active in those sessions. The five language families have uneven coverage, and the pilot exports static facts and text fields. [Civilization V pilot](snapshot-workflow.md#civilization-v-native-pilot)

Action 6 passed the local extraction and representative comparison gate on Steam build 25516395. The native model yields 590 Antiquity, 702 Exploration, and 753 Modern articles with SSO. The combined inventory contains 1,215 distinct articles, including 371 present in all three Ages. Without SSO the combined count is 1,211. The export keeps per-Age content and translations. In-game screenshots verified the visible text, portraits and unit facts for Warrior, Alim and tier 2 Abambowa. All 678 exported portrait references resolve to decoded PNGs. The opt-in Astro preview renders the exported unit, civilization, building and resource sidebar content. [Civilization VII pilot](snapshot-workflow.md#civilization-vii-age-pilot)

The local Civilization VII preview adds 24,576 HTML routes across three Ages and 12 languages. The combined VI and VII build passed verification with 76,875 HTML routes, 25 sitemaps and 77,964 total files. The preview uses the SSO-enabled inventory and opts out of indexing. [Preview workflow](snapshot-workflow.md#civilization-vii-site-preview)

The isolated combined release candidate reproduced those counts using only the approved bundles for all three VI presets and the VII Legends inventory. The candidate passed the build verifier, the VI HTTP smoke, the VII headless Chrome smoke, and the Wrangler dry run. The verifier checked the 36 VI offline manifests and their checksums. VII remains an opt-in preview. [Build report](../artifacts/releases/civ7-combined/build-report.json) · [Browser report](../artifacts/releases/civ7-combined/browser-report.json)
