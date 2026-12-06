# Native facts audit

This audit covers the 1,121-page Standard regression fixture imported on 2026-10-29. It compares all ordered fact items against native page scripts replayed offline using the gameplay database, including conditional content, values, icon references and links. `Simple` and `FrontPage` emit no facts. The audit covers static values. Player-specific modifiers and hidden or randomized research trees are outside its scope. Unit lifespans are zero in the fixture.

The native capture and replay tools require a local `lua` executable and installed game scripts. The normalized importer reads the exported facts and expressions. The audit checks localized expressions in all 12 fixture languages. A separate SQL comparison checks Technology and Civic prerequisites and progression in both directions. [Research facts audit](audits/civ6/research-facts-audit.json)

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

The comparison found zero translation errors. Visual comparisons and the current Standard, Rise and Fall and Gathering Storm datasets are outside this report's scope. [Source hashes and per-layout results](audits/civ6/native-layout-audit.json)
