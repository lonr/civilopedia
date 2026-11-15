# Native Civilopedia UI implementation

Historical record of the retired Astro interface. The Solid application uses
custom interface styling; its 48 obsolete VI interface textures and `chrome`
mappings were removed on 2026-11-15. The publisher no longer generates these
textures, state crops or interface CSS. See [current artwork management](game-assets.md).

This implementation uses the installed game's artwork and measurements, with independent Astro, CSS, and TypeScript code. No HDCivilopedia source or prepared images were copied.

## Composition

- `PageShell.astro`: native window-title frame, centered title, icon-only chapter ledge, search toolbar and settings menu.
- `EntryRail.astro`: 250px list with brown grid-button rows and static option-frame group headings.
- Article route: independent scroll surface, native title and topic headers, translucent page/statistics frames, 256px atlas portrait inside the map frame, compass and divider footer.
- Chapter and overview routes: the same list/reading-canvas hierarchy.
- `global.css`: source-pixel border slices, sprite offsets, parchment tiling, burgundy backing, native typography and responsive layout.

## Artwork

`prepare_ui.py` publishes 89 selected, content-addressed PNGs, including icon atlases, native chrome, and lossless button/quote/search state crops. It preserves source PNG resolution and alpha. Crop generation uses Python's standard library and the existing extraction encoder; no image converter is required.

Native grid definitions sometimes split a texture into exactly equal halves. CSS border-image needs a nonzero center sample to stretch an edge, so the web implementation reserves one source pixel on either side of the center while retaining the native displayed corner dimensions. This avoids missing panel edges and headings.

Chapter buttons use 51px sprite steps; normal is row zero, hover row one, and pressed row two. The chapter links have no active selection state. Entry buttons use the corresponding 24px crops. These interaction mappings are implementation choices based on the native artwork; XML specifies the sheet increment, rather than naming every state row.

Font stacks prefer locally installed Myriad Pro for body text and Minion Pro for headings. Generic UI/system families come next, followed by platform and language-appropriate fallbacks. East Asian pages retain sans-serif headings. No font files are downloaded or bundled, and there are no `@font-face` rules.

## Behavior

- Search lazily loads the current locale's existing catalog and uses the tested name-search index. Exact, prefix, then substring matches retain their established ranking. Results include chapter icons and names.
- Arrow keys select results; Enter opens the selection; Escape or outside focus dismisses the list. A pending fetch cannot reopen a dismissed list. Failed loads have a retry action. `/` focuses search outside editable controls.
- Chapter links use ordinary anchor navigation. The current chapter is not marked, and the app does not change or restore the strip's horizontal position.
- Group headings and their entries are always visible. The app does not save group state, move the contents rail into an overlay, reveal the current entry by changing rail scroll position, or restore rail scroll positions.
- The toolbar has no in-app visit-history bar or navigation arrows. Browser history is left to the browser, and the app does not write visit trails or article positions to `history.state`.
- Narrow screens keep the entry index in normal document flow and use document scrolling instead of desktop independent panes. Desktop tooltips are replaced by accessible names and native link titles on the horizontally scrollable mobile chapter strip.

## Verification and limits

Node tests exercise the actual search initialization with Happy DOM: search ranking, keyboard opening, dismissal during loading, and error recovery. Pixel tests compare every exported state crop with the decoded original sheet. Happy DOM does not verify layout or rendering.

The implementation follows native geometry but is not a pixel-perfect claim. It adapts window size to the viewport, exposes website settings, preserves the optional dark appearance, and uses the current normalized article layouts. Browser inspection subsequently succeeded; desktop interactions and a 390×844 mobile viewport were checked. See the dated verification entries below for scope. Earlier entries record intermediate implementation states.

## Chapter ledge correction (2026-10-29)

The decorative ledge is now separate from its horizontally scrolling navigation. Its 61px frame uses source slices 194×18 mapped to displayed corners 52×26. A 639×27 fill is centered above the frame at y=17, tiled at its native 259×27 resolution. The fill width clamps on narrow viewports to avoid covering the end caps. Controls form the top layer.

The raw ledge has attenuated RGB in its translucent fade (for example RGBA 48,31,21,127). Publishing those pixels directly as straight-alpha PNG darkens the fade again. The asset publisher unpremultiplies this identified texture only, preserves alpha and all opaque pixels, and keeps the original under `Controls_TabLedge2_Source`. The converted pixel is 96,62,42,127. Other extracted textures are unchanged. Conversion provenance is recorded in `docs/audits/civ6/ui-art-report.json`.

## Ledge box-model correction (2026-10-29)

