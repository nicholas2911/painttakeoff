# Quick Area accuracy benchmark — engine: current

Run 2026-12-22 18:12 · 45 files · 223 printed room areas · 56 s

| | count | share |
|---|---|---|
| Room found (fill) | 216 | 97% |
| Within 10% of printed area | 81 | 36% |
| Within 25% | 144 | 65% |
| Median error (filled) | -11.1% | |
| Median time per click | 81 ms | |
| Measured to wall centres: within 10% / 25% / median error | 108 / 149 | -2.7% |
| Measured to outside of walls: within 10% / 25% / median error | 85 / 140 | 3.9% |

Skipped labels: 167 in schedules/tables, 25 totals (GFA/GIA/gross/unit), 96 with no readable scale. "No room" means Quick Area found no closed shape (or rejected a whole-sheet leak) — the correct answer when a label isn't inside a room.

## By file

| file | labels | filled | ≤10% | ≤25% | median error | scale |
|---|---|---|---|---|---|---|
| nsw-gregory-hills-ps.pdf | 40 | 40 | 17 | 32 | -11% | page |
| suny-oneonta-alumni-plans.pdf | 40 | 39 | 20 | 27 | -7% | page |
| nl-michaelschool-bg.pdf | 39 | 36 | 18 | 26 | -7% | page |
| nebraska-sidney-rest-area.pdf | 31 | 29 | 4 | 10 | -40% | page, checked |
| pleanala-boherboy-type-h.pdf | 28 | 28 | 5 | 21 | -11% | checked |
| pleanala-house-type-9b.pdf | 16 | 16 | 4 | 10 | -20% | page |
| east-providence-cc-drawings.pdf | 12 | 11 | 4 | 5 | -4% | page |
| haringey-marlborough-rd.pdf | 9 | 9 | 5 | 7 | -9% | checked |
| uk-brockworth-house.pdf | 8 | 8 | 4 | 6 | -3% | page |

## Worst 0 (crops in sample-plans/corpus/debug/)

| # | file · page | label | printed m² | measured m² | error |
|---|---|---|---|---|---|
