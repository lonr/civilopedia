# Solid verification

Current commands and release requirements are documented in [README.md](README.md) and [docs/cloudflare-builds.md](docs/cloudflare-builds.md).

Generated evidence lives under ignored `artifacts/solid/`:

- `build-report.json`: complete route, asset, offline pack and file-budget validation.
- `prerender-report.json`: render time, concurrency and peak RSS.
- `browser-report.json`: three-game interactive checks and offline browser restart/removal.
- `desktop.png`, `mobile.png`: visual review.

The source preserves native data/unit tests and Python snapshot/texture decoder tests.

## Dedicated accessibility review — 2026-11-28

Reviewed the combined release `34a16142c84959f3` in Chrome 158 on macOS. The review used keyboard walkthroughs in isolated browser sessions, visual inspection of screenshots, Chrome accessibility-tree inspection, and controlled network failures. It sampled the library, settings, and representative Civilization V, VI, and VII pages.

| Area | Observed behavior |
| --- | --- |
| Keyboard | The skip link was first and moved focus to the article heading. Settings received focus on Close, kept page controls out of its Tab loop, and restored focus to Settings on Escape. Mobile search focused its input and returned focus to its trigger when closed from the input. Successful navigation moved focus to the new heading. |
| Semantics | Chrome exposed the article title as H1, the article and facts section headings as H2/H3, and named controls for Game, Ruleset / Age, Language, Search articles, and Settings. The article DOM order was description, reference facts, then history. Search counts exposed a polite status and failures exposed an assertive alert. |
| Contrast and layout | Sampled minimum rendered contrast was 13.39:1 for the title, 13.60:1 for description text, 12.82:1 for the search placeholder, 8.11:1 for the current rail entry, and 5.74:1 for muted Settings text. The Settings icon and breadcrumb focus outline measured 9.58:1 and 9.73:1. Sampled phone and short landscape layouts had no page-wide horizontal scroll. A long German article heading wrapped within its container at 320 CSS px, and the same page had no horizontal scroll at 200% and 400% Chrome page zoom. The language samples included Polish, German, Simplified Chinese, and Japanese. |
| Loading, empty, error, and offline | A held article request set `aria-busy`. A query with no matches showed both a zero count and an empty message. A forced 503 exposed Retry, which loaded the destination and focused its heading. Settings on the library explained how to choose an edition to download. A saved edition opened fully offline. An unsaved language exposed an unavailable page and a retry alert. The browser suite separately passed its offline restart and recovery checks. |

Findings to reproduce:

1. At 390 × 640 on the Civ VI Gathering Storm Warrior article, open mobile search, type `zzzz-no-match`, then press Tab twice. Focus passes Close and lands on Eagle Warrior behind the search panel. Escape from the covered link leaves the panel open. This hides the focus indicator and makes the next keyboard action difficult to predict.
2. At 1280 × 1024 on the same article, it took 119 forward Tab presses from a fresh load to reach the first control inside the main landmark without taking the skip link. The skip link bypasses the rail, but it also bypasses the breadcrumb chapter and entry controls. Keyboard users who want those controls must cross the expanded rail or backtrack from the article heading.
3. Hold a chapter request and inspect the previous article while waiting. The main landmark becomes busy, but there is no visible loading message or dedicated loading announcement. Settings also changes its Online/Offline reading text without a live region.
4. At 320 CSS px, the era or ruleset name in the compact header truncates, including `Brave…` and `Gath…` in the sampled pages. The Polish Warrior title also breaks within the word `Wojownicy` beside its portrait. The full edition name is available in the opened selector.

VoiceOver was launched, but the macOS session did not return VoiceOver cursor or speech output. VoiceOver reading order, rotor navigation, and spoken announcements remain unverified. The browser-tree observations above record what Chrome exposed to assistive technology.

Generated keyboard traces, screenshots, and contrast samples are under `artifacts/solid/accessibility/`. The combined build, 71 Node tests, typecheck, and browser suite passed.