Pseudo-elements are not selected by the global `* { box-sizing: border-box }` rule. The earlier 61px content height plus 26px top/bottom borders therefore produced a 113px outer frame. The frame now explicitly uses `content-box`, a 27px content height, and 17px vertical borders, giving a 61px outer height. Desktop source slices and displayed borders are 17px vertically and 194px horizontally, with repeating edges as tested by the user.

The opaque `::after` fill has no border. Its former fixed 639px width was insufficient when the ledge grew wider. Shared cap-width and border-height variables now align its left/right insets and top with the frame's content area, covering the entire center. At 1028px the fill is 640px wide; it grows with the ledge. Narrow screens reduce the displayed caps to 52px to leave room for the center. The artwork and alpha conversion are unchanged.

## User-proposed single-layer ledge

The current implementation follows the user's tested CSS: unitless cap/border/fill values of 40/17/27 drive both source slices and displayed lengths. `::before` uses `content-box`, `fill round` border-image tiling, and a centered, horizontally tiled wood background clipped to its content box. The separate `::after` layer is removed. The cap stays 40 at mobile widths; the previous 52px override is removed. The frame remains 61px tall within the existing 68px navigation area. Existing source artwork and alpha conversion are unchanged.

## Screenshot-based corrections (2026-10-29)

Browser access and native game screenshots were available for this pass. Live comparison with the supplied screenshot replaced the earlier unverified-layout limitation.

- `native-window.css` preserves the native 1024×765 desktop canvas and scales it uniformly to the available viewport. Mobile layouts below 761px remain document-based. The title, chapter bar, and search row occupy separate grid rows; the window texture sits behind the content instead of adding a 55px layout border and blue footer.
- FrontPage entries render the 738×295 chapter map and localized Civilopedia title, instead of the ordinary article banner. The common game title key is now included in compact dictionaries.
- The sidebar's tiled 16px banner was removed. Group headers combine the native brown backing and option-frame overlay; the left index and right reading area have independent scrollbars.
- Native page-group SortIndex values are preserved in the snapshot/importer. The list, category groups, and adjacent-entry navigation use this order. Unvisited groups start collapsed; the current entry's group opens automatically. Versioned session keys avoid treating previously auto-expanded groups as intentional saved choices.
- The footer compass/divider receive a dark tint matching the game. The minimum article frame height follows the native 660px frame plus its 18px top offset. New browser history entries start the article at the top. Desktop article offsets are saved in history.state for reload and browser Back/Forward; BFCache returns retain their live position. Compact layouts leave document scrolling to the browser.

The live browser verified group expansion/collapse, keyboard name-search selection and navigation to Warrior, the portrait/statistics article layout, and a 390×844 mobile viewport (collapsed index, no horizontal page overflow). This describes the earlier implementation; the group controls and history strip have since been removed. The temporary viewport override was reset. Final screenshot: `artifacts/previews/native-intro.jpg` (local, excluded from deployment).

## Window optical centering and blue-gutter coverage

Kept the 55px source slices and displayed border dimensions. The original texture's alpha bounds are biased roughly 1px left, so the decorative pseudo-element receives a 1px horizontal translation. Equal 6px content gutters replace the previous 8px gutters, covering the pale-blue interior pixels while leaving the visible frame margins balanced. The same gutter variable applies on mobile. The source PNG remains unchanged. The skip link is positioned within the transformed window and remains hidden until keyboard focus, preventing its negative fixed offset from appearing above a vertically centered window.

## Bottom edge and corners

The lower content gutter is 6px, matching the horizontal gutters and covering the remaining pale-blue strip above the native bottom border. Both outer bottom corners use a 14px radius; the content uses an 8px radius derived from the outer radius minus the content gutter. The frame artwork and content are explicitly clipped to these curves, since a CSS border image does not follow border-radius by itself. Top corners and frame source slices are unchanged. The same rules apply on mobile. Production build passed; browser inspection confirmed the computed radii and lower edge. Close-up: `artifacts/previews/bottom-corners.jpg`.

## Settings gear and footer color handling

The upper-right control now opens the existing settings panel. Its icon is
`CityPanel_ActionProduction` from `UI_HUD.blp`, used by `ChangeProductionCheck`
in `Base/Assets/UI/Panels/CityPanel.xml:166`. The texture is 32×64: the first
32px state is unselected and the second is selected. Both are preserved, with
premultiplied RGB converted to straight alpha for browser PNG compositing.

