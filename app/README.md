# Pricing Toolbox — app

Painting-contractor takeoff/quoting tool. This increment implements
**M1 (PDF plan viewer)** and **M2 (per-page scale calibration)** from
`../ROADMAP.md`. Everything is client-side: no backend, no auth.

## Run it

```bash
cd app
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc -b && vite build (type-check + production bundle)
npm run preview  # serve the production build
```

Requires Node 18+ (developed on Node 22).

## Windows desktop app (Electron)

The same app is wrapped in Electron (100% client-side, no installer,
no code signing):

```bash
npm run electron:dev    # vite dev server + Electron pointed at it (HMR)
npm run electron:dir    # build + package unpacked to app/release/win-unpacked/
npm run electron:build  # build + package portable exe to app/release/
```

The portable artifact is
`app/release/Pricing-Toolbox-<version>-portable.exe` — a single
double-clickable file (it self-extracts to a temp dir on each run, so
first launch takes a few seconds). The unpacked build
(`app/release/win-unpacked/PaintTakeoff.exe` + its folder) starts faster
if you keep it in place.

## Releases & auto-update

Installed copies (the NSIS installer, `Pricing Toolbox Setup <version>.exe`)
auto-update from GitHub Releases via `electron-updater`. The portable exe
does NOT auto-update — it's for USB sticks.

One-time setup: in `app/package.json`, replace the `GITHUB_OWNER`
placeholder in `build.publish.owner` with the GitHub user/org that owns
the `painttakeoff` repo.

Cutting a release (after the repo exists on GitHub):

```bash
# 1. bump "version" in app/package.json
# 2. commit, then tag with the SAME version:
git tag v0.2.0
git push origin main v0.2.0
# 3. .github/workflows/release.yml builds on windows-latest and publishes
#    the NSIS installer + latest.yml + portable exe to a GitHub Release.
```

electron-builder only publishes when the tag's version matches
`package.json` (`--publish onTagOrDraft`). No code signing — expect
SmartScreen warnings until the app builds reputation (or buy a cert later).

What the user sees: on startup the app checks for updates silently. When
one is downloaded, a banner says "A new version is ready — restart to
update" with **Restart now** / **Later** (Later = it installs on the next
quit). No dialogs, no admin rights (per-user install).

Update troubleshooting: every update event is appended to
`%APPDATA%\PaintTakeoff\painttakeoff-updater.log` on the user's machine —
ask the tester to email that file when an update misbehaves.

You can also pass a PDF on the command line —
`PaintTakeoff.exe "C:\path\to\plans.pdf"` opens it on launch.

Notes:
- The window is frameless with a custom title bar (logo, file name,
  minimize / maximize / close) drawn by the app — web builds don't show it.
- Packaged mode serves the app from a privileged `app://` scheme
  (`electron/main.cjs`) rather than `file://`, so ES modules and the
  PDF.js module worker behave exactly like the web build. Don't
  "simplify" this to `loadFile` — the worker breaks under `file://`.
- Nothing is code-signed, so SmartScreen will warn on first run.

## What's implemented

The app opens on a **dashboard**: greeting, a big New Project button, and
recent-project cards (name, company, date, page count, net wall SF, page-1
thumbnail). New Project → details (name/company/notes) → **page picker**
(thumbnail grid, select all/none, "Start with X of Y pages") → viewer shows
only the selected pages ("Page 2 of 4"); the **Pages** toolbar button
reopens the picker mid-project. Projects persist in localStorage
(`pt:v1:projects`) with the PDF bytes in **IndexedDB** — a project reopens
even if the original file moved. Per-page scales and measurements are keyed
by PDF fingerprint + ORIGINAL page index, so subsets and re-selection never
disturb them. Dragging a PDF onto the window drops into the same flow.

The guided UX is aimed at non-technical users: **1. Open a plan → 2. Set the
scale → 3. Measure.** A persistent guidance bar under the toolbar always
says what to do next in plain English; light theme by default with a dark
toggle; a "?" button lists the shortcuts.

### M1 — viewer
- Open a PDF via the **Open Plan** button or by **dropping a file anywhere**
  on the window.
