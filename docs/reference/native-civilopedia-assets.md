# Native Civilopedia asset inventory

This inventories native game sources; it is not the application publication manifest. See `docs/game-assets.md` for the normalized artwork workflow.

Generated only from the installed game XML and local BLP extraction manifests. No third-party repository code or images are included.

- Native screen layout: `Base/Assets/UI/Civilopedia/CivilopediaScreen.xml`
- Native shared styles: `Base/Assets/UI/Civ6_Styles.xml`
- Native page construction helpers: `Base/Assets/UI/Civilopedia/CivilopediaSupport.lua`
- Chapter icon atlas definitions: `Base/Assets/UI/Icons/Icons_Civilopedia.xml`
- Inline font icon definitions: `Base/Assets/UI/Icons/FontIcons.xml`

Paths below are relative to the installed game Assets directory; `<extracted>` denotes the extraction output root. Game source and extraction output are not included in this document.

## Texture locations

Every package variant found is listed; this does not assert DLC load precedence. Textures without a direct XML reference are supplemental Civilopedia-named artwork. PNG dimensions are source pixels.

| Texture | Dimensions | Source BLP | Extracted PNG |
|---|---|---|---|
| `CivilopediaChapter32` | 256 × 256 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/CivilopediaChapter32.png` |
| `Civilopedia_Banner` | 16 × 16 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_Banner.png` |
| `Civilopedia_ChapterHeader` | 738 × 295 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_ChapterHeader.png` |
| `Civilopedia_IconSlot50` | 50 × 50 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_IconSlot50.png` |
| `Civilopedia_IconSlot80` | 80 × 80 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_IconSlot80.png` |
| `Civilopedia_PageEdge` | 20 × 8 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_PageEdge.png` |
| `Civilopedia_PageHeader` | 732 × 58 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_PageHeader.png` |
| `Civilopedia_PageSubheader` | 128 × 58 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_PageSubheader.png` |
| `Civilopedia_PortraitSquare` | 298 × 285 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_PortraitSquare.png` |
| `Civilopedia_PortraitTall` | 316 × 425 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_PortraitTall.png` |
| `Civilopedia_QuoteButton` | 102 × 588 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_QuoteButton.png` |
| `Civilopedia_StatsFrame` | 34 × 34 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_StatsFrame.png` |
| `Civilopedia_TopicHeader` | 128 × 42 | `Base/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Civilopedia/Civilopedia_TopicHeader.png` |
| `Controls_ArrowButtonLeft` | 19 × 92 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ArrowButtonLeft.png` |
| `Controls_ArrowButtonRight` | 19 × 92 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ArrowButtonRight.png` |
| `Controls_Bolt` | 9 × 10 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Bolt.png` |
| `Controls_ButtonControl_Brown` | 24 × 144 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ButtonControl_Brown.png` |
| `Controls_ButtonLightweight` | 32 × 224 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ButtonLightweight.png` |
| `Controls_Close` | 34 × 170 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Close.png` |
| `Controls_Compass` | 193 × 122 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Compass.png` |
| `Controls_Div2` | 54 × 8 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Div2.png` |
| `Controls_ExpandButton` | 22 × 44 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ExpandButton.png` |
| `Controls_OptionFrame` | 34 × 28 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_OptionFrame.png` |
| `Controls_OptionPanel` | 16 × 64 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_OptionPanel.png` |
| `Controls_Placeholder256` | 256 × 256 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Placeholder256.png` |
| `Controls_Play` | 57 × 57 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Play.png` |
| `Controls_ScrollHandle` | 5 × 12 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ScrollHandle.png` |
| `Controls_ScrollHandleBlue` | 4 × 12 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ScrollHandleBlue.png` |
| `Controls_ScrollbarBlue` | 10 × 14 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ScrollbarBlue.png` |
| `Controls_ScrollbarH` | 12 × 8 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ScrollbarH.png` |
| `Controls_ScrollbarV` | 11 × 14 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_ScrollbarV.png` |
| `Controls_Search2` | 41 × 182 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_Search2.png` |
| `Controls_SubHeader2` | 40 × 40 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_SubHeader2.png` |
| `Controls_TabLedge2` | 438 × 61 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_TabLedge2.png` |
| `Controls_TabLedge2_Fill` | 259 × 27 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_TabLedge2_Fill.png` |
| `Controls_WindowTitle` | 118 × 118 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Controls_WindowTitle.png` |
| `LaunchBar_HookSelectArrow` | 67 × 68 | `Base/Platforms/Windows/BLPs/UI/UI_HUD.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_HUD/LaunchBar_HookSelectArrow.png` |
| `LaunchBar_Hook_Button` | 51 × 356 | `Base/Platforms/Windows/BLPs/UI/UI_HUD.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_HUD/LaunchBar_Hook_Button.png` |
| `Parchment_PatternBright` | 256 × 256 | `Base/Platforms/Windows/BLPs/UI/UI_Controls.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_Controls/Parchment_PatternBright.png` |
| `TopBar_CivilopediaButton` | 29 × 116 | `Base/Platforms/Windows/BLPs/UI/UI_HUD.blp` | `<extracted>/Base/Platforms/Windows/BLPs/UI/UI_HUD/TopBar_CivilopediaButton.png` |
| `XP1_CivilopediaChapter32` | 128 × 32 | `DLC/Expansion1/platforms/windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/DLC/Expansion1/platforms/windows/BLPs/UI/UI_Civilopedia/XP1_CivilopediaChapter32.png` |
| `XP1_CivilopediaChapter32` | 128 × 32 | `DLC/Expansion2/Platforms/Windows/BLPs/UI/UI_Civilopedia.blp` | `<extracted>/DLC/Expansion2/Platforms/Windows/BLPs/UI/UI_Civilopedia/XP1_CivilopediaChapter32.png` |

## Native geometry and state definitions

These are native XML attributes, not CSS declarations. Preserve source-pixel slicing separately from displayed dimensions. StateOffsetIncrement is the native sprite step; it does not by itself establish which row corresponds to each browser interaction state. Colors include native alpha/tint.

### CivilopediaChapter32

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:135`): `ID=Icon; Anchor=L,C; Size=32,32`
- Civilopedia_SectionTabIcon / Civilopedia_SectionTabIcon (`Base/Assets/UI/Civ6_Styles.xml:2401`): `Anchor=C,C; Size=32,32`