The footer asset name was already correct: `Civilopedia_PageContentFooter` in
`Civ6_Styles.xml:2388` specifies `Controls_Div2`, with `SliceCorner="27,4"`,
a 54×8 source and an 8px output height at y=117. CSS now uses slices `4 27`
to match the 4px/27px border widths. The old black filter and group opacity
were removed. Both footer textures use the game's `(120,113,102,255)` tint.
Every pixel in their extracted sources has RGB equal to alpha, confirming
premultiplied white coverage masks. Browser variants store the tint in RGB
and retain source alpha, avoiding the double attenuation of raw PNG display.
The original extracted sources remain unchanged.

Darkness in other assets must be checked individually: premultiplied alpha,
XML color/alpha, the compositing background, and CSS filters all affect the
result. Opaque pixels are unaffected by unpremultiplication; brightness or
gamma changes should not be guessed from a black-background image preview.

## Translucent page header and portrait background

The screenshot comparison identified two more premultiplied textures:
`Civilopedia_PageHeader` (732×58) and `Civilopedia_PortraitSquare` (298×285).
Neither texture has opaque pixels. All 39,388 / 69,089 pixels with alpha
between 20 and 235 have RGB channels no greater than alpha. Their game XML
uses the default white tint (`Civ6_Styles.xml:2372` and
`CivilopediaScreen.xml:204`). Publishing those stored channels directly as
straight-alpha PNG darkened the translucent map artwork a second time.
The selected browser textures now unpremultiply RGB; alpha and dimensions
are preserved. Original PNGs remain in the extraction and `_Source` manifest
entries. The foreground portrait icon and parchment are unchanged.
For example the header center changes from (80,80,42,146) to
(140,140,73,146). This corrects compositing rather than applying an overall
brightness filter, which would also alter correctly rendered opaque artwork.

## Settings bezel and divider center correction

The settings gear now sits inside `Controls_IconButtonRim` from `UI_Controls.blp`:
a native gold rim and blue backing, with 38px normal/hover/pressed states.
The browser preparation converts the bezel to straight alpha before cropping
states. It renders at 34px with the gear centered at 24px.

The footer CSS slices are now `3 26 fill stretch`, reduced by one pixel from
the native half-size corner values. Unlike the game's Grid renderer, CSS
needs a nonzero center region: cutting a 54×8 image at 27px horizontally
and 4px vertically leaves a zero-sized center. The reduced slices retain a
2×2 center for stretching, restoring the continuous line. Output border
widths remain 4px 27px.

The footer's final user-specified rule is
`border-image: var(--game-controls-div2-civilopedia) 4 26 repeat;`.
This supersedes the earlier `3 26 fill stretch` experiment. Port 4322 serves
a production preview, so source edits require rebuilding and restarting that
preview before browser verification; changing source alone does not update it.

`front-page-heading` uses `Civilopedia_ChapterHeader` (738×295). It now goes
through the same premultiplied-to-straight conversion as the page header and
portrait frame. Original pixels are retained as `_Source`; every alpha byte
and the native dimensions were verified unchanged. No brightness filter or
additional tint is applied.

## Duplicate Concepts headings

The Simple layout now omits the first chapter heading when its localized text
matches the page title, following `CivilopediaPage_Simple.lua`. The chapter
body and anchor remain intact. Distinct headings and other page layouts are
preserved, including the introduction heading on FrontPage. Hidden chapter
headings are excluded from the on-page heading navigation.

## Citizen inline icon

The Citizen glyph uses `FontIcons.dds`, 22px cell, index 2 (x=44, y=0), as
specified by `Base/Assets/UI/Icons/FontIcons.xml`. This is the native icon with
a blue background. The importer previously normalized `Citizen` and
`ICON_CITIZEN` to the same key, allowing the separate `Icons_Stats.xml` entry
(index 18 in Stats) to overwrite the font glyph. The Citizen mapping now
explicitly retains the FontIcons definition. Other icon mappings are unchanged.

## Inline icon namespace (supersedes Citizen-only override)

FontIcons.xml definitions are now published under `ICON_FONT_*` aliases.
RichText prefers these aliases for inline tokens and falls back to general
icons when no font definition exists. General `ICON_*` entry/stat mappings
retain their original definitions. This removes collisions systematically,
including Housing (index 0), Amenities (index 1), and Citizen (index 2) in
the 22px FontIcons atlas. Focused regression tests cover these source cells
and fallback behavior. The previous Citizen-only global override is removed.

## Civilization layout and native missing headings

Civilization imports now follow `CivilopediaPage_Civilization.lua`: unique
abilities lead the left column under Unique Ability, each with a bold name;
historical chapters follow. The generic civilization description is omitted.
Leaders, special units, and special infrastructure are grouped into the Traits
sidebar box. Preferred religion and geography/social information occupy their
native separate boxes, when populated. CivilizationInfo no longer appears as
left-column chapters. Tests cover America's column placement and grouping.

