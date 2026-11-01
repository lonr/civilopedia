# Responsive layout scheme

Implemented in `src/styles/mobile.css`, imported after the native window styles.

## Screen sizes

| Viewport width | Navigation and reading layout | Content cards |
| --- | --- | --- |
| 320–379px | Full-width window; stacked search and visit history; collapsible contents; facts before the article | One column |
| 380–599px | Same reading flow; facts remain in one column before the article | Two columns |
| 600–899px | Same navigation; facts before the article in two columns, filled top to bottom then left to right | Three chapter columns; two entry columns |
| 900–1023px | Full-width window; collapsible contents; article beside a 280px facts column | Three chapter columns; two entry columns |
| 1024px and wider | Existing native desktop window and sidebar | Existing desktop layout |

## Arrangement and interaction

- Header: centered responsive title and a 44×44px settings button. Settings open below the button, fit within the screen, and scroll vertically on short landscape screens.
- Chapters: a horizontally scrolling strip of labeled icons, with 76×80px interactive areas. All 17 chapters remain reachable; the selected chapter scrolls into view.
- Search: a full-width, 44px field with 16px input text. Results align with the field and scroll within half the viewport height. Result rows and retry controls are at least 44px tall.
- Visit history: a separate row with 44×44px back/forward buttons and horizontally scrolling, 44px-tall visit links. The session keeps up to fifty visits instead of discarding older ones after ten. Every record reserves the contents-arrow column and the width of its bold label, so the current record can use real bold without resizing when it is tapped. The row keeps its horizontal position across navigation and scrolls only when the current visit is outside the viewport.
- Contents: collapsed initially through 1023px; the current visit opens a contents sheet that fills the screen below the visit history, with no rail heading because the chapter ledge already names the list. Every visited page keeps its own sheet scroll position and group expansion, so reopening that history entry restores them, while another entry in the same chapter starts from its own state. The current visit or Escape closes the sheet. Group headings and entry links are at least 44px tall. Crossing the desktop breakpoint restores the open sidebar.
- Reading: normal document scrolling on compact screens, 16px body text with 1.65 line spacing, wrapping titles and long localized labels, and a 60px minimum target for adjacent-entry navigation.
- Facts: before the article on compact screens through 899px, so the portrait and game data appear before the prose; single column through 599px, two columns filled top to bottom and then left to right at 600–899px, and a compact right column at 900–1023px. Cards pack at the top without large vertical gaps.
- Insets: safe-area padding protects content around cutouts and home indicators. Decorative frames do not clip compact-page content.

## Verification

- Chromium mobile emulation: 320, 360, 375, 390, 414, 480, 600, 768, 820, 900, and 1023px widths; landscape at 844×390px.
- Contents sheet measured open at 320×568, 390×844, 820×1180, and 844×390: it fills the viewport below the toolbar with no rail heading, keeps the list scrollable, and leaves no document-level horizontal overflow. Following an entry, Escape, and the current visit all close it, and a partially scrolled page starts the sheet at the toolbar's current lower edge. Scroll and expansion are remembered per visited page: another entry in the same chapter opens from its own defaults, and returning to the page restores its own sheet state.
- Overview, category, unit, and leader pages checked across those sizes; overview, category, and leader pages checked in all 12 languages at 320px.
- 86 browser layout measurements passed without page-level horizontal overflow, including open settings and search results.
- Facts-order and quote-width measurements at 320, 390, 599, 600, 768, 899, 900, 1023, 1024, and 1280px on unit, technology, leader, and prose pages: the facts precede the article through 899px (in two columns filled top to bottom and then left to right at 600–899px), stay in the right column from 900px up, quotes match the width of the facts cards at every width, and no viewport has page-level horizontal overflow.
- Checked primary control dimensions, contents expansion, search, Escape dismissal, reaching the final chapter, and sidebar restoration when resizing between compact and desktop layouts.
- `pnpm typecheck`: no errors or warnings. `pnpm test`: 101 passing tests. `pnpm build` and `pnpm verify:build`: passed.
- Browser checks use emulation; physical-device Safari and Android verification remains a separate release check.

Astro references consulted: [Styling](https://docs.astro.build/en/guides/styling/) and [Components](https://docs.astro.build/en/basics/astro-components/).