- Pages render onto a canvas with PDF.js at `devicePixelRatio × zoom`.
  During a zoom gesture the existing bitmap is CSS-scaled instantly; a crisp
  re-render fires ~160 ms after the gesture settles.
- **Region rendering**: only the visible window (+35% margin) is rasterized,
  via `PageViewport` offsets — a 36"×48" sheet never becomes a full-page
  high-DPI bitmap. A pixel budget (36 MP) shrinks the margin/scale if needed.
- Rendered regions are kept in a ~160 MB LRU cache; stale in-flight renders
  are cancelled when superseded (rapid paging/zooming stays clean).
- Navigation: big ◀ ▶ buttons with "Page 3 of 15", jump-to-page input,
  ArrowLeft/Right keys; zoom buttons + Ctrl/Cmd+wheel zoom centered on the
  cursor; wheel/scroll pans; drag pans (Move Around mode); Space+drag pans
  in any mode; middle-mouse drag pans; Fit menu (whole page / width).

### M2 — per-page scale calibration
- **Set Scale** mode (`C`): click the two ends of a known dimension, then
  type its real length into big **Feet** / **Inches** boxes — or, in metric
  mode, one **Millimetres** box: type the number as printed on the plan
  (`2520`); a meters value with a unit suffix (`2.52 m`) also works.
  Inches accept fractions (`6 1/2`) or decimals; the forgiving text parser
  (`24' 6"`, `7500 mm`, …) still runs underneath. A live plain-English
  preview ("= 24 ft 6 in" / "= 2520 mm (2.52 m)") confirms the entry.
- Scale is stored **per page** as `{ pointsPerMeter, verified, method,
  axisCheckPassed, timestamp }` — PDF points per meter, in page space, so it
  is immune to zoom/pan and page switches.
- After setting the scale (or choosing a preset) you are offered a
  **Double-check**: measure one more known length, ideally perpendicular;
  if it deviates >2% from what you enter as expected, a plain-language
  warning explains the likely stretched scan / wrong scale and the page
  stays **not confirmed** until a check passes.
- **Common scales…** menu per page, labeled in trade language. Imperial:
  1/4" (1:48), 1/8" (1:96), 1/2" (1:24), 3/16" (1:64). Metric, ascending:
  1:20, 1:25, 1:30 (elevations), 1:40, 1:50, 1:75 (floor plans), 1:100,
  1:200 — plus **Custom…** (metric ratio 1:N, or imperial X inch = 1 foot,
  fractions OK). Presets apply unconfirmed and lead into the same
  double-check flow.
- New documents open at **fit-page** — the whole first sheet is visible
  immediately.
- Toolbar badge states: green **Scale is set ✓**, amber
  **⚠ Scale not confirmed — fix** (click it to run the double-check at any
  time), gray **No scale on this page**.
- Per-page scale persists in `localStorage` keyed by the PDF fingerprint +
  page number (`pt:v1:scale:*`) — reopening the same file restores
  calibration.
- Right-click or Esc cancels any in-progress action.

### Quoting (Price Book → Quote → Excel → Invoice)
- **Price Book** (`$` button in the toolbar): every quoting rate, editable
  and persisted (`pt:v1:pricebook`) — loaded labour rate, production
  rates (cut & roll / roll only / spray / textured), second-coat factor,
  prep share, coverage, paint price by grade, coats, waste, trim rate,
  margin, and optional heavy-prep / high-ceiling adders. **Reset to
  Ontario defaults** restores the research values from ESTIMATING-SPEC.md.
- **Quote** (toolbar button): turns the whole project's measurements into
  a quote per the spec's quantity model — net wall SF (after openings) →
  gallons (material SF ÷ coverage × waste), labour hours (coats with
  second-coat factor + prep share), cost, and price = cost × (1+margin).
  Ceilings use roll-only production; trim is priced per LF. A grouping
  toggle — **Whole project | Per room | Per page** — switches between the
  aggregated view and grouped breakdown blocks: one block per named
  measurement/room (custom names shown, auto labels like "Wall 1"
  otherwise) or one per PDF page (original sheet number), each with net
  SF, gallons, labour hours, cost, and a group subtotal. Openings stay
  where they were assigned — room-assigned openings deduct inside that
  room's block; page-level (unassigned) openings land in a "Not tied to a
  room" block in per-room mode. Group subtotals always sum exactly to the
  grand total (the pricing math is linear in every quantity). The view
  still shows paint to buy, labour, and the big **QUOTE PRICE**.
