# Civilopedia entry, group, and Facts order

The website preserves the games’ structural order for chapters, groups, and Facts
panels. Where a list calls for alphabetical order, it compares the translated
labels with `Intl.Collator` using the article’s locale. The same catalog order
drives browsing and Previous/Next. Search ranks exact, prefix, and substring
matches first and preserves catalog order within each rank.

## Chapters, groups, and entries

A chapter is a navigation category such as Concepts, Technologies, or Culture.
A group is a heading within that chapter. Entries are the articles under a
heading or directly under the chapter.

| Game | Chapter order | Groups within a chapter | Entries within a group |
| --- | --- | --- | --- |
| V | Captured category order. The website places each chapter introduction at the start of its chapter. | Captured heading order, such as eras and resource classes. | Concepts keep the dependency order from the native Lua. Home keeps captured order. Other entries sort by localized name. |
| VI | Native section `SortIndex`. | Ungrouped entries come first. Named groups use `SortIndex`, then localized group name, then group ID. | Native page `SortIndex`, then localized tab name. |
| VII | Captured native section sequence. The shipped chapters have distinct `SortIndex` values. | Ungrouped entries come first. Named groups use native `SortIndex`, then localized group name. | Native page `SortIndex`, then localized tab name. |

VI and VII Concepts have distinct entry indices within each group in the shipped
data. Group indices can still tie. Gathering Storm’s two expansion Concepts
groups share index 5. In VII Culture, the main Civics group uses index 10 and
the other civic trees share index 20. The group order after the main Civics
heading can therefore differ by language.

VII’s installed model calls the game engine’s `Locale.compare` to break name
ties. An in-game Simplified Chinese comparison showed character-encoding order.
The website uses the selected locale’s collation. On the pinned runtime,
`zh-Hans-CN` uses Pinyin and `zh-Hant-HK` uses stroke order.

[V catalog adapter](../tools/data/civ5/adapter.ts) ·
[VI catalog adapter](../tools/data/civ6/adapter.ts) ·
[VI group ordering](../src/lib/entry-groups.ts) ·
[VII browse view](../src/lib/civ7-view.ts) ·
[VII capture adapter](../tools/data/civ7/native.mjs)

## Facts

### Civilization V

Base, Gods & Kings, and Brave New World use the order of panels in the native
`NarrowStack` XML and the sequence of rows emitted by the article’s Lua handler.
For example, Technology prerequisites, Leads to Techs, and unlock links follow
gameplay-table iteration. Translation changes their labels and preserves their
sequence. [V panel capture](../tools/data/civ5/panels.py) ·
[V catalog adapter](../tools/data/civ5/adapter.ts)

### Civilization VI

Standard, Rise and Fall, and Gathering Storm preserve the captured panel order.
The following lists sort within their native heading or row group.

| Layout | Lists sorted by localized text |
| --- | --- |
| Terrain and Feature | Trait descriptions and Valid Resources. Yield rows retain their captured order. |
| Building | Adjacency text requirements and Placement. Fixed adjacency icon rows keep their order. Placement icons and text sort in separate runs. |
| District | Placement icon rows, unlocked buildings, and unlocked units. Fixed placement text retains its position. |
| Improvement and Route | Built By. Improvements also sort Placement. |
| Resource | Placement. Gathering Storm also sorts Improved By and the individual buildings, projects, routes, and units lists. |
| Project, Unit Promotion, and Governor | Prerequisite projects, prerequisite promotions, and governor titles. |
| Technology and Civic | Unlocks sort by localized name within each native item type. The sequence of item types, prerequisites, and progression links follows the capture. |

The sort compares translated text with inline icon tokens intact. It removes the
decorative bullet that the Lua adds after sorting. Geography and Social Data
uses numeric order with a name tiebreaker in the game. Its indices are distinct
within each panel in the shipped datasets.

**District unlock policy.** The game compares internal localization keys for
unlocked buildings and units, then translates the rows. Treat this as a game
ordering bug. The website sorts the displayed names using the article’s locale.
For example, German Industrial Zone lists **Atomkraftwerk** first on the website.
The screenshot of the native game places **Kohlekraftwerk** first and
**Atomkraftwerk** after **Ölkraftwerk**, matching the order of the internal keys.
The key order explains that observation. The engine’s general system-language
dependency remains unverified. [VI Facts adapter](../tools/data/civ6/adapter.ts)

### Civilization VII

All three Ages use native panel `SortIndex` and the row order defined by each
panel. Civilization traits use the `CivilizationItems.SortIndex` sequence.
Requirements and yields follow the sequence in which the native panel adds
them. The unit Traits panel shows upgrades, then Range when applicable,
followed by Melee Strength, Ranged Strength, Bombard Strength, Move Range, and
Sight Range. Unit upgrades and building maintenance rows follow the captured
gameplay-table order. [VII Facts view](../src/lib/civ7-view.ts) ·
[VII capture adapter](../tools/data/civ7/native.mjs)

## Verification pages

Use the same edition or Age and language on the website and in the game. These
paths are relative to the local site.

| Check | Example route | Expected website behavior |
| --- | --- | --- |
| V fixed relationship list | `/civilization/5/brave-new-world/en-US/technologies/tech-electricity/` | Leads to Techs shows Replaceable Parts, Refrigeration, then Radio. Switching to `de-DE` preserves those destinations in that order. |
| VI localized resources | `/civilization/6/gathering-storm/de-DE/features/terrain-desert/` | Valid Resources begins Altertumsstätte, Aluminium, Elfenbein. |
| VI formatted trait comparison | `/civilization/6/gathering-storm/en-US/features/terrain-desert-hills/` | Traits begins Movement Change, Defense Modifier, Hills. This checks the website’s comparison of the formatted strings supplied by Lua. |
| VI district unlock policy | `/civilization/6/gathering-storm/de-DE/districts/district-industrial-zone/` | Schaltet Gebäude frei shows Atomkraftwerk, Elektronikfabrik, Fabrik, Kohlekraftwerk, Ölkraftwerk, Werkstatt. |
| VI type boundary | `/civilization/6/gathering-storm/de-DE/civics/civic-state-workforce/` | Regierungsplatz stays above the policy group. Fronarbeit comes before Rekrutierung. |
| VII localized group ties | `/civilization/7/antiquity/en-US/culture/node-civic-aq-main-chiefdom/` | Main Civics stays first. Persian Civics precedes Aksumite Civics in English. Switching to `zh-Hans-CN` reverses that pair. |
| VII unit Facts | `/civilization/7/exploration/en-US/units/unit-carrack/` | Upgrade From Cog precedes Upgrades To Galleon. Range precedes both combat-strength rows. |
| VII maintenance | `/civilization/7/antiquity/en-US/buildings/building-cothon/` | Happiness maintenance comes before Gold. Lecture Hall follows the same order. |

Run the focused checks with the tracked datasets. Use the matching scoped
preview for browser and offline verification.

```sh
node --test tests/data/navigation-order.test.ts tests/data/civ6-sprites.test.ts tests/data/civ7-facts.test.ts
```

[Build and browser test instructions](../tests/README.md#built-application-verification)
