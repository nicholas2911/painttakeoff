# Quick Area accuracy benchmark — engine: current

Run 2026-12-13 17:36 · 45 files · 307 printed room areas · 80 s

| | count | share |
|---|---|---|
| Room found (fill) | 218 | 71% |
| Within 10% of printed area | 39 | 13% |
| Within 25% | 72 | 23% |
| Median error (filled) | -23.7% | |
| Median time per click | 123 ms | |
| Measured to wall centres: within 10% / 25% / median error | 53 / 81 | -15.3% |
| Measured to outside of walls: within 10% / 25% / median error | 52 / 83 | -7.6% |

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

## Worst 0 (crops in sample-plans/corpus/debug/)

| # | file · page | label | printed m² | measured m² | error |
|---|---|---|---|---|---|
