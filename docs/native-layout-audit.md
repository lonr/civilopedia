# Native facts audit

Standard snapshot; native page scripts executed offline against the gameplay database. All ordered fact items are compared, including conditional content, values, icon references and links. Simple/FrontPage emit no facts. Player-specific modifiers, unrevealed/randomized tech trees and expansion rules are outside this static reference. Unit lifespans are zero for this Standard snapshot.

This replaces the earlier panel-name-only audit. The import requires a local Lua interpreter, loads the installed game scripts as a reference, and records their UI calls as data; game source is not bundled with the site. Empty native panels stay hidden. Localized expressions are resolved independently for all 12 languages. Technology and Civic prerequisites/progression also undergo a separate direct SQL check of both directions of every relationship; see `docs/audits/civ6/research-facts-audit.json`. This independent check guards the engine adapter itself, which is shared by import and Lua replay.

| Layout | Pages | Boxes | Ordered items | Mismatched pages |
|---|---:|---:|---:|---:|
| Belief | 60 | 60 | 270 | 0 |
| Building | 79 | 158 | 1590 | 0 |
| CityState | 24 | 24 | 48 | 0 |
| Civic | 51 | 155 | 1009 | 0 |
| Civilization | 19 | 38 | 439 | 0 |
| District | 20 | 55 | 667 | 0 |
| Feature | 18 | 18 | 140 | 0 |
| FrontPage | 1 | 0 | 0 | 0 |
| Government | 10 | 9 | 36 | 0 |
| GreatPerson | 177 | 182 | 728 | 0 |
| Improvement | 23 | 68 | 558 | 0 |
| Leader | 21 | 42 | 237 | 0 |
| Policy | 103 | 144 | 579 | 0 |
| Project | 18 | 18 | 100 | 0 |
| Religion | 12 | 7 | 20 | 0 |
| Resource | 49 | 139 | 743 | 0 |
| Route | 4 | 11 | 47 | 0 |
| Simple | 135 | 0 | 0 | 0 |
| Technology | 68 | 196 | 1294 | 0 |
| Terrain | 13 | 13 | 188 | 0 |
| Unit | 98 | 190 | 1934 | 0 |
| UnitPromotion | 118 | 188 | 796 | 0 |

Translation errors: 0. Source hashes and per-layout results are in `docs/audits/civ6/native-layout-audit.json`. This is a source/data comparison, not a claim that every page has been visually matched to a screenshot.
