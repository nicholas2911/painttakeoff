# Quick Area accuracy benchmark — engine: current

Run 2026-12-12 20:46 · 45 files · 307 printed room areas · 77 s

| | count | share |
|---|---|---|
| Room found (fill) | 218 | 71% |
| Within 10% of printed area | 39 | 13% |
| Within 25% | 72 | 23% |
| Median error (filled) | -23.7% | |
| Median time per click | 115 ms | |

Skipped labels: 167 in schedules/tables, 25 totals (GFA/GIA/gross/unit), 96 with no readable scale. "No room" means Quick Area found no closed shape (or rejected a whole-sheet leak) — the correct answer when a label isn't inside a room.

## By file

| file | labels | filled | ≤10% | ≤25% | median error | scale |
|---|---|---|---|---|---|---|
| nebraska-sidney-rest-area.pdf | 40 | 26 | 6 | 9 | -24% | page, snapped from 1:48 |
| nsw-gregory-hills-ps.pdf | 40 | 40 | 15 | 31 | -8% | page |
| suny-oneonta-alumni-plans.pdf | 40 | 37 | 1 | 5 | -54% | page |
| nl-michaelschool-bg.pdf | 39 | 39 | 11 | 17 | -10% | page |
| pleanala-boherboy-type-h.pdf | 34 | 15 | 0 | 0 | -81% | page |
| nsw-meadowbank-amended.pdf | 32 | 1 | 0 | 0 | -78% | page |
| east-providence-cc-drawings.pdf | 28 | 17 | 0 | 1 | -95% | inferred, page |
| pleanala-house-type-9b.pdf | 16 | 15 | 1 | 1 | -56% | page |
| haringey-marlborough-rd.pdf | 9 | 9 | 1 | 1 | 71% | snapped from 1:50 |
| rochester-ha-lake-tower-hall.pdf | 9 | 7 | 0 | 0 | 32% | inferred, snapped from 1:96 |
| uk-brockworth-house.pdf | 8 | 8 | 4 | 6 | -3% | page |
| nz-mt-cook-school.pdf | 7 | 3 | 0 | 1 | -18% | page |
| kirkwood-east-hall-add2.pdf | 3 | 0 | 0 | 0 | — | inferred |
| clute-city-hall.pdf | 1 | 1 | 0 | 0 | 659% | page |
| pleanala-strutec-apt-type-a.pdf | 1 | 0 | 0 | 0 | — | page |

## Worst 25 (crops in sample-plans/corpus/debug/)

| # | file · page | label | printed m² | measured m² | error |
|---|---|---|---|---|---|
| 1 | nsw-gregory-hills-ps.pdf · p7 | A: 3 m2 | 3.0 | 92.8 | 2993% |
| 2 | suny-oneonta-alumni-plans.pdf · p1 | 19 SF | 1.8 | 44.2 | 2404% |
| 3 | east-providence-cc-drawings.pdf · p4 | 118 SF | 11.0 | 196.9 | 1696% |
| 4 | rochester-ha-lake-tower-hall.pdf · p76 | 17 SF | 1.6 | 23.6 | 1393% |
| 5 | rochester-ha-lake-tower-hall.pdf · p77 | 18 SF | 1.7 | 24.3 | 1353% |
| 6 | rochester-ha-lake-tower-hall.pdf · p76 | 18 SF | 1.7 | 23.6 | 1310% |
| 7 | east-providence-cc-drawings.pdf · p3 | THE PROJECT CONSISTS OF THE CONSTRUCTION OF A NEW 19,446 SQ FT SINGLE STORY, PRE | 1806.6 | no fill | — |
| 8 | east-providence-cc-drawings.pdf · p3 | 19,446 SF | 1806.6 | no fill | — |
| 9 | east-providence-cc-drawings.pdf · p3 | 38,000 SF SINGLE STORY | 3530.3 | no fill | — |
| 10 | east-providence-cc-drawings.pdf · p3 | 19,446 SF | 1806.6 | no fill | — |
| 11 | east-providence-cc-drawings.pdf · p3 | 19,446 SF | 1806.6 | no fill | — |
| 12 | east-providence-cc-drawings.pdf · p3 | 19,446 SF | 1806.6 | no fill | — |
| 13 | east-providence-cc-drawings.pdf · p4 | 82 SF | 7.6 | no fill | — |
| 14 | east-providence-cc-drawings.pdf · p4 | 65 SF | 6.0 | no fill | — |
| 15 | east-providence-cc-drawings.pdf · p4 | 81 SF | 7.5 | no fill | — |
| 16 | east-providence-cc-drawings.pdf · p4 | 85 SF | 7.9 | no fill | — |
| 17 | east-providence-cc-drawings.pdf · p4 | 192 SF | 17.8 | no fill | — |
| 18 | kirkwood-east-hall-add2.pdf · p13 | THIS IS A REMODEL OF 50,000 SF ON LEVELS 1 AND 2 OF EAST HALL LOCATED ON THE KIR | 4645.2 | no fill | — |
| 19 | kirkwood-east-hall-add2.pdf · p13 | 13,560 SF | 1259.8 | no fill | — |
| 20 | kirkwood-east-hall-add2.pdf · p13 | 24,200 SF | 2248.3 | no fill | — |
| 21 | nebraska-sidney-rest-area.pdf · p3 | 102- 338 SF | 31.4 | no fill | — |
| 22 | nebraska-sidney-rest-area.pdf · p3 | 101- 103 SF | 9.6 | no fill | — |
| 23 | nebraska-sidney-rest-area.pdf · p3 | 104- 82 SF | 7.6 | no fill | — |
| 24 | nebraska-sidney-rest-area.pdf · p3 | 100- 498 SF | 46.3 | no fill | — |
| 25 | nebraska-sidney-rest-area.pdf · p3 | 106- 82 SF | 7.6 | no fill | — |
