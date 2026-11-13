# Civilization V, VI, VII: extraction and product direction

Research date: 2026-11-06. Scope: installed macOS Steam builds, existing caches and saved-game availability, the current repository, and official web references. This is a research proposal; it does not import new production content, change game settings, load saves, or migrate the application.

## Recommendation

Keep Astro for static articles. Add Solid islands only for interactions that justify them. Build separate V, VI and VII extractors with a shared, versioned content contract. Present a ruleset selector plus dependency-aware DLC/mode filters. Start with verified VI Gathering Storm content, then V Brave New World, then VII across all three Ages. Use a small pnpm monorepo and reproducible local extraction/builds. A single Paid Worker is a reasonable initial deployment; separate Workers are an operational choice, not a requirement imposed by the game count.

## Evidence and limits

Steam manifest build IDs: V `4390913`, VI `15296837`, VII `25516395`. These identify the inspected installation, not a promise of identical data on other platforms or future patches.

Under `~/Library/Application Support/`, the inspected sources were:

| Game | Gameplay source | Localization source |
|---|---|---|
| V | `Sid Meier's Civilization 5/cache/Civ5DebugDatabase.db` | `cache/Localization-Merged.db` and per-package localization databases |
| VI | `Sid Meier's Civilization VI/Firaxis Games/Sid Meier's Civilization VI/Cache/DebugGameplay.sqlite` | Adjacent `DebugLocalization.sqlite` |
| VII | `Civilization VII/Debug/gameplay-copy.sqlite` | Adjacent `localization-copy.sqlite` |

Installed source is beneath Steam's `steamapps/common/Sid Meier's Civilization …`: V uses `Civilization V.app/Contents/Assets/Assets`, VI uses `Civ6.app/Contents/Assets`, VII uses `CivilizationVII.app/Contents/Resources`.

All database inspection was read-only. Save files exist for all three titles. Saves are useful fixtures for activating a configuration and comparing game output, but are not standalone multilingual encyclopedias. Existing caches reflect a previously loaded configuration, not every owned DLC combination. Loading another save may replace them. Archive consistent database backups, hashes, logs, build identity and selected settings before future capture sessions.

The VI log records Expansion1/Expansion2 and the major civilization/leader DLC components, including Leader Pass and Portugal. Its final target list differs from the list of enabled/available packages. Therefore “purchased,” “installed,” “enabled” and “actually applied to this game” must remain separate fields. Scenario and game-mode packages appearing in an enabled list do not prove their gameplay actions ran.

The existing site has 1,121 entries, 17 sections and 12 languages. Its `RULESET_STANDARD` snapshot includes optional content such as Caesar and Montezuma. It is not a clean no-DLC control. A true same-patch base-versus-full-DLC delta still requires a fresh base-only capture.

## Extraction and data structures

| Aspect | Civilization V | Civilization VI | Civilization VII |
|---|---|---|---|
| Static content | XML/SQL relational definitions; cached SQLite | XML/SQL plus component manifests; cached SQLite | XML/SQL and scoped module actions; debug SQLite |
| Entity identifiers | `Type`, with runtime numeric `ID` | Typed string keys such as `UnitType` | Typed string keys plus runtime lookup/hash indices |
| Encyclopedia composition | Lua category population and article handlers | `CivilopediaSections`, Pages, Queries, Layouts and chapter tables; Lua fact layouts | Similar Civilopedia table family, JS model, chapter-content queries and sidebar-panel definitions |
| Localization | `TXT_KEY_*`; XML `Language_*`; inspected merged DB also has `LocalizedText` | `LOC_*`; `LocalizedText(Language, Tag, …)` | `LOC_*`; `LocalizedText`; default English text and locale-specific `l10n` files |
| Rules variation | Base / Gods & Kings / Brave New World, packs and scenarios | Standard / Rise and Fall / Gathering Storm, packs, modes and scenarios | Ruleset, current Age, module dependencies/action criteria, packs and patch |
| UI | Lua/XML | Lua/XML | JS, HTML/CSS, engine custom components and newer Solid infrastructure |
| Art | DDS atlases, packed FPK assets | BLP textures/atlases; current extractor is reusable infrastructure | BLP assets and image/icon mappings; `fs://game/` needs resolution and conversion |

V requires a new category/article adapter: do not assume one database row equals one page. Its native Lua distinguishes units from Great People and uses building-class limits to distinguish buildings, world wonders and national wonders. Use stable `Type` identifiers rather than numeric IDs for published URLs.