For Simple layouts, a missing chapter title remains empty instead of receiving
a synthesized Overview label. Existing localized duplicate-title suppression
still applies. Civilization introduction content is retained without an h2.

## Audit of all native page families

`tools/data/civ6/audit_layouts.ts` inventories all 22 game Lua layouts and compares
their declared sidebar boxes with the imported snapshot. Results are in
`docs/audits/civ6/native-layout-audit.json` and `docs/native-layout-audit.md`. Conditional
panels with no snapshot content are explicitly listed rather than counted as
visual matches. Run the audit with the game Assets directory as its argument.

`tools/data/civ6/native-layout.ts` now separates native body content, quotations, and
sidebar boxes for every detailed page family. It reconstructs inherited
leader/city-state traits; groups Traits, Requirements, Usage, Progression,
Preferences and other source-defined boxes; preserves stat values; relocates
technology/civic boosts and all quotations; suppresses portraits for governments
and promotions; and uses the native leader atlas rather than ARX civilization
crests. Leaders use an unframed portrait and a minimum 100px quote panel.
City-state class icon colors resolve through the game's standard palette.
Building/unit purchase costs use the game's static global conversion factors.
Spy mission sections and route builders are included from the gameplay tables.

The live game screenshots supplied/observed for Catherine and Gandhi were used
for visual comparison. Native input became unreliable during the run (window
availability/focus changes), so the full layout audit uses Lua/XML definitions,
not an asserted live screenshot match of every entry. Quotation panels show
text; narrated audio is not extracted or playable. The site remains a static
Standard-rules reference, without current-player modifiers. The audit does not
claim complete parity for every conditional gameplay-derived label.

## Small religion glyphs

`Icons_Religions.xml` defines the same religion names twice: a white glyph in
`ICON_ATLAS_RELIGIONS` (22/50/100px) and a separate 270px outline texture.
The publisher now resolves small religion icons through the 50px atlas row
while preserving the large 270px definition. Catholicism's small glyph is
Religions50, index 2 (x=100,y=0). This uses the native white-filled asset,
without recoloring the outline or affecting large religion portraits.

## Prefer high-resolution icon sources

The icon publisher now selects the largest extracted cell available within each
chosen atlas/visual variant and scales it down in the browser. France sidebar
icons use the 256px civilization source instead of 32px. Small white religion
symbols use the largest white-glyph atlas (50px; Religions100 uses outline art), while their intentionally
different 270px outline portrait variant remains separate. Font-only inline
symbols retain their authoritative FontIcons definitions. Regression tests
cover France resolution and religion variant preservation.

After the game restart, native click control was tested successfully by
navigating Catherine → Introduction → Catherine. Game proof is saved locally
at `artifacts/previews/game-click-test.jpg`.

## Live City-States comparison: ordering and white class icons

Compared Amsterdam and Kumasi with the running Standard-rules game. Its English
sidebar is Introduction, Cultural, Industrial, Militaristic, Religious,
Scientific, Trade. All six groups share SortIndex 10; `SortPageGroups` in
CivilopediaSupport.lua breaks ties using localized TabName and then group ID.
The website previously preserved the first encountered page-group order instead.
`orderedEntryGroups` now accepts localized group names and locale, and all three
consumers (sidebar, section overview, adjacent-entry navigation) use the same
comparator. Page order inside each group continues to use page sort/name.

Both observed city-state class icons are white in the actual game, despite
color-name references in the page's Lua. Removed the website's inferred
standard-palette tint for this panel and explicitly use white for all six
classes. This supersedes the earlier colored city-state icon implementation.
Native reference: `artifacts/previews/citystates-game-reference.jpg`.
Regression checks cover English group order, translated-name tie-breaking,
and white class icons across all 24 imported City-States.

## Desktop visit-strip scrollbar clearance (2026-11-01)

The desktop search/history row is now 38px tall. The history strip keeps its 3px top inset and 24px records, so the extra 4px moves the horizontal scrollbar clear of the labels. The entry index gives up its former 2px top inset and its first record's 2px top margin, so its first row stays in place while the page grid starts 4px lower. The search artwork keeps its previous vertical position instead of recentering in the taller row.

## Navigation state removal (2026-11-03)

The current interface no longer renders the in-app visit-history bar or its back/forward controls. Chapter links have no active-selection marker and do not programmatically move or restore the strip. Entry groups are static headings with all rows visible; sidebar group and scroll state are not persisted, and article scroll positions are not written to or restored from browser history. Compact layouts keep the contents list in the document flow. This section supersedes older behavior notes below where they describe those removed controls.