The follow-up adds a desktop skip link to the chapter controls and closes mobile search when focus moves to the surrounding page. Slow navigation now shows a loading status after 500 ms, and Settings exposes connection changes as a live status. At 320 CSS px, the header selectors can wrap onto separate rows while retaining their full values. The Polish Warrior title fits beside the smaller portrait on one line. The German article still reflows at 200% and 400% Chrome page zoom. The browser suite includes regression checks for these keyboard, loading, offline, and narrow-layout behaviors.

The combined follow-up build `c6f8ea7a5a49e43f` passed full static verification, the Chrome browser suite, 71 Node tests, and typechecking.

## Shared image optimization — 2026-11-15

All three canonical datasets now use schema 2 with lossy WebP quality 85, lossless alpha, original-PNG provenance and optional higher per-source quality overrides. Optimization runs at import time; site builds consume prepared inputs. Original PNGs were retained privately and used to regenerate images without decoding and recompressing prior lossy output.

Normalized artwork decreased from 148,825,252 to 31,110,620 bytes (79.1%). Decoded dimensions and alpha bytes were checked for all 863 source images; sprite geometry, profile content and locales were preserved. The combined output publishes 831 referenced images after deduplication.

Validation passed: 65 Node tests, 20 extraction tests (two optional-Pillow skips), 21 snapshot tests, typechecking, combined and all three scoped builds with complete static verification, split/combined parity, and Chrome navigation/artwork/offline-restart tests for all four targets. Inventories remain 97,295 routes and 87 offline editions. The combined artifact has 99,642 files and 358 files of headroom under the configured 100,000 limit.

Reports are under `artifacts/image-optimization/` and the matching `artifacts/solid/` target directories. No public deployment or dataset upload was performed. Normalized datasets and optimized images are now tracked in Git for direct remote-build input delivery.

## Verified Solid candidate — 2026-11-13

Release input digest: `53f99f7b635fe5c4`. The complete production-settings build passed with all nine captured profiles/Ages: 97,296 HTML pages, 99,662 output files, 87 offline editions and 850 artwork files. The file-budget headroom is only 338 below the configured 100,000 Paid Worker limit. Raw output is approximately 3.78 GB; shared client JS is 30.0 KiB gzipped. Prerendering took 46.0 seconds; peak RSS was approximately 2861 MiB.

The final checks passed 40 Node tests, 13 Python snapshot tests, 7 Python texture-decoder tests, type checking, every generated route/variant/native-fact destination, pack checksums and the Workers deployment dry run. Chrome 157.0.8103.52 verified all three games, VI native unlock names/links, persistent navigation, languages, offline deep links/search/artwork after a browser restart, independent pack removal, and keyboard/mobile behavior, with no runtime or hydration errors. Offline edition caches contain no article HTML.

The normal static preview runs at <http://127.0.0.1:4420/>. Public deployment was not performed. The optional full-tree local Workers dev check encountered the platform directory-watcher limit and was stopped; it is not recorded as a passed HTTP/header check. V's incomplete source-data coverage remains explicit and noindex.

## Deployment headroom verified — 2026-11-13