VI is closest to completion. Retain the existing approach of recording ordered facts from native layout scripts. Add expansion-aware adapters, new sections, changed text selection and asset coverage. The importer currently refuses non-Standard imports. Its check that configuration contains exactly one Standard ruleset cannot establish the active ruleset once expansions are installed: the current configuration DB lists three available rulesets. Replace that assumption with capture metadata verified against applied components and gameplay markers.

VII reuses the conceptual VI pipeline, not its schema verbatim. For example, its page queries return fixed `PageID`, `Name`, `PageLayoutID` fields; VI specifies output-column mappings in query metadata. VII binds the current Age to queries. It also adds `CivilopediaPageLayoutChapterContentQueries` and `CivilopediaPageSidebarPanels`. `Constructibles`, progression trees and Age validity are different models from VI's buildings/technologies/civics. Preserve those distinctions.

For all three, separate static reference values from live-player modifiers, game-speed adjustments and engine-calculated text. Prefer a small adapter or captured engine output over silently guessing unavailable functions. Validate representative articles against the running game before publishing an extractor's output.

## 1. Languages: switching is not the extraction model

**No: V's language-setting location does not imply repeated manual switching for every export.**

The inspected V merged cache already contains 24,526 English rows and 12,637 rows each for German, Spanish, French and Italian. Loose installed XML contains those same five language families. Other `Language_*` tables exist but are empty; the `Languages` table lists only English. Thus neither menu selection nor table existence is an adequate coverage test.

Extract installed translation records directly, applying base/expansion/DLC overrides in their actual order. Audit required article keys per locale, preserve gender/plural information, and visibly distinguish fallback text. The unequal row totals do not by themselves quantify encyclopedia translation coverage. Additional languages absent from this installation may require obtaining their language resources through the distributor or another supported installation. Switching can be a resource-acquisition or verification step, but need not be repeated for each article or routine rebuild.

VII illustrates the opposite trap: its cache lists 12 languages, but contains 39,597 Simplified Chinese rows, 15,694 English rows, and only 28 rows for each other language. However, shipped `Base/modules/*/l10n/` and DLC `modules/l10n/` contain translations, including Traditional Chinese. Read those files using module `UpdateText` actions, locale attributes, replacement semantics and fallback priorities. Do not export the sparse cache as twelve “complete” languages.

VI's existing pipeline already reads all twelve languages together. The existing Caesar supplement also shows why localization coverage must be checked against gameplay content rather than assumed from a successful database export.

## 2. DLC content and checkbox design

The current VI expansion cache produces **1,776 page identities in 18 active sections**, compared with 1,121 in the site's Standard snapshot: **+655 net (+58.4%)**. This is a measured snapshot comparison, not an exact no-DLC versus every-mode comparison.

The inventory runs explicit pages and all page queries, applies page/group/section exclusions, requires membership in an existing section, then deduplicates `(section, page)` keys. All queries succeeded. Requiring section membership matters: 78 obsolete Leaders-section query results would otherwise inflate the count to 1,854. Leaders now appear within Civilizations. Counts and removed identities are recorded in `cross-game-research-counts.json`.

| Content group | Existing Standard | Current expansion cache |
|---|---:|---:|
| Civilizations plus Leaders sections combined | 42 | 129 |
| Units | 99 | 145 |
| Buildings | 50 | 83 |
| Wonders section, including its other page types | 49 | 92 |
| Technologies | 69 | 78 |
| Civics | 52 | 62 |
| Governors section | 0 | 57 |
| Historic Moments section | 0 | 151 |
| All page identities | 1,121 | 1,776 |

There are 699 added route identities and 44 removed identities, but these are not 699 newly introduced game objects: moves and introductory pages participate. Some former city-state entries disappear; several policies, beliefs and old Mars-project pages are absent. Existing articles can also change statistics, prerequisites, resource use, prose, links and layout without changing their IDs.

Rise and Fall adds systems including loyalty, governors and Great Ages; Gathering Storm adds environmental, power and diplomatic systems and changes existing mechanics. These are replacements and dependencies as well as additions. See the publisher's [Rise and Fall announcement](https://newsroom.2k.com/news/sid-meiers-civilizationr-vi-rise-and-fall-available-now) and [Gathering Storm product description](https://store.2k.com/game/buy-civilization-vi-gathering-storm).

Recommended product controls:

1. Choose game, then a mutually exclusive ruleset. V: Base / Gods & Kings / Brave New World. VI: Standard / Rise and Fall / Gathering Storm. VII: supported ruleset plus Age.
2. Use checkboxes for optional packs and modes, respecting requirements and incompatibilities. Offer “Base only,” “All owned” and verified presets.
3. Separate “show entries from these packs” from “use this gameplay configuration.” The first is a catalogue filter; the second must change existing article facts as well as visibility.
4. Show one resolved article by default, a compact source badge and an optional “Changes from…” view. Only changed values/prose need expansion.
5. Keep scenarios separate from normal-game presets. Map packs, cosmetics and unrelated scenarios may contribute zero normal encyclopedia pages.

