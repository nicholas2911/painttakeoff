# Quick Area benchmark — findings (2026-10-25)

Corpus: 45 public plan sets (sample-plans/corpus, gitignored; list in
sample-plans/corpus-candidates.md). 307 printed room-area labels after
skipping schedule tables, totals and sheets with no readable scale.

How to run: `node bench/profile.mjs` once, then
`node bench/run.mjs [--engine current|v083] [--only file.pdf] [--images N]`.
`quickArea-v083.ts` is the frozen pre-fix engine for A/B runs.

## Results

| engine | all labels: found / ≤10% / ≤25% | trusted-scale pages: found / ≤10% / ≤25% / median miss |
|---|---|---|
| v0.8.3 | 276 / 28 / 74 | 101 / 17 / 47 / 29.7% |
| current (shipped next) | 217 / 28 / 64 | 90 / 18 / 47 / 23.3% |

"Trusted-scale" = pages whose written scale is right (v0.8.3 rooms within
±25% on average, 3+ rooms) — the only fair basis for comparing engines.
Of the 78 labels v0.8.3 "found" that current doesn't, 60 were garbage
fills (>5× or <⅕ the printed area: whole-sheet leaks) that current now
correctly rejects; the other 18 are mostly 1.5–3 m² closets on sheets whose
written scale is 2× off, plus a few total-area labels.

Test note: quickarea-accuracy.mjs re-traced its reference areas each run
and was flaky (clicks before the page settled); references are now frozen.

## What changed in the engine (app/src/measure/quickArea.ts)

- Whole-sheet leaks are rejected ("no room") instead of returned as a room.
- Doorway seal sized from the page scale (closes ~0.9 m gaps; capped 4–24 px)
  instead of fixed 6/12/18 px — fixes room→hall→bathroom leaks on 1:50
  residential plans (Brockworth: 4/8 → within 10% more often).
- "Is this a room" judged after the grow-back, so small rooms survive.

## Round 2 (same day)

**Furniture / thin-line pass** (`absorbThinLinePockets`): re-fill with only
thick (3 px+) lines as barriers and absorb pieces cut off by thin lines
(furniture, dimension lines) when each is ≤12% of the room.

| engine | trusted: found / ≤10% / ≤25% / median miss / bias | all: ≤10% |
|---|---|---|
| v0.8.3 | 92 / 16 / 44 / 29.7% / −13.2% | 28 |
| seal + leak fix | 90 / 18 / 47 / 23.3% / −12.6% | 28 |
| + furniture pass (shipped) | 90 / 24 / 46 / 23.3% / −11.8% | 34 |

vs no furniture pass: 18 labels better, 14 worse (mostly ones already far
over). Known regression: a closet behind a thinly drawn partition can be
pulled in (Michaelschool 6.8 m²: 4% → 22%). A 25% cap was no better and
pulled in more.

**Sheet scale suggestion** (`app/src/pdf/scaleNotes.ts`): the step bar
offers the sheet's written scale ("This sheet says 1:200 @ A3. [Use 1:200]").
A note naming the PDF's own paper size outranks repeated per-drawing labels;
a note for another paper size is corrected (1:100 @ A1 on an A3 PDF → 1:200).
Checked against each benchmark page's true scale (`node bench/scale-check.mjs`):
5 right, 1 doubtful (SUNY — its true-scale estimate is itself shaky), 2 pages
whose scale text is drawn as curves (no suggestion).

## Round 3: CPU and memory

**Quick Area CPU — same pixels, ~10–16× faster.** Stage profile of the old
engine (`node bench/perf.mjs`, 10 real pages): 77% of each click was
`cleanBarrierMap` re-checking every long thin line with full-page arrays and
10 full-page dilation passes. Fixes, all pixel-identical to the frozen
reference (`bench/ref/`; 60 clicks, 0 mismatches; all 307 benchmark results
unchanged):
- dilation / grow-back: one BFS sweep (`dilationDepth`) replaces N
  whole-page passes; one depth map serves every seal width;
- wall-segment rescue and room-pocket checks walk only the few pixels
  around each line/pocket instead of whole-page copies;
- `prepareRoomFinder(img)`: per-page work done once and reused for every
  click on that page (dropped on page change).
Per click: ~1,460 ms → ~90 ms (Node), 956 → 131 ms in the browser even
without per-page reuse; first click on a page ~150 ms.

**Memory.** `.smoke/leak-stress.mjs` (forces full GC, then measures JS heap,
DOM nodes and listeners over repeated rounds of page flipping, Quick Area,
project reopen, quote + invoice): zero growth in every scenario. An apparent
node/listener "leak" was Playwright's `waitForSelector` handles retaining
DOM — the test now waits via locators. Real fix found: pdf.js keeps each
rendered page's operator list until `page.cleanup()`; the page-picker
thumbnails held ~38 MB after creating a project (heap 47 → 9 MB now), and the
viewer now frees the page you leave (flipping all pages: 45 → 11 MB).