- **Sanity cross-metrics** on every quote: price per SF of wall, price per
  SF of wall **per coat** (walls only — isolates the paint economics from
  ceilings/trim/heavy-prep; hidden in Simple mode, see below), price per
  SF of floor (measured room floors if available, else wall ÷ 3 with the
  assumption shown), labour share, gallons total. Out-of-band values get
  an amber plain-English warning ("check your scale and ceiling heights").
- **Simple $/SF wall pricing** (Price Book → **Wall pricing** tab,
  Detailed | Simple): Simple charges one flat all-in $/SF rate for walls
  (labour + materials + margin in one number) instead of the labour/paint
  buildup. Ceilings, trim, and heavy prep are unaffected either way —
  only the wall category switches.
- **Quote options** (in the Quote view itself): paint grade, heavy prep,
  and the high-ceiling/lift adder can be flipped right on the quote —
  these are **per-project overrides** (`pt:v1:quoteoverrides:*`) that
  start from your saved Price Book but never write back to it, so other
  projects keep your defaults. "Reset to defaults" clears the override.
- **Manual add-ons**: drop any Price Book rate onto a quote as its own
  line — paint (by grade), trim, heavy prep, labour hours, or a flat
  dollar amount — with a quantity and label, priced at the same rate +
  margin as the rest of the quote (flat amounts aren't marked up again).
  Saved per project (`pt:v1:addons:*`); add/remove freely.
- **"How we got this price"**: a collapsible plain-English walkthrough
  under the quote, citing the actual Price Book numbers and quantities
  for every category plus each add-on, ending in the same cost → price
  the quote shows.
- **Export to Excel** (SheetJS): a three-sheet `.xlsx` — Measurements (one
  row per measurement per page + page totals, custom names included),
  Quote (line items, add-ons, cross-metrics, price-book snapshot for
  audit — including any per-quote overrides), and
  Breakdown (grouped rows matching the quote view's current grouping —
  whole project / per room / per page — with a subtotal per group and a
  grand total), named `<plan>-quote-<date>.xlsx`.
- **Create invoice** (from the Quote view): a prefilled, fully editable
  invoice — project/company header with logo slot, auto-incrementing
  invoice number (INV-0001…), line items from the quote breakdown,
  subtotal, configurable tax rows (any label + rate %; one "HST 13%" row
  prefilled as a starting point — rows can be toggled off, deleted, or
  added, e.g. GST 5% + PST 7%), total, and a payment-terms note. Everything is click-to-edit; totals auto-update from the lines and
  manual overrides are flagged "(edited)". Save as PDF writes a clean
  letter-size PDF to Downloads in the desktop app (browser print on web).
  The last draft per project persists (`pt:v1:invoices:*`); the counter is
  `pt:v1:invoice-counter`.
- **Project cards** on the dashboard open an action sheet: **Open project**,
  **Go to quote**, **Edit details** (name/company/notes), **Delete project**.
### Measurements (lengths, ceilings, rooms, openings)
- **Measure** mode (`M`): chain measuring with a kind picker in the
  guidance bar — **Wall** (default), **Trim** (length only, per LF), or
  **Ceiling** (closed polygon → area). Click to add points (they **snap**
  to existing vertices, ring indicator), double-click or **Enter**
  finishes, **Ctrl+Z** undoes a point (or, when not drawing, removes the
  most recent measurement on the page), Esc cancels. **Left-drag always
  pans the plan, in every mode.** Ceiling polygons close and compute area
  on double-click — or **Alt+drag a rectangle** for a quick box ceiling.
  Finished measurements stay drawn and persist per page
  (`pt:v1:measure:*`); pre-0.4 items migrate as kind=wall.
- **Openings** mode (`O`): click a door/window on the plan, pick
  **Door / Window / Slider** (defaults 21 / 15 / 40 sq ft — editable in
  the panel's "Default sizes" row, `pt:v1:opening-sizes`; any pin's size
  is editable too). Pins deduct from the page total by default, or can be
  assigned to a specific wall/room row. A per-page **"Deduct openings"**
  toggle (default ON, `pt:v1:pagesettings:*`) pauses deductions without
  deleting pins.
- **Measurements panel**: collapsible sections — Walls (per-row editable
  ceiling heights, wall area), Rooms (Quick Area), Ceilings, Trim,
  Openings (sizes, assignment, deduct toggle). Sticky totals footer:
  **Gross wall area − Openings = Net wall area** (the quote number, shown
  prominently), plus trim LF and ceiling SF. Rename on click or
  double-click (pencil hint on hover, hint placeholder in the field), a
  one-time guidance-bar tip after the first measurement points this out,
  and a **"Show names on the plan"** toggle draws names (with sizes) as
  the canvas labels. Custom names flow into the per-room quote breakdown
  and the Excel export. Trash per row, Delete key for the selected row.
- **Scratch overlay** (toolbar **Overlay** button): a second, independent
  measurement layer for the current page — draw on it with any tool and
  nothing you add ever counts toward that page's totals, the quote, or
  the Excel export. The real measurements stay visible underneath,
  dimmed to a user-set opacity (the slider in the banner that appears
  while it's on), so you can trace against them. Turns off automatically
  when you change pages. Persisted per page (`pt:v1:scratch:*`).
- **Edit ▾ menu** (toolbar): **Undo** and **Clear** act on whichever
  layer is active — the scratch overlay while it's on, otherwise the
  real measurements — so the same controls work for both. Clear needs a
  second click within 3s to confirm. **History** opens a list of the
  last ~20 states for the current page + layer, newest first, each with
  a one-click **Revert to here** (in-session only; resets on restart —
  not a saved checkpoint system).
- **Color language**: every measurement kind has a fixed color, on the
  plan and in the panel (per-row dots + a legend at the panel bottom) —
  blue = walls, violet = ceilings, amber = trim, green = Quick Area
  rooms, red family = openings. Colors derive from the kind at render
  time, so saved measurements pick them up with no data change.
- **Panel filters**: kind chips (All | Walls | Ceilings | Trim | Rooms |
  Openings) and a page dropdown (All pages | every project page by name).
  Filtering narrows the rows and adds a plain-English filtered total
  ("Showing walls only — total wall area X"); the grand totals stay
  visible but muted. Cross-page rows jump to their page when clicked.
  Filter state is session-only.
- **Tool presets**: in Measure mode, "Save as preset" stores the current
  kind + ceiling height as a one-tap chip (auto-named "Wall · 8 ft",
  double-click a chip to rename, ✕ deletes, cap of 8). Persisted globally
  (`pt:v1:presets`).
- **Page tools**: the ✎ next to the page input names a sheet (e.g.
  "A3 – Party Room") — shown in the toolbar, the panel's page dropdown,
  and per-page quote groups. The **Fit ▾** menu's "Rotate page 90°"
  rotates the sheet; measurements, openings, Quick Area masks, and scale
  stay attached (stored coordinates are transformed at render/input time;
  raster work stays in the original orientation). Both persist per
  original page in `pt:v1:pageprops:*`.
- **Click-a-dimension calibration**: in Set Scale mode, clicking the
  written dimension on a vector plan (e.g. "12270" or 24'-6") reads it
  via the PDF text layer and prefills the length boxes — the user always
  confirms; scanned PDFs silently stay manual. Misreads are hard to miss:
  the exact text item gets an orange highlight box on the plan while the
  modal is open, the modal quotes the raw string ("Read "12270" from the
  plan (highlighted)…"), typing over the value clears the highlight and
  switches the line to "Edited manually", and implausible reads
  (< 100 mm or > 100 m — or digit text that isn't a dimension, like a
  page number or "A3") are rejected with a "that didn't look like a
  dimension" toast instead of prefilling. The unverified badge +
  double-check prompt after Set Scale remains the second net.
- **Quick Area** mode (`A`): click inside a room — a flood fill on a
  downscaled raster of the page estimates floor area and a rough perimeter.
  The barrier map is **cleaned** first: connected-component analysis keeps
  the wall network (plus elongated wall segments broken by overprinted
  text) and removes letters, tags, fixture outlines, hatching, dashes and
  dimension lines, so the fill covers the whole room instead of splitting
  around interior content. Door openings are sealed with a scale-adaptive
  dilation (escalates only if the result looks like a leak), and the floor
  area comes from the fill with interior holes filled back in — text and
  fixtures never reduce it. **Cut out an obstacle** clicks inside an
  enclosed island; **Draw a cut-out** traces a polygon by hand — both show
  in **red** and persist with the saved room. The result card gives rough
  wall area (perimeter × editable ceiling height); every number editable.
  Always labeled "rough" — it is flood fill, not AI.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `V` / `C` / `M` / `A` / `O` | Move Around / Set Scale / Measure / Quick Area / Openings |
| `←` / `→` | Previous / next page |
| `+` / `-` | Zoom in / out |
| `Enter` or double-click | Finish a measurement chain |
| `Ctrl` + `Z` | Undo last point · remove latest measurement |
| `Delete` | Remove the selected measurement |
| `Space` (hold) | Pan with drag (extra — left-drag always pans) |
| `Esc` | Cancel whatever is in progress |
| `Ctrl` + wheel | Zoom centered on cursor |

## Manual testing with `../sample-plans/`

- `residential-permit-chicago-townhouse.pdf` (15p, 1/4"=1'-0", vector) —
  best first test: Calibrate on a written dimension, run the perpendicular
  check, then Measure walls. Try the 1:48 preset instead and verify it.
- `commercial-school-bid-set-princeton.pdf` (~30 MB, 36p, mixed scales) —
  the big-file stress test: rapid paging, deep Ctrl+wheel zoom on the
  36"×48" sheets, per-page scales on detail sheets vs floor plans.
- `scale-only-student-housing-aau.pdf` (156p, 1:50, no written dims) —
  use the 1:50 preset, then verify against a nominal 3'-0" door.
- `residential-scan-radford-ideal-homes-1909.pdf` (128p raster scan) —
  calibrate, then do the perpendicular check; the anisotropic scan stretch
  should trip the >2% warning on some pages.
- `commercial-ag-science-missouri-bid-set.pdf` — has the finish schedule
  used in later milestones.
- `residential-habitat-page-street-cd-set.pdf` (59p) — large residential
  set, good for paging/render-cache behavior.

## Structure

```
electron/   main.cjs       (window, app:// protocol, CLI-arg PDF open, IPC)
            preload.cjs    (contextBridge: window.painttakeoff)
src/
  pdf/      pdfDocument.ts  (worker setup, file loading, fingerprint)
            pageRenderer.ts (region rendering, LRU bitmap cache, cancel)
            projectStore.ts (project meta + PDF bytes in IndexedDB)
  measure/  units.ts        (length parsing/formatting, all math in meters)
            presets.ts      (scale presets, ratio <-> points-per-meter)
            scaleStore.ts   (per-page scale state, pt:v1:scale:*)
            measureStore.ts (per-page measurements, pt:v1:measure:*)
            floodfill.ts    (Quick Area: barrier map, flood fill, cutouts)
  components/
            Viewer.tsx      (camera state, render scheduling, page rasters)
            Overlay.tsx     (interaction + drawing layer: picking, chain
                             measure, finished measurements, area overlays)
            Toolbar.tsx     (nav, zoom, modes, presets, units/theme/? toggles)
            StepBar.tsx     (the always-on "what to do next" bar)
            Dashboard.tsx   (start screen: greeting + recent projects)
            NewProjectModal.tsx  (name/company/notes + PDF)
            PagePickerModal.tsx  (lazy thumbnail grid, page subset)
            MeasurementsPanel.tsx (per-page list, rename, totals)
            QuickAreaCard.tsx     (rough room result + cutouts)
            Modals.tsx      (Set Scale, double-check, custom scale, shortcuts)
            icons.tsx       (inline stroke icons, no icon library)
  App.tsx                   (guided-flow state machine, keyboard, drag&drop)
```

## Known limitations (to be addressed in later milestones)

- No snapping to vector geometry when picking calibration points.
- The axis check does not enforce perpendicularity of the picked segment —
  it only compares lengths (per spec).
- Scale state persists, but measurements/projects do not (that is M8).
- Raster scans render whole-page images; very deep zooms on the 1909 scan
  may take a moment on the first render of a region.