### Civilopedia_Banner

- CivilopediaScreen / Grid (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:17`): `SliceCorner=8,8; SliceTextureSize=16,16; Size=260,parent-124; Offset=-5,124`

### Civilopedia_ChapterHeader

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:66`): `ID=FrontPageTitle; Size=738x295`

### Civilopedia_IconSlot50

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:263`): `ID=Icon; StretchMode=Uniform; Size=50,50`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:263`): `ID=Icon1; StretchMode=Uniform; Size=50,50`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:263`): `ID=Icon2; StretchMode=Uniform; Size=50,50`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:263`): `ID=Icon3; StretchMode=Uniform; Size=50,50`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:263`): `ID=Icon4; StretchMode=Uniform; Size=50,50`

### Civilopedia_IconSlot80

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:193`): `ID=Icon; Size=80,80`

### Civilopedia_PageHeader

- Civilopedia_PageHeader / Civilopedia_PageHeader (`Base/Assets/UI/Civ6_Styles.xml:2372`): `Size=732,58`

### Civilopedia_PageSubheader

- Civilopedia_PageSubHeader / Civilopedia_PageSubHeader (`Base/Assets/UI/Civ6_Styles.xml:2375`): `SliceCorner=64,32; SliceTextureSize=128,58; Size=742,58`

### Civilopedia_PortraitSquare

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:204`): `ID=Root; Size=298,295`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:204`): `ID=Root; Size=256,256`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:204`): `ID=Root; Anchor=C,T; Size=298,295; StretchMode=UniformToFill`
- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:204`): `ID=PortraitIcon; Size=256,256; StretchMode=Auto; Anchor=C,C`