## Tried and rejected

- Square (8-neighbour) seal + grow-back to keep rectangular corners: on
  trusted pages better on 15 labels, worse on 19 — noise. Not shipped.

## Known weaknesses (next targets)

1. Partly addressed in round 2: furniture and dimension lines splitting
   rooms. Pieces bigger than 12% of the room still aren't absorbed.
2. Closets behind thinly drawn partitions can be absorbed by that pass.
3. Open-plan areas without doors (utility open to kitchen) merge — inherent;
   the printed split is an invisible line.
4. Remaining bias: fills run ~10–13% under printed areas on correct-scale
   pages (wall-line thickness + corners + the above).

## Product findings

- Many sheets print a scale that's wrong for the PDF ("1:100 @ A1" saved as
  A3 → really 1:200). Users who pick the preset from the note get 4× areas;
  the double-check catches it — worth surfacing harder.
- Done in round 2: the app reads the sheet's scale note and offers it.
- 5 of 50 public sources served bot-check pages instead of the PDF (left out).
- One file is a malformed PDF; the app shows a friendly "wouldn't open" toast.

## Round 3 (2026-12-12): square corners + printed-area check

**Square corners.** The grow-back after the doorway seal was 4-neighbour,
so every convex room corner came back chamfered (≈ D²/2 px lost per
corner — visible as an octagonal fill). growWithin is now 8-neighbour with
no diagonal slip between two blocked pixels.

| engine | trusted: found / ≤10% / ≤25% / median miss / bias | all: ≤10% / ≤25% |
|---|---|---|
| shipped v0.8.4 | 101 / 28 / 53 / 22.0% / −11.8% | 34 / 65 |
| square corners | 102 / 31 / 59 / 18.0% / −9.7% | 39 / 72 |

31 labels better, 19 worse (±3 pts); click time 121 → 110 ms. The research
guess that the ~10% bias is "net vs gross" is only partly true — about 2
points of it was corner chamfering.

**Printed-area check** (`app/src/pdf/areaLabels.ts`, `bench/printed-check.mjs`).
When the room's area is printed on the plan, Quick Area shows it next to
the measurement and offers "Use plan's area". On 113 filled bench rooms the
lookup finds the room's own label 83 times, a neighbour's 7 (all leaks),
none 23 — every "none" is a fill that was itself wrong (0.02–0.5× or
1.6–79× the truth), never a good fill whose label was missed. "2+ printed
areas in a fill that's also >10% too big" flags a leak: 2/68 bad fills,
0/22 false alarms.

## Round 4 (2026-12-22): real construction sets

A 136-sheet fire station (feet and inches, 1/8" = 1'-0") and a county house
plan, opened in the app, plus the 307 corpus rooms and the friends' plan.

