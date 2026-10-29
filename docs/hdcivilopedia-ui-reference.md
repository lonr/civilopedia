# HDCivilopedia asset and layout investigation

Inspected on 2026-10-27:

- GitHub fork: `bingyang1132/HDCivilopedia`, commit `2e3c04958d72564f94f99d0b9b6acdd6a696ac42`.
- Gitee original: `xiaoxiaoccat/hdcivilopedia`, master/HEAD `a0d842a3c13545db477feeb312bb57fcee23c242` (`v1.3.8`). Gitee's HTML/raw endpoints failed, but its contents API and Git refs were accessible.

The initial 457 lines of desktop CSS match between the two versions. The fork appends search and quote styling. Its provenance document also attributes the original DOM renderer, model layer, DDS reader, and manual CSS/artwork to the Gitee author.

## Asset sources

There are two separate pipelines; obtaining entry icons does not reproduce the surrounding UI.

### Generated entry and font icons

The original `tools/Constants.java` searches the Civ VI SDK Assets pantry (base, expansions, shared/scenario textures), HD mod artwork directories, and Steam Workshop `Textures`/`Icons` folders. The GitHub fork replaces those fixed folders with the configured SDK/game/Workshop/mod/HD roots, indexing DDS basenames. An optional `art.folder` supplies replacement atlas PNGs.

`tools/Tools.java` resolves `IconDefinitions` to an atlas/index, reads `IconTextureAtlases`, selects the largest applicable artwork, locates the source sheet, and asks `tools/ImageEditor.java` to decode and crop a cell. The fork ranks definitions by size and load priority and can fall back to an older usable definition.

`load/Init.java:initIcons` reads a manually maintained icon-name list, adds chapter icons, and supports manually supplied icon PNG fallbacks. Model loaders also export entity icons. Outputs are individual `output/icons/ICON_*.png` files; models refer to their URLs in generated JSON.

Our BLP extraction now supplies these source pixels without requiring SDK DDS files. Our sprite-atlas transport differs from individual PNGs, but that alone does not account for the visual mismatch.

### Prepared interface chrome

`manual/output/css/` contains the actual prepared presentation images. They are checked-in resources, not rebuilt by the icon decoder. `view/Page.java:convertAll` copies `manual/output/` into `output/` after page generation; it likewise copies the mobile manual directory.

Important files include `controls_windowtitle.png`, `composite_tabledge2.png`, `launchbar_hook_button.png`, `selectArrow.png`, three `controls_buttoncontrol_brown_*.png` states, `controls_optionframe.png`, `pageframe.png`, `civilopedia_topicheader.png`, `civilopedia_pageheader.png`, `portraitsquare.png`, and `compass.png`.

Measured examples show preparation beyond simply pointing CSS at an unmodified texture:

| Reference PNG | Reference dimensions | Corresponding local game texture | Local dimensions |
|---|---:|---|---:|
| controls_windowtitle | 354 × 354 | Controls_WindowTitle | 118 × 118 |
| pageframe | 102 × 102 | Civilopedia_StatsFrame | 34 × 34 |
| civilopedia_topicheader | 384 × 126 | Civilopedia_TopicHeader | 128 × 42 |
| portraitsquare | 894 × 855 | Civilopedia_PortraitSquare | 298 × 285 |
| launchbar_hook_button | 153 × 1068 | LaunchBar_Hook_Button | 51 × 356 |
| controls_buttoncontrol_brown_normal | 72 × 72 | Controls_ButtonControl_Brown state sheet | 24 × 144 |
| composite_tabledge2 | 3084 × 183 | Controls_TabLedge2 plus fill | 438 × 61 plus fill |

The dimensions establish 3× versions for several assets and separate state crops for buttons. The window-title reference visibly removes/reworks the source's central fill. The exact preparation scripts for these manual images are not present in the inspected generator, so those transformations must be reproduced from the local game textures and native style definitions rather than assumed to be automatic.

## How the page is assembled

`view/Page.java:convertSingleHtml` builds a DOM with a common header, page list, page frame, title, content, portrait/statistics column, and footer. `getHeaderElement`, `getPageListElement`, `getLeftColumnItem`, `getPortrait`, and `getRightColumnItem` construct the corresponding pieces. JSON describes `leftColumnItems`, `rightColumnItems`, and `portrait`; the renderer does not run the game's Lua templates in the browser.

The common renderer links `css/styles.css`. CSS and prepared images jointly reconstruct the game controls:

| Element | Reference construction |
|---|---|
| Outer window | Texture-based nine-slice frame: 59px displayed border, 165 source-pixel slice, filled center |
| Chapter bar | 1028 × 61 ledge; 51 × 51 sprite buttons containing 32px chapter icons; selected-arrow overlay |
| Entry list | 250px list; normal/hover/selected brown button frames; separate framed group headers and expand/collapse control |
| Article frame | Nine-slice page frame using a 17px displayed border and 48 source-pixel slices |
| Topic headings | Asymmetric horizontal/vertical slices preserve the ends of the original header ornament |
| Reading columns | Flexible prose column and a 300px right column, separated by 20px |
| Portrait | Layered frame and icon, with the frame's intrinsic aspect ratio preserved; not just a stretched background rectangle |
| Statistics | Framed groups and separators; 50px icon-label rows, 30px numeric values, 16px captions |
| Body typography | System sans-serif stack; 16px prose; bold centered article/topic titles |
| Overall canvas | Parchment outside and inside the window, with a burgundy inner backing; fixed desktop proportions |

The game itself confirms the same control mechanisms in `Base/Assets/UI/Civ6_Styles.xml`: window/page grids have slice geometry, the brown button has a 24px state increment, chapter buttons have a 51px increment, and selected tabs have a separate arrow texture. `CivilopediaScreen.xml` defines the corresponding layout hierarchy.

## Why the current implementation differs

The current `src/styles/global.css` uses ordinary borders and gradients for the window, chapter buttons, entry selection, article headings, and statistics frames. It adds a navy outer backdrop and broad responsive layout rather than preserving the reference window's proportions. It also uses serif headings, smaller prose/stat captions, chapter labels under every icon, and a portrait background stretched to its container.

The selected asset publisher currently includes parchment and some decorative textures, but omits the window-title nine-slice control, button state crops, selected chapter arrow, group/header frames, and compass footer. Including a texture in the manifest does not help if its slicing, state handling, alpha, and composition are not reproduced.

## Correction specification

1. Prepare the native window title, brown button states, chapter sprite states, selection arrow, topic/page frames, and footer assets from the already extracted local textures. Record state rectangles and any alpha edits.
2. Implement reusable sliced-frame and state-sprite components, scaling source slice values to native-resolution assets; do not apply the reference's 3× coordinates directly to our 1× textures.
3. Replace the generic window, chapter bar, entry/group rows, article frame, and statistics frame with those controls.
4. Match the reference's reading/list/right-column proportions, system-font typography, parchment backing, and layered portrait geometry before adapting narrow screens.
5. Keep reading tabs and language/appearance controls compact so they do not replace the game's primary visual hierarchy. Preserve accessible text through labels/tooltips without adding large chapter captions to every tab.
6. Validate against the native styles as well as the reference; the reference's fixed desktop minimum width and separately generated mobile site should not be copied blindly into our responsive application.

This investigation changes documentation only. It does not claim the current preview has already been corrected.

## Primary references

- [Original CSS](https://gitee.com/xiaoxiaoccat/hdcivilopedia/blob/a0d842a3c13545db477feeb312bb57fcee23c242/manual/output/css/styles.css)
- [Original texture paths](https://gitee.com/xiaoxiaoccat/hdcivilopedia/blob/a0d842a3c13545db477feeb312bb57fcee23c242/src/main/java/tools/Constants.java)
- [Fork stylesheet and UI assets](https://github.com/bingyang1132/HDCivilopedia/tree/2e3c04958d72564f94f99d0b9b6acdd6a696ac42/manual/output/css)
- [DOM renderer and manual-resource copy](https://github.com/bingyang1132/HDCivilopedia/blob/2e3c04958d72564f94f99d0b9b6acdd6a696ac42/src/main/java/view/Page.java)
- [Atlas discovery](https://github.com/bingyang1132/HDCivilopedia/blob/2e3c04958d72564f94f99d0b9b6acdd6a696ac42/src/main/java/tools/DdsFolders.java)
- [Icon resolution](https://github.com/bingyang1132/HDCivilopedia/blob/2e3c04958d72564f94f99d0b9b6acdd6a696ac42/src/main/java/tools/Tools.java)
- [DDS/PNG decoding and cropping](https://github.com/bingyang1132/HDCivilopedia/blob/2e3c04958d72564f94f99d0b9b6acdd6a696ac42/src/main/java/tools/ImageEditor.java)
- [Fork/upstream differences](https://github.com/bingyang1132/HDCivilopedia/blob/2e3c04958d72564f94f99d0b9b6acdd6a696ac42/docs/upstream-differences.md)