### Civilopedia_QuoteButton

- Civilopedia_RightColumnQuotePanel / Civilopedia_RightColumnQuotePanel (`Base/Assets/UI/Civ6_Styles.xml:2417`): `Anchor=C,T; SliceCorner=53,43; SliceTextureSize=102,84; Size=260,100`

### Civilopedia_StatsFrame

- Civilopedia_StatsFrame / Civilopedia_StatsFrame (`Base/Assets/UI/Civ6_Styles.xml:2380`): `SliceCorner=17,17; SliceTextureSize=34,34; Color=255,255,255,128`

### Civilopedia_TopicHeader

- Civilopedia_ChapterHeader / Civilopedia_ChapterHeader (`Base/Assets/UI/Civ6_Styles.xml:2424`): `SliceCorner=64,21; SliceTextureSize=128,42`
- Civilopedia_LeftColumnChapterHeader / Civilopedia_LeftColumnChapterHeader (`Base/Assets/UI/Civ6_Styles.xml:2413`): `SliceCorner=64,21; SliceTextureSize=128,42`

### Controls_ArrowButtonLeft

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:43`): `ID=BackIcon; Anchor=C,C; Size=19,23; StateOffsetIncrement=0,23`

### Controls_ArrowButtonRight

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:54`): `ID=ForwardIcon; Anchor=C,C; Size=19,23; StateOffsetIncrement=0,23`

### Controls_Bolt

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:127`): `ID=Icon; Anchor=L,C; Size=9,10`

### Controls_ButtonControl_Brown

- Civilopedia_PageTabButton / GridData (`Base/Assets/UI/Civ6_Styles.xml:2394`): `SliceCorner=12,12; SliceTextureSize=24,24; StateOffsetIncrement=0,24`

### Controls_ButtonLightweight

- ButtonLightWeightGrid / ButtonLightWeightGrid (`Base/Assets/UI/Civ6_Styles.xml:647`): `InnerPadding=10,10; StateOffsetIncrement=0,32; SliceCorner=16,16; SliceTextureSize=32,32; MinSize=32,32`

### Controls_Close

- CloseButtonSmall / CloseButtonSmall (`Base/Assets/UI/Civ6_Styles.xml:1166`): `Size=34,34; StateOffsetIncrement=0,34`

### Controls_Compass

- Civilopedia_PageContentFooter / Image (`Base/Assets/UI/Civ6_Styles.xml:2389`): `Anchor=C,T; Size=193,122; Color=120,113,102,255`

### Controls_Div2

- Civilopedia_PageContentFooter / Grid (`Base/Assets/UI/Civ6_Styles.xml:1326`): `Anchor=C,T; Offset=0,117; SliceCorner=27,4; SliceTextureSize=54,8; Size=parent,8; Color=120,113,102,255`

### Controls_ExpandButton

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:156`): `ID=Expand; Anchor=R,C; Offset=10,0; Size=22,22`

### Controls_OptionFrame

- Civilopedia_PageTabHeaderOverlay / Civilopedia_PageTabHeaderOverlay (`Base/Assets/UI/Civ6_Styles.xml:2397`): `SliceCorner=17,14; SliceTextureSize=34,28; Size=230,32`

### Controls_OptionPanel

- CivilopediaScreen / Grid (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:117`): `SliceCorner=3,3; SliceSize=10,52; SliceTextureSize=16,64; Size=250,auto; AutoSizePadding=0,5`

### Controls_Placeholder256

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:205`): `ID=PortraitIcon; Anchor=C,C; Size=256,256`

### Controls_Play