The new release measurements are in [Cloudflare builds](docs/cloudflare-builds.md#measured-headroom--2026-11-13). The combined candidate is now `3d41d46fb8b79879`; the historical Solid measurement above remains as the baseline.

- Full production builds and static verifiers passed for `BUILD_GAME=all`, `5`, `6` and `7`. Scoped file counts are 20,297 / 53,182 / 26,213, leaving 79,703 / 46,818 / 73,787 files under the Paid limit; the combined candidate remains 99,662 files.
- `pnpm verify:targets` passed: exact union of 97,295 routes, all nine profile/Age inventories, 87 editions, and equal catalog/chapter/artwork SHA-256 hashes and sizes. Target isolation checks reject other-game routes/data/media. Every locale has an offline pack.
- 42 Node tests, 7 Python extraction/texture-decoder tests, 13 Python snapshot tests and type checking passed. Target tests cover isolated directories and invalid selectors.
- Chrome 157.0.8103.52 passed combined and all three scoped previews. Checks include initial HTML, hydration, persistent navigation/search/history/languages, scoped game lists/404s, offline installation of two editions, browser restart without networking, deep links/search, independent removal, keyboard/mobile layout, and no runtime/hydration errors. The combined test retains cross-game removal and V artwork checks; scoped VI/VII also exercise removal across profiles/Ages. V's documented language fallback is allowed.
- Per-game and combined Workers dry runs passed. A negative verification with `BUILD_GAME=5 ASSET_FILE_LIMIT=20000` failed as expected at 20,297 files. No public deployment was attempted.

Evidence is isolated under `artifacts/solid/civ5/`, `civ6/`, `civ7/` and the combined `artifacts/solid/`: `build-report.json`, `build-timing.json`, `prerender-report.json`, `browser-report.json` and screenshots. `artifacts/solid/target-comparison.json` records cross-target preservation. Keep the selected `generated/` inventories and matching client artifact for release verification; server and generated files are build-only.

## V data integration candidate — 2026-11-13

The [V integration audit](docs/civ5-integration.md) records source coverage and the current release status. This November 13 candidate used `pilot` profile status, preview notices, noindex metadata and a dedicated `/civilization/5/*` noindex header rule. It was excluded from sitemaps even with `SITE_NOINDEX=0`.

- Preserved the 1,080 / 1,315 / 1,562 article inventories and all five locales per profile. English resolves all 3,859 / 4,838 / 5,757 required keys, including nested dependencies. Four Base-language sources are absent locally; each non-English locale still falls back for 3,493 / 3,190 / 3,016 keys. These gaps remain explicit.
- Compared 16,623 exported fields with verified captures and checked 1,775 numbered heading/body sections. All 19,785 localized V article pages contain composed prose; their 39,435 chapters have zero visible unresolved localization tokens or argument placeholders. All 11,275 localized portrait placements match source checksums.
- Resolved every recorded portrait request: 616 / 741 / 898. Verified lossless sprite crops against the 2,255 individual decoded portraits. The original screenshot-reviewed Caravan and Archaeologist PNG hashes are unchanged. The application publishes 31 profile-specific sheets using its existing sprite support.
- Passed 45 Node tests, 16 Python snapshot tests, 9 extraction/decoder tests in the Pillow extraction environment, and type checking. The system-Python extraction suite skips the two Pillow-dependent V tests; they were run explicitly in `artifacts/civ5-venv`.
- Production-settings scoped V build and complete static verifier passed: 20,028 HTML pages, 20,326 files, 15 offline packs, 31 sheets and 79,674 files free under the Paid limit. Combined production-settings build and verifier passed: 97,296 HTML pages, 99,691 files, 87 packs, 879 media files and 309 files free. Keep per-game origins as the production topology.

Chrome 157 passed scoped V and combined checks: all three V leader histories, technology sprites, French Caravan text, initial HTML, persistent navigation, keyboard/mobile layout, offline restart and independent removal. No runtime or hydration errors occurred. Representative leader/technology/French-unit screenshots were visually reviewed. Native indentation and a malformed shipped Robotics newline marker are normalized in V’s build-time text adapter. The shared renderer distinguishes explicit list markers from paragraph breaks; Engineering quote checks guard against stray bullets.

The full private source audit is `artifacts/research/civ5-coverage.json`; emitted page audits and build evidence are in `artifacts/solid/civ5/` and `artifacts/solid/`. Complete five-language text coverage and matched live native-panel/grammar/expanded-artwork review remain acceptance requirements. No public deployment was performed.

## French V Base language pack — 2026-11-13

Steam language switching supplied 44 French Base XML files. The stable capture `artifacts/snapshots/civ5-french-2026-11-13-01` contains 12,405 French Base rows on build 4390913. `artifacts/localization/civ5-fr_FR-2026-11-13-01` preserves those rows, their gender/plurality, the source XML and checksums. All cached rows match XML after outer whitespace trimming; the English Base rows match all three original gameplay captures exactly.

The exporter now accepts repeatable `--base-localization` archives, verifies build and English Base compatibility, and fills only missing keys. Existing profile/DLC overrides take precedence. Independent source checks confirm 3,493 / 3,190 / 3,016 French Base rows added and 366 / 1,648 / 2,741 required profile rows retained. French resolves all 3,859 / 4,838 / 5,757 required keys, including nested dependencies, with **zero missing keys and zero English fallback** in every V profile. All three inventories, exported gameplay fields, artwork/image checksums and the other four locale dictionaries are unchanged.

The source audit (including all sprite crops), 45 Node tests, 19 Python snapshot tests, 9 extraction tests and type checking passed. Production-settings V and combined builds passed their complete static verifiers; file counts remain 20,326 and 99,691. The page audit checks all 19,785 V article variants and now explicitly rejects fallback in a locale whose source audit is complete. Remaining fallback pages decreased from 15,612 to 11,709, all in German, Italian and Spanish. V remains a preview and noindex while these three Base packs and full native-panel acceptance are outstanding.

Current normalized candidates and artwork reports are `artifacts/candidates/civ5-<profile>-french-01` and `artifacts/research/civ5-<profile>-artwork-french-01`. See the updated [coverage audit](docs/civ5-integration.md) for the capture workflow. Scoped and combined Chrome checks passed French Warrior names and numbered Washington histories in all three profiles without fallback notices, with no runtime or hydration errors. A separate French BNW edition survived browser restart offline, displayed Guerrier with its portrait, and found/opened Colon through localized search; evidence is `artifacts/solid/civ5/french-offline-report.json`. The French Washington screenshot was visually reviewed. Archived French resources are independent of future Steam language changes.

## German V Base language pack — 2026-11-13

The verified capture `artifacts/snapshots/civ5-german-2026-11-13-01` and independent archive `artifacts/localization/civ5-de_DE-2026-11-13-01` preserve 12,405 German Base rows and 44 installed XML files on Steam build 4390913. All cached rows match XML after outer whitespace trimming; gender/plurality and the original English Base compatibility checks pass. Steam removed the installed French Base files during the switch. Reusing the French archive preserves all French dictionaries byte-for-byte.

German now resolves all 3,859 / 4,838 / 5,757 audited keys across Base / Gods & Kings / Brave New World, with zero missing keys and zero English fallback. The source audit independently verifies the new Base rows and retained profile/DLC replacements for both supplemental languages. Inventories, gameplay fields, portraits, sprite sheets, and English/French/Spanish/Italian dictionaries are unchanged. Only Italian and Spanish still require Base language packs; full native-panel acceptance remains open and V stays preview/noindex.

The source/sprite audit, 45 Node tests, 19 snapshot tests, 9 extraction tests and type checking passed. Production-settings scoped V and combined builds passed their full static verifiers; file counts remain 20,326 and 99,691 (309 files free for the combined artifact). All 19,785 emitted V article variants pass the page audit. Remaining fallback pages decreased to 7,806, entirely in Italian and Spanish. Scoped and combined Chrome checks cover German and preserved French names and numbered histories in all three profiles without fallback notices, retaining cross-game offline isolation. A German BNW edition survives browser restart offline with Krieger, localized search/opening of Siedler and decoded artwork (`artifacts/solid/civ5/german-offline-report.json`). No runtime/hydration errors occurred, and the German Washington screenshot was visually reviewed.

Current normalized candidates and artwork reports are `artifacts/candidates/civ5-<profile>-german-01` and `artifacts/research/civ5-<profile>-artwork-german-01`; both archived Base languages are required when reproducing them. All raw language sources remain private and can survive another Steam language change.

## Italian V Base language pack — 2026-11-13

The stable capture `artifacts/snapshots/civ5-italian-2026-11-13-01` and archive `artifacts/localization/civ5-it_IT-2026-11-13-01` preserve 12,404 Italian Base rows and 44 XML files on Steam build 4390913. XML/cache text agrees after outer whitespace trimming; gender, plurality and English Base compatibility checks pass. Reusing the archived French and German packs preserves their dictionaries after Steam removes the installed files.

Italian resolves all 3,859 / 4,838 / 5,757 audited keys across Base / Gods & Kings / Brave New World with zero missing keys and zero English fallback. The independent source audit checks the supplemental rows against the archive and preserves captured profile/DLC overrides. All inventories, gameplay fields, artwork records and English/French/German/Spanish dictionaries are unchanged. Only Spanish still requires its Base language pack; V remains preview/noindex with native-panel acceptance still open.

The source audit and sprite comparisons, 45 Node tests, 19 snapshot tests, 9 extraction tests and type checking passed. Production-settings scoped V and combined builds pass their complete static verifiers, and the page audit passes all 19,785 localized V article variants; remaining fallback pages are 3,903, entirely Spanish. File counts remain 20,326 scoped and 99,691 combined (309 files free), with all 87 combined offline editions preserved. The scoped artifact still contains 31 sprite sheets and 15 offline editions.

Scoped and combined Chrome checks pass Italian, French and German names and numbered histories in all three profiles without English fallback. A separate Italian BNW edition survives browser restart offline with Guerriero, localized search/opening of Colono and decoded artwork (`artifacts/solid/civ5/italian-offline-report.json`). The Italian Washington screenshot was visually reviewed, and no runtime or hydration errors occurred.

Current normalized candidates and artwork reports are `artifacts/candidates/civ5-<profile>-italian-01` and `artifacts/research/civ5-<profile>-artwork-italian-01`; reproduce them with all three archived Base language packs. These private archives are safe to retain through the final Steam language switch.

## Five-language V text coverage completed — 2026-11-13

The final Steam pack is preserved in `artifacts/snapshots/civ5-spanish-2026-11-13-01` and `artifacts/localization/civ5-es_ES-2026-11-13-01`: 12,404 Spanish Base rows and 44 XML files, with matching cache/XML text after outer whitespace trimming, exact grammar metadata, and matching Steam build 4390913 / original English Base records. French, German and Italian archives remain independently verified after their installed files are removed by Steam.

All five supported Mac languages now resolve every audited key in all three profiles: 3,859 Base, 4,838 Gods & Kings and 5,757 Brave New World, each with **zero missing keys, zero unavailable keys and zero English fallback**. The source audit reports `fiveLocaleTextComplete: true` and `requestedArtworkComplete: true`. It still reports `nativePanelAndVisualReviewComplete: false` and `publishable: false`; V keeps its preview status, noindex metadata/header rule and sitemap exclusion.

Adding Spanish preserves all three inventories, gameplay fields, portrait/sprite checksums and the other four locale dictionaries exactly. The independent source audit and sprite crop verification passed, along with 45 Node tests, 19 snapshot tests, 9 extraction tests and type checking. Production-settings scoped V and combined builds pass their complete static verifiers: 20,326 and 99,691 files respectively (309 combined files free), with every profile and offline edition retained. All 19,785 localized V articles, 39,435 chapters and 11,275 portrait placements pass the emitted-page audit; **fallback pages and unresolved tokens are both zero**. The V artifact retains 20,326 files, 31 sprite sheets and 15 offline editions.

Scoped and combined Chrome checks pass Spanish and all previously captured languages across all three V profiles without fallback notices, including cross-game offline isolation. A separate Spanish BNW edition survives browser restart offline with Guerrero, localized search/opening of Colono and decoded portrait artwork (`artifacts/solid/civ5/spanish-offline-report.json`). The Spanish Washington screenshot was visually reviewed; no runtime or hydration errors occurred.

The current candidates and artwork reports are `artifacts/candidates/civ5-<profile>-five-languages-01` and `artifacts/research/civ5-<profile>-artwork-five-languages-01`. Reproduce them using all four archived Base language packs. No further Steam language switches or game sessions are needed to collect this locale scope; archived sources survive switching back to any preferred Steam language. Full matched native-panel/grammar/expanded-artwork acceptance remains a separate open review.

## V native sidebar panels — 2026-11-13

The screenshot comparison exposed a gap outside the earlier text-key audit: the V adapter displayed a small generic field list and did not export the shipped article handlers' sidebar controls. V now executes each profile's native `SelectArticle` functions in static/menu context and records visible panels, scalar text, dynamic captions and linked entries in the order of its shipped XML. Generic reference-field boxes are replaced by these panels. Leader dates and titles move into their native sidebar positions.

The native replay audit (`tools/audit-civ5-panels.py`) matches all 3,912 non-introduction articles: 1,066 / 1,300 / 1,546 per profile. It verifies 2,143 / 2,597 / 3,039 panels (7,779 total) and 6,290 linked entries. Independent SQL checks cover all 105 resource articles. Gems matches the supplied screenshot in every profile: +3 Gold; Jungle, Grassland, Plains, Desert, Tundra and Hill; Mine. Terrain/feature/improvement links retain visible localized names and native artwork. The change also captures unit combat/cost/requirements/upgrades, technology prerequisites/unlocks, building yields/costs/maintenance/specialists, policy requirements and civilization uniques.

Artwork now resolves all 2,398 requests: 2,255 original article portraits, five additional sidebar portrait references and 138 inline glyph requests. Font glyphs use the captured `IconFontMapping`, shipped GGXML bounds, 2-pixel packed font tiles and the explicit shared/expansion font texture overlay. Legacy icon aliases are recorded. The native Gold coin is rendered on Gems rather than a generic fallback. Only 33 sprite sheets are published; source fonts, GGXML and DDS remain private. All decoded images and sheet crops pass checksum/pixel comparisons.

The expanded localization inventory resolves 3,972 / 4,966 / 5,913 keys in every supported language without fallback. Source identifiers, names, gameplay fields, original portrait requests and profile inventories are preserved. All 19,785 localized article variants pass the page audit: 38,775 prose chapters, 38,895 native sidebar panel placements, zero unresolved tokens and zero fallback pages. There are fewer prose chapters because leader dates/titles now appear once in their proper sidebar positions.

Passed 46 Node tests, 21 snapshot tests, 9 extraction tests, type checking, native handler replay, independent resource SQL audit and complete production-settings static verification. Scoped V has 20,328 files, 33 sheets and 15 offline editions. The combined artifact has 99,693 files, 881 media files and 87 editions, leaving 307 files under the configured Paid limit. V remains a preview and noindex; matched live-player/grammar/expanded-artwork acceptance is still open. Static/menu reference values do not simulate active-player modifiers.

Scoped and combined Chrome checks pass Gems’ native panels in all three profiles, six named terrain/feature links, Mine navigation and reciprocal resource entries. These panels and relationship links work after an offline browser restart; sprite and glyph artwork decodes from the installed edition. All five language checks and cross-game independent edition removal pass with no runtime or hydration errors. The full-page Gems screenshot was visually compared with the supplied reference.

The current candidates are `artifacts/candidates/civ5-<profile>-native-panels-03`. Matching artwork is `artifacts/research/civ5-base-artwork-native-panels-03` and `artifacts/research/civ5-<gods-and-kings|brave-new-world>-artwork-native-panels-02`. Native replay evidence is `artifacts/research/civ5-native-panels.json`; the screenshot is `artifacts/solid/civ5/civ5-gems-native-panels.png`.

## V native link markup — 2026-11-13

Calendar’s “Worker Actions Allowed” label contained the shipped `[LINK=IMPROVEMENT_PLANTATION]` and closing link wrapper. V’s build-time localizer now removes native link wrappers while preserving the translated label; the existing structured worker-action link still opens Plantation. Source dictionaries and gameplay values are unchanged.

Passed 47 Node tests, 21 snapshot tests, 9 extraction tests and type checking. Scoped V and combined production-settings builds pass their complete static verifiers. The V page audit now rejects native link wrappers in rendered article content and passes all 19,785 localized article variants. Scoped and combined Chrome checks verify “Construct a Plantation” and navigation in Base, Gods & Kings and Brave New World, along with the existing language and offline restart checks; no runtime or hydration errors occurred. V remains preview/noindex.