Accurate arbitrary checkboxes require more than a `dlcId` on an entry. Track introduction, later overrides, dependencies, exclusions and action ordering. Use verified profile snapshots first; progressively add field-level variants and an offline dependency resolver. Do not generate all `2^N` combinations or reconstruct base values merely by hiding full-DLC entries. A merged cache has lost the superseded values.

## 3. VII asset reuse and Astro versus Solid

Firaxis publicly described its transition to Solid-JS/Vite and stable modding exports in its [UI modding update](https://steamcommunity.com/games/1295660/announcements/detail/688631746613215616). The inspected build still mixes systems: `screen-civilopedia.js` extends `Panel` and registers through `Controls.define`, while importing services from `core/ui-next`. Its Civilopedia is not simply a portable Solid application.

The installed Solid runtime's source map identifies version 1.9.5. The local `screen-frame.js` and `plot-tooltip.js` import it and use reactive primitives. The Civilopedia screen uses the legacy `Panel` and `Controls.define` path alongside newer focus and input services. The installed Civilopedia directory includes compiled JavaScript, CSS, a JavaScript module containing the HTML template, and source maps with embedded TypeScript and HTML. A scan of Base and DLC UI sources and 1,434 source maps found no Civilopedia-specific Solid implementation. The embedded sources confirm the same game component architecture as the compiled files.

Decoded local UI samples include the gold hover frame, white focus frame, circular portrait frame and corner filigree. The controller mappings identify PS4, PS5, Xbox and Switch layouts. The bevels, ornamental borders and clear focus indicators can evoke console menus from the sixth generation. The inspected filenames and code provide evidence of the shipped VII interface and its modern controller mappings. Decoded samples are in `artifacts/research/civ7-data-audit`.

High-value reuse:

- Table-driven page discovery, chapter ordering, localization keys, sidebar definitions and stable relationships.
- Icon metadata, resolved texture atlases, selected decorative assets, layout measurements and visual tokens.
- Pure portions of model/search/text logic, adapted into independently testable extraction functions.
- Build-specific source maps as investigation aids where present; do not assume they provide a complete development workspace.

The installed model and sidebars depend on `GameInfo`, `Database.query`, `Game.age`, `Locale`, `UI.getIconCSS`, `Network.supportsSSO`, `Search`, `Controls`, `Component`, engine focus/input/audio and `fs://game/` paths. These need replacements or explicit capture. A change of web framework supplies none of these APIs. Existing VI BLP tooling is a starting point, not proof that all VII assets decode unchanged. Keep proprietary engine source and fonts out of the published application; technical extractability is separate from redistribution permission.

**Retain Astro.** Static article HTML, language URLs, SEO and offline reading already fit it. [Astro's official Solid integration](https://docs.astro.build/en/guides/integrations-guide/solid-js/) supports rendering and hydrating Solid components inside Astro. Use it if a DLC comparison panel, linked filters or an interactive progression tree becomes sufficiently stateful. Matching Firaxis's implementation is not itself a migration benefit.

A full Solid/SolidStart move deserves reconsideration only after a prototype demonstrates a material advantage for a persistent multi-pane application. Compare initial JS, article rendering, navigation, accessibility, deep links, locale coverage and offline behavior. A client-only SPA may reduce HTML file count, but changes the rendering/product tradeoff; that saving does not follow merely from adopting Solid.

## 4. Page budgets, Workers and local builds

Count entries, localized HTML pages and total deployment files separately:

`HTML ≈ Σ(profile entry count × supported locales) + section/overview/system routes`

`deployment files = HTML + search/data chunks + artwork + CSS/JS + manifests + other output`

| Deployment scenario | Entry basis | Localized article files, before navigation/artwork |
|---|---:|---:|
| Existing VI Standard | 1,121 × 12 | 13,452 |
| Measured VI expansion profile | 1,776 × 12 | 21,312 |
| Both VI profiles on separate routes | 2,897 × 12 | 34,764 |
| V newest ruleset, provisional budget | 1,000–1,600 × 5 available language families | 5,000–8,000 |
| VII all-Age union, provisional budget | 1,000–1,800 × 12 | 12,000–21,600 |

The existing README reports 13,671 total HTML pages. Holding its routing convention constant, the measured VI expansion profile would produce about **21,543 HTML pages**, roughly **7,872 more**, before counting non-HTML assets. This is a projection, not a completed expansion build.

The V and VII ranges are deliberately broad capacity allowances, not measured DLC increments. V has no exported native page inventory yet. VII's current Antiquity cache yields 591 database-derived candidate pages before runtime SSO exclusions and any further UI duplicate handling. It cannot establish the all-Age total; changing the Age parameter alone does not reconstruct the other Age's loaded data. Capture Antiquity, Exploration and Modern separately, union stable identities, and keep variants where facts differ. Neither game has a clean base-only control in this research, so exact full-minus-base increments remain unknown.

For one newest profile per game, these allowances imply roughly 38,312–50,912 article files combined. Keeping VI Standard as an additional profile adds 13,452. More rulesets, historical patches or per-Age routes increase the budget further. Do not treat “three games” or “all DLC” as a fixed multiplication factor.

[Cloudflare currently documents](https://developers.cloudflare.com/workers/platform/limits/) 20,000 static asset files per Worker version on Free and 100,000 on Paid, with a 25 MiB per-file limit. Consequently:

- One Free Worker cannot hold even the measured full VI profile in twelve languages with one HTML file per entry.
- Three Free Workers, one per title, do not fix VI's individual limit.
- One Paid Worker is a plausible starting point for these projected totals, subject to the existing build verifier counting actual output.
- Three Workers can be useful for independent releases, rollbacks, domains and build ownership. They add deployment and cross-site search/offline coordination. Choose them for those benefits or measured limits, not preemptively.
- If multiple profiles approach 100,000 files, consider sharding by title/profile or rendering selected variants dynamically. Keep checkbox combinations out of the static route space. Moving images alone cannot solve a profile whose HTML already exceeds its limit.

Use one shared repository with pnpm workspaces, initially light on orchestration:

```text
apps/web/                  # Astro host, optionally built for one game at a time
packages/content-model/    # stable IDs, profiles, provenance, article blocks
packages/extract-civ5/     # Lua/category adapter and V localization
packages/extract-civ6/     # existing importer plus ruleset-aware capture
packages/extract-civ7/     # scoped modules, Age queries and JS adapters
packages/presentation/    # text rendering, search and optional Solid controls
data/{civ5,civ6,civ7}/     # normalized, versioned build inputs
```

Local extraction is appropriate because the licensed installations, caches and native tools are local. Local building is also feasible and independent of whether hosting uses one or three Workers. Preserve a clean-checkout build from normalized inputs, pinned Node/pnpm and a lockfile. Record hashes, locale coverage, applied components and schema versions. Do not require Steam, saves or game source in cloud CI. Retain CI validation even if local machines produce release artifacts; validate and deploy the exact same output without rebuilding between checks and upload. Measure full build time, peak memory and output bytes once expansion content is implemented rather than extrapolating solely from entry count.

## Implementation sequence and acceptance gates

1. **Snapshot provenance and shared schema.** Store game/build/ruleset/Age, enabled/applied packages, modes, source hashes and translation coverage. Separate entity identity from chapter/URL placement so moved leaders remain the same entity. Represent facts as structured blocks plus source and validity conditions, with game-specific extensions.
2. **VI expansion release.** Preserve today's Standard snapshot; capture a clean Standard-only control, Rise and Fall, and Gathering Storm with all applicable civilization packs and modes off. Add mode fixtures independently. Extend native Lua fact capture and artwork. Verify page inventories and representative changed units, governors, moments, power/resource costs and removed/replaced entries against the game.
3. **DLC comparison UX.** Ship verified profiles first, then filtering and concise article differences. Ensure changing settings updates names/prose/facts/links/search together. Publish supported combinations explicitly rather than implying unvalidated arbitrary combinations work.
4. **V pilot.** Implement Brave New World extraction and localization coverage first; add Base and Gods & Kings controls. Acquire missing language resources only when coverage evidence requires them.
5. **VII pilot.** Read module manifests and localization XML; capture all three Ages, resolve icon assets and replace the small set of engine-dependent text functions needed by Civilopedia. Verify both static chapter queries and sidebars, including online/offline SSO-dependent concepts.
6. **Deployment decision from real output.** Build the chosen profiles locally, run the existing tests/type checks and expanded build verifier, check offline download sizes, then choose one Paid deployment or independent title deployments. Namespace search and offline caches by game/profile/version; a saved DLC choice must not serve facts from another profile's cache.

No production import or framework migration was performed during this research. The principal unresolved measurements are clean no-DLC baselines, V's native page inventory, VII's other Age snapshots, and full-DLC native fact/translation/artwork verification.