- CivilopediaScreen / Button (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:223`): `ID=PlayQuote; Anchor=C,C; StateOffsetIncrement=0; Size=57,57`

### Controls_ScrollHandle

- ScrollThumb / ScrollThumb (`Base/Assets/UI/Civ6_Styles.xml:185`): `Size=5,12; StateOffsetIncrement=0,0; SliceCorner=3,6; SliceTextureSize=5,12; Color=35,73,114,255`

### Controls_ScrollHandleBlue

- Slider_BlueThumb / Slider_BlueThumb (`Base/Assets/UI/Civ6_Styles.xml:810`): `Size=4,12; Vertical=1; SliceCorner=2,5; StateOffsetIncrement=0,0; SliceTextureSize=4,12`

### Controls_ScrollbarBlue

- Slider_Blue / Slider_Blue (`Base/Assets/UI/Civ6_Styles.xml:811`): `Size=10,14; Vertical=1; SliceCorner=4,6; SliceTextureSize=10,14`

### Controls_ScrollbarH

- ScrollHorizontalBacking / ScrollHorizontalBacking (`Base/Assets/UI/Civ6_Styles.xml:184`): `Size=12,8; StateOffsetIncrement=0,0; Vertical=0; SliceCorner=6,0; SliceTextureSize=12,8`

### Controls_ScrollbarV

- ScrollVerticalBacking / ScrollVerticalBacking (`Base/Assets/UI/Civ6_Styles.xml:183`): `Size=11,14; StateOffsetIncrement=0,0; Vertical=1; SliceCorner=5,7; SliceTextureSize=11,14; Color=35,73,114,255`

### Controls_Search2

- Civilopedia_SearchPanel / Civilopedia_SearchPanel (`Base/Assets/UI/Civ6_Styles.xml:2410`): `SliceCorner=30,13; SliceTextureSize=41,26; Size=250,26`

### Controls_SubHeader2

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:6`): `Size=parent,40`

### Controls_TabLedge2

- CivilopediaScreen / Grid (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:22`): `Anchor=C,T; Size=1028,61; Offset=0,28; SliceCorner=194,18; SliceSize=52,26; SliceTextureSize=438,61`

### Controls_TabLedge2_Fill

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:23`): `Anchor=C,C; Size=639,27; StretchMode=Tile`

### Controls_WindowTitle

- WindowFrameTitle / WindowFrameTitle (`Base/Assets/UI/Civ6_Styles.xml:1508`): `SliceCorner=55,55; SliceSize=1,1; SliceTextureSize=118,118; MinSize=118,118`

### LaunchBar_HookSelectArrow

- Civilopedia_SectionTabSelectedOverlay / Civilopedia_SectionTabSelectedOverlay (`Base/Assets/UI/Civ6_Styles.xml:2402`): `Size=67,68`

### LaunchBar_Hook_Button

- Civilopedia_SectionTabButton / Civilopedia_SectionTabButton (`Base/Assets/UI/Civ6_Styles.xml:2400`): `Size=51,51; StateOffsetIncrement=0,51; Offset=8,12`

### Parchment_PatternBright

- CivilopediaScreen / Image (`Base/Assets/UI/Civilopedia/CivilopediaScreen.xml:14`): `Size=parent,parent; StretchMode=Tile`

## Layout facts for independent implementation

- Native window: 1024 × 765; page list: 250px; article frame: 742px.
- Two-column pages: left column 450px, remaining width assigned to the right column. Statistics frame: 260px.
- Chapter buttons: 51 × 51 with 32 × 32 icons and a separate 67 × 68 selection overlay.
- Article and statistics use the same 34 × 34 frame texture, with 17px corners and native alpha 128/255.
- Portrait source dimensions and displayed dimensions differ: the XML requests 298 × 295 for the standard frame, with a centered 256 × 256 icon. Keep this distinction explicit.
- The parchment is tiled. The burgundy backing is a solid XML color (46,16,20,255), not a missing image.
- Stat separators are solid translucent boxes (0,20,20,70), not texture assets.
- Entity portraits/icons are selected at runtime by the Civilopedia page Lua helpers and icon atlas definitions; this inventory focuses on shared UI artwork.

## Rebuild the inventory

```sh
python3 -m tools.data.civ6.inventory_ui --game-assets "<Civ6.app>/Contents/Assets"
```

Requires Python 3 standard library only and the existing extracted PNG manifests. No SDK, Java, DDS converter, or additional software is needed to use these PNGs.