**Quick Area.** Fills now run through lines that aren't walls: dashed grid
lines, lone section lines, and dimension lines as long as the size printed on
them (`pdf/planLines.ts`). A click stays on its own side of a wall. The door
seal is 1.0 m (a US 3'-0" door with its frame is 0.98 m).

| engine | corpus: found / ≤10% / ≤25% / leaks >1.5× |
|---|---|
| before | 218 / 39 / 72 / 33 |
| now | 216 / 43 / 83 / 16 |

- The friends' Community Centre fills whole (1,605 sq ft; 1,750 by hand). It
  used to stop at dimension lines (362).
- Sharper drawing (2,200 or 3,000 px) was no clear win and much slower.
- The fire station's printed areas come from its code plan and are not the
  floor between wall faces (room 112: 384 printed, about 299 by hand, 294
  filled), so don't score against them.
- Leaks left: closets 129 and 132 on that plan fill something else.

**Count.** Drawn at up to 4 px a point instead of about 1.7, grey background
left out, and copies compared by the plan's own text (`pdf/countText.ts`).
Repeated printed tags at the default strictness:

| sheet | printed | missed | extra |
|---|---|---|---|
| plumbing | 113 | 1 | 1 |
| foundations | 95 | 0 | 0 |
| power | 128 | 13 | 0 |

The old drawing found hundreds of extra ones. Drawn symbols: 28 of 28 strip
lights; of 25 occupancy sensors boxed one at a time, 19 gave exactly the right
count (18 round or 7 square). Diffusers: 26 of 38 from a clean example, 12 from one
with ducts across it.

**Scale from dimensions.** A verdict now needs an exact fit or a clear
majority. Lengths on seven sheets were within 0.3% of the drawings.

## Round 5 (2026-12-22): the weak spots from round 4

**The bench itself was wrong in places.** `run.mjs` guessed a scale from how the
fills came out, and scored notes, schedules, key plans and labels outside their
rooms as rooms. `audit.mjs` now corrects each of these from the drawing, with
the reason. 223 cases are left of 307, and the scores of rounds 1-4 can't be
compared with these.

**Quick Area.** All three on the corrected 223:

| engine | found | ≤10% | ≤25% | leaks >1.5× |
|---|---|---|---|---|
| before round 4 (main) | | 36 | 75 | 24 |
| round 4 | | 48 | 98 | 5 |
| now | 216 | 81 | 144 | 11 |

- To the wall centres (how many plans print areas): 108 within 10%, 149 within
  25%, median error −2.7%.
- What did it: floor patterns left out; lone thin lines (a bed, a counter, a
  tag's leader) crossed only into floor that has no other room's label and isn't
  far bigger than the room; doors read from their swing and shut
  (`pdf/wallPicture.ts`).
- Leaks went from 5 to 11. On plans that print no areas the size limit is
  tighter: 129 within 25%, 19 leaks (same cases, areas hidden).
- Walls and columns standing in a room count towards its perimeter.
- Still off: closets open to a corridor (fire station 129 fills the corridor,
  132 gives no room), kitchens (counters are cut off), sheets with ducts or
  pipes drawn over the plan (nebraska p33, p36).
- The first click on a page takes 1-3 s, later ones about 0.1 s.

**Count.** Round 4 checked tags and lights only. Outlets were badly wrong: one
plain outlet boxed on the power sheet also counted some 90 slashed, crossed and
hatched ones. Count now goes by the strokes themselves (`measure/strokeKinds.ts`),
and by the picture only for scans and odd drawings. Up to 24 examples boxed of
each kind, mean found and mean wrong (before: 8 examples):

| symbol | on the sheet | before: found / wrong | now: found / wrong |
|---|---|---|---|
| outlet, plain | 73 | 73 / 92 | 72 / 0 |
| outlet, slashed | 47 | 36 / 92 | 47 / 0 |
| outlet, crossed | 14 | 14 / 130 | 14 / 0 |
| outlet, hatched | 19 | 17 / 129 | 19 / 0 |
| outlet, hatched and crossed | 7 | 7 / 151 | 7 / 0 |
| diffuser | 33 | 14 / 0 | 31 / 0 |
| occupancy sensor, round | 18 | 15 / 0 | 18 / 0 |
| occupancy sensor, square | 7 | 7 / 6 | 6 / 0 |

- The answer key was made by sorting the strokes and checked by eye on contact
  sheets, not counted by hand on paper. Five diffusers mostly hidden under ducts
  are left out of it.
- Printed tags: 1,023 on five sheets, 16 missed, 1 extra (as in round 4).
- 0.1 s a count instead of 2-7 s; 135 other sheets in 17 s.
- Nearly the same symbols are shown on the card with their number, to add with a
  click: whether a slashed outlet belongs is the estimator's call.

## Round 6: scans, saves, big plans (2026-12-22)

**Count on scans.** Never tested before, and badly wrong. Three CAD sheets with
known answers were turned into scans (tilted, blurred, dusty, JPEG or black and
white; 200 and 300 dpi), and the real 34-sheet Canadian scan was checked by eye.
Count has its own search for scans now (`measure/scanMatch.ts`). Mean of 2-3
examples each, good 300 dpi scan. "Offered" = counted plus shown on the card as
nearly the same:

| symbol | on the sheet | before: found / wrong | now: found / wrong | now offered |
|---|---|---|---|---|
| outlet, plain | 73 | 71 / 95 | 70.5 / 0 | 73 |
| outlet, slashed | 47 | 29 / 97 | 36.5 / 2.5 | 45 |
| outlet, crossed | 14 | 12 / 107 | 13 / 3.7 | 14 |
| outlet, hatched | 19 | 14 / 120 | 17 / 2 | 18 |
| diffuser (3 sizes) | 33 | 32 / 2 | 2.5 / 0 | 32 |
| occupancy sensor, round | 18 | 18 / 20 | 8.7 / 0 | 18 |
| occupancy sensor, square | 7 | 7 / 9 | 4.3 / 0 | 7 |

- What has a note or a room number behind it is offered, not counted: on paper
  that can't be told from a stroke of its own.
- Still weak: hatched-and-crossed outlets take the crossed ones along (14 of
  them; they are nearly the same once scanned), and faxes (200 dpi, black and
  white, thick pen: 52 of 73 plain ones, 2 wrong), dashed symbols.
- First count on a sheet about 2 s, later ones about 1 s (before: 3-7 s each).

**Saves.** The desktop app kept saves in memory: killed 2 s after the last one,
all of a burst of 40 was gone. Now written out within a second
(`desktop-safety.mjs`). Junk in any saved row no longer stops the app
(`safe-saves-app.mjs`): before, a damaged project list emptied Home for good, one
damaged measurement blanked the app, and empty quote settings looped until it
died.

**Big plans.** 112 sheets, a 115 MB scan and 4,500 walls open and page fine;
backups of them open again. The 115 MB scan opens in 7 s (was 16 s).
