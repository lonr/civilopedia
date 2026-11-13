# Responsive layout scheme

Implemented in `src/styles/mobile.css`, imported after the native window styles.

## Screen sizes

| Viewport width | Navigation and reading layout | Content cards |
| --- | --- | --- |
| 320–599px | Full-width window; search and chapter strip above the contents list and article; normal document scrolling | One or two columns |
| 600–899px | Same document flow; facts before the article in two columns | Three chapter columns; two entry columns |
| 900–1023px | Full-width window; article beside a 280px facts column; contents list remains in page flow | Three chapter columns; two entry columns |
| 1024px and wider | Native desktop window with a fixed chapter ledge and contents rail | Existing desktop layout |

## Arrangement and interaction

- Header: centered responsive title and a 44×44px settings button. Settings open below the button, fit within the screen, and scroll vertically on short landscape screens.
- Chapters: a horizontally scrollable strip of chapter links on compact screens. The active chapter is not highlighted and navigation does not change or restore the strip position.
- Search: a full-width, 44px field with 16px input text on compact screens. Results align with the field and scroll within half the viewport height. Result rows and retry controls are at least 44px tall.
- Contents: entry groups and entries are always visible. Group headings are static labels, with no expand/collapse control. The index stays in normal page flow on compact screens; the document scrolls instead of a contents sheet or independently scrolling mobile list. Desktop rail overflow remains manually scrollable and its offset is not saved.
- Reading: normal document scrolling on compact screens, 16px body text with 1.65 line spacing, wrapping titles and long localized labels, and a 60px minimum target for adjacent-entry navigation. The app does not save or restore article scroll positions.
- Facts: before the article on compact screens through 899px, so the portrait and game data appear before the prose; single column through 599px, two columns filled top to bottom and then left to right at 600–899px, and a compact right column at 900–1023px. Cards pack at the top without large vertical gaps.
- Insets: safe-area padding protects content around cutouts and home indicators. Decorative frames do not clip compact-page content.

The toolbar contains search only. There is no in-app visit-history strip or back/forward control; browser navigation remains available.

Astro references consulted: [Styling](https://docs.astro.build/en/guides/styling/) and [Components](https://docs.astro.build/en/basics/astro-components/).
