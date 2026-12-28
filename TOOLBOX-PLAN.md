# Tool Box plan

Working name "Tool Box"; the real name comes later. Status: planning, no code
changed yet. Written 2026-12-20 from the v0.9.0 code.

## What Nicholas decided

- **A main app, not a paint app.** Welcome screen and sign-in (sign-in can come
  later) lead to a portal with only the tools the company pays for. Painting is
  one tool, not the engine.
- **Each trade is a tool.** Paint, Drywall, Flooring, Electrical, Plumbing… A
  painter pays for Paint and sees only Paint; an electrician sees only
  Electrical. A company can own several.
- **Companies work alone.** No sharing between companies. Two companies can have
  the same floor plans; each one's tools price only its own work.
- **Pricing:** every single tool costs the same; extra tools and add-ons cost
  extra. Amounts need research first.
- **Desktop app first**, built and proven before anything else. Sign-up,
  payments and account management live on a **website**; the app only signs in
  and unlocks what was paid for.
- **Trades before accounts.** Build and test the trade tools first. No sign-in,
  accounts or payments until Nicholas is happy with the tools and decides to
  start beta testing with other trades (phase 5).
- On hold: name, final prices, code signing (they land in phase 5).

## Principle: measure once, each tool prices it

The Tool Box owns the plans and everything measured on them. A tool never owns
a measurement; it reads the measurements it understands and prices them its own
way. One company with Paint and Drywall measures a wall once: Paint prices it
as 2 coats of PT-1, Drywall prices it as board, studs and finishing.

```
Tool Box (core)                       Tools (paid, each separate)
─────────────────────────────         ─────────────────────────────────────
Welcome · sign-in · home · projects   Paint     kinds, price book, quote,
Plans, sheets, scale + checks                   G/B/B, proposal, work order
Measure: run, area, count, Quick Area Drywall   wall types → board/studs/mud
Openings, rooms, wall heights         Flooring  room floor + finish codes,
Symbol finding, page names                      waste, seams, base
Undo, history, saved, backup          Electrical symbol counts, assemblies,
Business profile, taxes, invoices               runs + drops, labour units
Shortcuts, totals bar, export plumbing …        (and so on)
Entitlements: which tools are on
```

## How the code stands today (v0.9.0)

From a full read of `app/src` (details: see the survey notes in the session).

- About **half the app is already core**: PDF loading, scales and checks,
  floodfill/Quick Area, symbol matching (`measure/symbolMatch.ts` — useful for
  Electrical later), projects, backup (`projectFile.ts` is already
  tool-agnostic), invoices, business profile, Viewer, title bar, updater.
- **Paint-only:** all of `quote/` except `business.ts`, plus QuoteView,
  PriceBookModal, ProposalView, WorkOrderView, PaintCodesModal, TemplateModal,
  `measure/exterior.ts`.
- **Mixed (the real work):** `App.tsx` (3,847 lines, one component — roughly
  40% paint state and handlers), `MeasurementsPanel.tsx` (written around walls,
  trim, ceilings), `MeasureMenu.tsx`, `Overlay.tsx` (colours and the
  ceiling-only Alt box), `kindColors.ts`, `toolPresets.ts`, `TotalsBar.tsx`,
  `Toolbar.tsx`, shortcuts, `styles.css`.
- **Data model:** a measurement's `kind` is geometry (run, polygon, room,
  opening, count). The paint meaning rides on extra fields: `purpose`, `sides`,
  `paintCode`, `countAs`. Good news: geometry and meaning are already separate;
  they just need a namespace per tool.
- **Bug found while mapping:** `deleteProjectData` only clears three of the
  seven per-project paint keys, so deleting a project leaves its paint codes,
  proposal wording, Good/Better/Best and work-order notes behind. Fix in phase 0
  by deleting every key that names the project, the way backup already finds
  them.
- **No licensing code exists yet.** The Electron side has no file dialogs, no
  sign-in; auto-update is electron-updater from GitHub releases.

## The tool interface (sketch)

Each tool is a folder (`src/tools/paint/`, `src/tools/drywall/`, …) that
exports one definition. The core only talks to tools through it.

```ts
interface TradeTool {
  id: ToolId;                    // 'paint' | 'drywall' | …
  name: string; color: string; icon: IconName;

  // What you can measure with this tool on: each choice maps to a core shape.
  measureChoices: { id: string; label: string; shape: 'run' | 'area' | 'count';
                    meaning: CoreMeaning /* wall, ceiling, floor, edge, device… */ }[];

  // Extra fields this tool keeps on a measurement, under m.tools[id].
  attributes?: { menu: Component; panelColumn?: Component };

  // Pricing: quantities from the shared measurements, then linear priced lines.
  quantities(project: ProjectView): ToolQuantities;
  price(q: ToolQuantities, book: ToolPriceBook): PricedLine[];   // sums exactly

  priceBook: { defaults: ToolPriceBook; editor: Component };
  views: { id: string; label: string; component: Component }[];  // quote, proposal…
  totals(q): TotalsChip[];          // for the bottom bar
  shortcuts: ShortcutDef[];         // merged into the ? list automatically
  projectKeys: string[];            // per-project storage prefixes (backup, delete, templates)
  invoiceLines(q, book): InvoiceLine[];
}
```

The core keeps a **registry** of tools and an **entitlements** check
(`hasTool(id)`). The workspace shows a tab per owned tool used in the project.

**Measurements in one place, meaning per tool.** Core meanings (a run is a wall
with a height, an area is a ceiling or a floor, a count is a symbol) live on the
measurement. Tool-specific choices (paint code, drywall wall type, electrical
assembly) live under `m.tools.paint`, `m.tools.drywall`… so tools never collide
and a tool you stop paying for leaves its data intact.

## Phases

Each phase ends with the full smoke suite green and a release that friends can
use. Painters never lose work at any point.

### Phase 0 — small fixes (days)
- Fix the project-delete key leak.
- Add a test that opens projects saved by older versions (0.5 → 0.9) so every
  later phase proves old jobs still open and price the same.

### Phase 1 — pull Paint out behind a tool boundary (largest, riskiest)
No visible change. Order:
1. Create `src/tools/` with the `TradeTool` type and a registry holding only Paint.
2. Move the kinds registry (`exterior.ts` choices, `kindColors`, presets) behind
   `paint.measureChoices`; Viewer/Overlay ask the registry for colours.
3. Move measurement fields into `m.tools.paint` with a read-old-fields
   migration (old files keep opening; nothing is rewritten until saved).
4. Split `MeasurementsPanel` into a core list (runs, areas, rooms, openings,
   counts) plus tool-supplied columns and totals.
5. Move `quote/` (minus `business.ts`) and the paint views into
   `tools/paint/`; App reads quote, proposal, work order through
   `paint.views`.
6. Split App.tsx: paint state and handlers into a `usePaintTool` hook; the
   shell keeps plans, measuring and modes.
7. Shortcuts, totals bar, toolbar buttons and per-project keys come from the
   registry.

Each step is its own commit and can ship on its own. Gate: identical quote
totals on the sample plans before and after (the bench already records them).

**Done (branch `phase-1-paint-tool`, not pushed; 2026-12-20):**
- 1.1 done (4dceb41): Paint's files moved into `src/tools/paint/`; `business.ts`
  went to `src/invoice/`.
- 1.2 done (a3a7cdb): `TradeTool` contract + registry; measure choices, their
  colours and groups come from the tool.
- 1.3 done (8a83a4e): tool data lives under `m.tools.<tool>`. Decision: only
  the paint code moved (`m.tools.paint.code`). Purpose, sides and count-as stay
  core, because every trade reads them (a wall is a wall to drywall too).
  Old files are converted in memory on load.
- 1.4 done (fbe3dfb): `usePaintTool` hook holds Paint's state, pricing and
  windows. App gives it a small `PaintHost`; App.tsx went from ~3,900 to
  ~3,550 lines.
- 1.5 done (c6726a2): the measurement list and right-click menu take slots
  (`rowExtra`, `panelExtra`, `extra`) that Paint fills; `fmtMoney` is core.
- 1.6 done (120c262): the list's Outside section and chip come from the
  tool's labelled choice groups; Paint writes the filter's totals line.
- 1.7 done (7f725e6): job templates are core (`src/templates.ts`); each tool
  lists its per-project keys and describes its parts.
- 1.8 done (723d724): the dashboard card's line ("1,024 sq ft net walls")
  comes from `TradeTool.projectCardLine`.
- 1.9 done (3704952): App talks to the active tool through `ToolHost` /
  `ToolSession` (main + settings windows, its keys, totals-bar numbers, job
  price, invoice lines, list/menu slots, windows). Session hooks are listed
  in `tools/sessions.ts`, apart from the light `TradeTool` definitions, so
  unit tests and core helpers never load a tool's windows.
- Result: no core file imports `tools/paint`. Full suite 41/41 and golden
  totals unchanged after every step.
- Left for Phase 2 on purpose: the toolbar's "Price book" / "Quote" button
  labels and the totals bar's shape (walls / ceilings / trim / doors /
  windows / outside) are still Paint-shaped; they become the per-tool tab
  in the Phase 2 workspace. `MeasureChoice` is still Paint's choice ids,
  and the Count card's "Doors & frames" wording is Paint's.

### Phase 2 — the Tool Box shell
- Welcome screen (no sign-in yet); home with "Your tools", recent projects,
  "More tools".
- Project workspace with a tab per tool (Measure · Paint · …).
- Tools page. Which tools are on comes from a local setting for now
  (everyone has Paint; a hidden developer switch turns others on). No accounts.
- Designs: the "Tool Box app screens" canvas.

**Done (branch `phase-2-shell`, 2026-12-20):**
- Nicholas chose: the welcome screen shows at **every launch** (it becomes
  the sign-in page in phase 5). Automated test browsers skip it
  (`navigator.webdriver`) unless the address has `?welcome`.
- Tool tabs in a project: decided they appear **only once a second tool is
  on**, so painters see no change. Moved to phase 3: with one tool there is
  nothing to switch to or test.
- `tools/catalogue.ts`: every planned trade in build order (built ones from
  the registry). `tools/switches.ts`: which tools are on (`pt:v1:tools-on`;
  Paint always), and the hidden developer switches (`pt:v1:dev-tools`).
  Changes apply on restart, because each on tool's session hook is called
  every render and the list can't change while the app runs.
- Welcome screen, "Your tools" and "More tools for your Tool Box" on Home,
  and a Tools page (Esc or ← Home goes back). Five clicks on the version
  number there show the developer switches.
- Test: `.smoke/toolbox-shell-app.mjs`.

### Phase 3 — the second tool (proves the boundary)
Also brings the tool tabs (Measure · Paint · Walls & Ceilings) into the
project workspace, shown only when two or more tools are on, with the
toolbar's Price book / Quote buttons, totals bar and Count card wording
moving onto each tool's tab.
**Walls & Ceilings** (drywall, framing, insulation, acoustic ceilings) is the best first test: it reads the same walls and rooms Paint
uses and adds wall types, board/stud/mud quantities and its own price book. If
it fits without touching Paint, the design holds. Flooring is the
alternative (room floor areas from Quick Area).

**Done (branch `phase-3-walls`, 2026-12-20):**
- The boundary held: Paint's pricing wasn't touched. Paint only changed to
  take its Wall and Ceiling from the core (`tools/coreChoices.ts`, shared by
  both tools: measure once) and to word its own totals bar.
- Several tools run at once: App reads the tools that are on once at
  start-up and runs every one's session hook; `registry.ts` keeps the tools
  in use and the tab showing. With two or more on, the toolbar shows a tab
  per tool (Paint · Walls & Ceilings). The tab decides the step bar's
  choices, the main button (Quote / Estimate) and Q, the rates button, the
  totals bar, the list's pickers and the right-click menu's chips. The last
  tab is kept (`pt:v1:tool-tab`). The list keeps every tool's sections.
  Decided: no separate "Measure" tab — measuring is the same on every tab.
- `tools/walls/`: wall types (A, B, C… per project, `pt:v1:walltypes:`) with
  wood or steel studs, spacing, layers, board, insulation, finish level and
  height past the ceiling; ceiling types (drywall, or 2×2 / 2×4 tile and
  grid). An untagged wall counts as the first type; a room's ceiling counts
  only when one is picked. `estimate.ts` turns walls, rooms, ceilings and
  openings into studs by length, plates/track, sheets per board, screws,
  tape, mud, corner bead, batts, tile cartons, mains, tees, wall angle and
  hangers, plus labour hours, by scope. Rates in `pt:v1:walls-pricebook`,
  all starting values (the window says so).
- Rooms give board and finishing but no studs (shared walls would count
  twice); openings come off the wall they're on (every face, +2 jamb
  studs) or are shared across the page's walls.
- Each tool keeps its own invoice per project (`pt:v1:invoices:<id>` for
  Paint as before, `…:<id>:walls` for Walls & Ceilings).
- Tests: `.smoke/walls-unit.mjs` (the maths, by hand) and
  `.smoke/walls-app.mjs` (tabs, tagging, windows, invoices, restart).
- Left for later: a proposal and Excel export for Walls & Ceilings, bags
  and bundles for batts, board above the ceiling at a lower finish level,
  and a room finish record shared by all tools (core upgrade 9).

### Phase 4 — the rest of the trades
In the build order under "Trades" below (Flooring & Tile, General Contractor,
Exterior, Electrical, Plumbing, Concrete & Masonry, HVAC), each on the same
interface. Still no accounts: tools are switched on locally, and Nicholas and
his friends test them on real jobs.

**Flooring & Tile — done (branch `phase-4-flooring`, 2026-12-21):**
- Core first: a tool now only sees and prices the measure choices it lists
  (`toolKnows` in `measure/choices.ts`; App hands each tool its own view of
  the pages). Before, Paint and Walls & Ceilings treated any closed shape
  that wasn't a deck as a ceiling, so a floor would have been painted.
  Closed shapes and runs now take any tool's choice id (`ShapePurpose`,
  `RunPurpose`); each choice can carry its own step-bar hint; shapes are
  tinted in their choice's colour (ceilings unchanged); a tab with no Wall
  starts on its own first choice.
- `tools/flooring/`: Floor (a shape) and Tile wall (a run with a height) in
  a Flooring section; Quick Area rooms count as floors. Per-project finish
  codes (`pt:v1:floorcodes:`: LVP-1, T-1, CPT-1, SV-1 floors, T-2 wall
  tile) with kind, pattern, tile size, product price, carton or roll width,
  underlay, base and prep; untagged rooms take the first floor finish,
  None leaves one out. Estimate: cartons with pattern waste; carpet and
  sheet vinyl as strips off the roll (equivalent rectangle, the cheaper
  way, trim per strip, seams); thinset and grout by tile size; backer,
  membrane, foam, pad, tack strip, seam tape, adhesive, patch; base from
  perimeter less doorways in rolls or lengths; one transition per door or
  slider on a floored page. Finish schedule, material list and labour in
  the printable estimate. Rates in `pt:v1:flooring-pricebook`.
- Tests: `.smoke/flooring-unit.mjs` (68 hand-worked checks) and
  `.smoke/flooring-app.mjs` (three tabs, Paint and Walls prices unchanged
  by floors, pickers, windows, own invoice, restart).
- Left for later: a carpet seam drawing on the plan, real room shapes for
  the strip fill (rooms are flood fills with no outline), transitions only
  where finishes change, stair treads, and a proposal/Excel export.

**General Contractor — done (branch `phase-4-gc`, 2026-12-21):**
- Core first: a tool can roll up the others (`TradeTool.rollsUp`). Its
  session runs after theirs and gets their live prices and what they cover
  (`ToolHost.trades`), so any wall, floor or rate change moves the bid.
  Floor moved to `tools/coreChoices.ts`, shared with Flooring. A tool can
  clean what a job template keeps (`forTemplate`). With four or more tools
  on, tabs use short names (Paint · Walls · Flooring · GC), so the toolbar
  stays on two rows at 1500 px.
- `tools/gc/`: own-work choices no other tool prices (Wall to remove, Area
  to strip, Cabinets). One bid per project (`pt:v1:gcbid:`) of lines in 13
  plain building phases (no CSI numbers: their list is licensed): trade
  tools' prices, subs, own work and site costs (quantity typed, from the
  job length or read off the plan), allowances, and options priced beside
  the bid. Subs compare quotes side by side with our figure for what each
  left out; the lowest like-for-like total is used until one is picked; a
  budget stands in until then. Subs with no price are named, and a sub plus
  our own tool on the same work warns.
- Markup: contingency, then overhead, then profit, as markup or margin.
  Decided: a trade tool's price already has its own markup, so it goes in
  as is unless ticked; allowances too, so the client sees one number.
- Client bid: price by phase (can be hidden), tax, allowances, options, not
  included, terms, signature; never costs, markup or sub names. Invoice has
  one line per phase. Templates never keep sub quotes or budgets.
- Tests: `.smoke/gc-unit.mjs` (hand-worked, plus 2,000 random bids to the
  cent) and `.smoke/gc-app.mjs`.
- Left for later: change orders, progress billing against the schedule of
  values, credits (deduct options), room-by-room view, Excel export, PST
  buried in material costs, cost codes of the user's own.

**Exterior — done (in main, 2026-12-22):**
- Core first: siding, soffit and fascia moved to `tools/coreChoices.ts`,
  shared by Paint and Exterior. A shape can take doors and windows
  (`MeasureChoiceDef.openings`, for gables). Each tool's view of a page now
  comes from `itemsFor` (`measure/choices.ts`): a door placed on something
  the tool doesn't price still counts as a door but takes nothing off its
  walls. Before, a window on siding came off Walls & Ceilings' inside walls.
- `tools/exterior/`: Outside (Siding, Siding area for gables on elevations,
  Soffit, Fascia, Gutter) and Roof (Roof slope, Eave, Rake, Ridge, Hip,
  Valley). `geometry.ts` holds the slope maths: slopes and rakes × √(1 +
  (pitch/12)²), hips and valleys × √(1 + pitch²/288). Edges take the pitch
  of the slope they touch, piece by piece; a slope takes the job's usual
  pitch until it has its own.
- Per project (`pt:v1:exterior:`): products (S-1, S-2, ST-1, R-1, R-2),
  which parts the job includes, pitch, overhang, ice-and-water rule
  (Canada, US, none), storeys, tear-off, vents and boots, and typed corner,
  downspout and waste overrides. Templates keep the products and pitch, not
  the house's counts. Rates in `pt:v1:exterior-pricebook`.
- Estimate: boxes, bundles, starter, J-channel, corner posts per corner,
  wrap, drip edge, caps, membranes, valley metal, gutters with corners, end
  caps and downspouts; labour slowed by storeys and roof pitch. Warns about
  shingles under 4/12, missing edges, unplaced windows and no gutters.
- Tests: `.smoke/exterior-tool-unit.mjs` (hand-worked, plus 500 random
  houses) and `.smoke/exterior-tool-app.mjs`. (`exterior-unit` is Paint's
  outside work.)
- Left for later: Paint pricing gables drawn as Siding area, flat roofs
  (membrane, tapered insulation), finding edges from the slopes by itself,
  good-better-best options, wall flashing traced on the plan, French.
- To check with a roofer: the ice-and-water rule. It follows the 2012
  Ontario wording; the 2024 code wasn't confirmed.

**Electrical — done (in main, 2026-12-22):**
- Core first: Count can look for the same symbol on the project's other
  sheets (every tool has it). Each sheet gets its own count, linked by
  `foundFrom`; it follows the original's name and tags until it is changed
  by hand (`measure/foundCounts.ts`). A tool can price counts its own way
  (`ownCounts`, `countPicker`, `countColor`).
- `tools/shared/`: the rates window, estimate page and price lines every
  trade can use. Exterior moved onto them; Walls, Flooring and GC still have
  their own.
- `tools/electrical/`: Circuit, Home run, Feeder and Low voltage runs, and
  counts linked to a device. Per project (`pt:v1:electrical:`): devices
  (price, box, hours, mounting height, drops, bought by others), wire (cable
  or pipe with wires, or an average length per device), breakers, working
  conditions, permit. Rates in `pt:v1:electrical-pricebook`.
- Lengths: the plan's runs, plus drops from above the ceiling to each
  device's height, drops at the panel, slack and waste. The estimate shows
  what was added. A home run can carry several circuits: one cable each, or
  one pipe with a shared ground.
- Warns about unlinked counts, missing runs, breakers, panel, prices and
  hours. It never says a wire or breaker size meets code.
- Tests: `.smoke/electrical-unit.mjs` (hand-worked, plus 500 random jobs)
  and `.smoke/electrical-app.mjs` (a generated three-sheet plan).
- Left for later: reading the symbol legend and panel schedules, finding
  symbols drawn at another size or an odd angle, assemblies of the user's own,
  circuit numbers, voltage drop, Excel export.
- To check with an electrician: labour hours and prices are starting
  guesses, not from a labour manual. The sheet search was tested on a
  generated plan, not yet on a real electrical set.

**Plumbing — done (in `main`, 2026-12-22):**
- `tools/shared/` grew: `CountPicker`, `JobFields` (the This job tables),
  `counts.ts`. A count linked in one trade isn't asked about in another.
- `tools/plumbing/`: Cold water (with hot beside it), Hot water, Drain, Vent,
  Under slab and Gas runs, and counts linked to a fixture. Per project
  (`pt:v1:plumbing:`): fixtures (price, small parts, rough-in and finish
  hours, hookups with heights), pipe (price, piece length, fittings as a
  share, or an average length per hookup), the usual pipe for each kind,
  stacks and risers, water from above or below, insulation, digging, permit.
  Rates in `pt:v1:plumbing-pricebook`.
- Lengths: the plan's runs, plus water, drain, vent and gas pipe up and down
  at each fixture, plus typed risers. The estimate shows each part, and the
  hours by stage (underground, rough-in, finish).
- It never says a pipe size, slope or vent meets code.
- Tests: `.smoke/plumbing-unit.mjs` (hand-worked, plus 500 random jobs) and
  `.smoke/plumbing-app.mjs`; the plan both count trades use is
  `.smoke/symbol-plan.mjs`.
- Left for later: fixture units and sizing, fittings counted one by one,
  reading the fixture schedule, storm drains, shared vents worked out by
  itself, trench depth, Excel export.
- To check with a plumber: hours, prices and fitting shares are starting
  guesses, not from a labour manual. Every fixture gets its own vent unless
  it's set to None.

**Concrete & Masonry — done, in main (2026-12-22):**
- `tools/concrete/`: Footing, Concrete wall, Slab, Block or brick wall and
  Masonry face (traced on an elevation), and counts linked to a pad, pier or
  column. A Quick Area room is a slab once it's given a slab type.
- Per project (`pt:v1:concrete:`): the drawings' schedules, typed in This
  job: footings and grade beams, walls, slabs, pads, block and brick, and
  concrete mixes with their prices. Also usual types, m³ or yd³, winter
  concrete, pump visits, working conditions, costs. Rates in
  `pt:v1:concrete-pricebook`.
- Works out concrete by mix with the supplier's small-load charge, forms,
  rebar by size with overlaps, gravel, vapour barrier, mesh, finishing, saw
  cuts, block and brick, mortar, core fill, joint wire, ties, lintels.
- Openings come off concrete and units, not off forms, rebar or filled cores.
  A wall type can bring its own footing, so it isn't traced twice.
- An opening's width and height from its area is now shared with Exterior
  (`tools/shared/openings.ts`).
- It never says a size or a bar spacing meets code or the drawings.
- Where the starting numbers come from: concrete prices, small-load and winter
  charges from one Markham, Ontario supplier's 2026 list; forming, rebar,
  placing and laying hours from U.S. Navy P-405 (1996); block, mortar and core
  fill from the block association's TEK 04-02A; brick from the Brick Industry
  Association's Technical Note 10.
- Tests: `.smoke/concrete-unit.mjs` (hand-worked, plus 500 random jobs
  against a bar-by-bar count) and `.smoke/concrete-app.mjs`.
- Left for later: digging and backfill (the estimate says it isn't in the
  price), keyways, stepped footings, thickened slab edges as one shape (trace
  them as a Footing), stairs, reading the schedules from the drawings, Excel
  export.
- To check with a concrete contractor and a mason: wages, and the prices of
  rebar, forms, block, brick, lintels, ties, gravel, foam and the pump, are
  guesses. The Navy hours are old and from another kind of site.

**HVAC — done, in main (2026-12-22). The last trade:**
- `tools/hvac/`: Supply, Return, Exhaust or fresh air and Flex duct;
  Refrigerant, Heating or chilled water and Condensate pipe; and counts linked
  to equipment, diffusers and grilles, dampers and controls.
- A duct run takes its size in the Measurements list, the way drawings write it
  (24x12, or 10 for round), in inches or millimetres. A run without one uses
  the job's usual size, and the estimate says how many do.
- Sheet metal by the pound: distance around × length, gauge from the wider
  side, plus a share for fittings, plus scrap. Bought ready-made, or steel and
  shop hours for a company that makes its own. Lined duct is made bigger.
- Per project (`pt:v1:hvac:`): items with price, hours and hookup (short flex
  or round duct, pipe), usual sizes, wrap or liner, pipe, risers, balancing,
  working conditions, costs. Rates and the gauge tables in
  `pt:v1:hvac-pricebook`.
- It never sizes a duct, works out a heating or cooling load, or says a gauge
  meets code.
- Home, Tools and the welcome screen no longer promise tools "on the way" once
  every trade is on.
- Where the starting numbers come from: steel weights and round-duct gauges
  from Engineering Toolbox; scrap from ServiceTitan's duct weight sheet; pounds
  per hour, the fittings share and flex time from contractor estimating blogs,
  compared with U.S. Navy P-405 (1996), which also has round duct about 25%
  slower to hang; hanger spacing from MEP Academy.
- Tests: `.smoke/hvac-unit.mjs` (hand-worked, plus 500 random jobs against a
  one-duct-at-a-time count) and `.smoke/hvac-app.mjs`.
- Left for later: fitting-by-fitting takeoff and shop drawings, grease and
  stainless duct, oval duct, duct sizing, reading the equipment and diffuser
  schedules, Excel export.
- To check with an HVAC contractor: the gauges for rectangular duct (no source
  confirmed them), and the prices, wages, equipment and diffuser hours, and
  insulating speeds, which are guesses.

**Tested on real public plans (branch `real-plan-tests`, 2026-12-22):** all nine
trades on a full fire station set (City of Madison, 136 sheets) and a San Diego
County house set, against the drawings' own dimensions, tags and schedules.
The PDFs stay out of the repo.
- Right as built: scales read from the sheets, lengths, areas, and the
  arithmetic from quantity to price.
- Wrong, now fixed: Count found far too many small tags (it now looks closer
  and reads the plan's letters); Quick Area stopped at grid, section and
  dimension lines, leaked through US doors and could fill the room behind a
  wall; a loose match of dimensions could confirm a wrong scale. Numbers in
  `.smoke/bench/FINDINGS.md`, round 4.
- Then worked on the weak spots (round 5 in the same file). Count goes by the
  drawing's own strokes: near-identical symbols (plain, slashed, hatched
  outlets) are told apart and offered to add, and clutter over a copy no longer
  matters. Quick Area gets 144 of 223 rooms within 25% (98 before).
- Still weak: Quick Area is a first guess to check, not a final number (one room
  in three is more than 25% off); closets open to a corridor and kitchens with
  counters most of all; a wide opening is not a door, so open rooms fill as one.
- Not checked: prices, wages, hours, waste. A friend's past job with known
  quantities would test those.

### Beta — 0.10.0 (branch `beta-0.10`, 2026-12-22)
Nicholas: release to everyone from main and fix bugs from there; every tool
open; a sign-in that checks nothing and is remembered.
- **Sign-in** (`account.ts`, `components/Welcome.tsx`): email, name, company,
  kept in `pt:v1:account` on the computer. It shows until someone signs in, then
  not again until Sign out (this replaces "the welcome at every launch"). The
  company fills in the business name if that is empty. No password on purpose:
  nothing would check it, and it would be stored in plain text. Nothing is sent,
  so we can't see who signed in. Opening a plan is never held up by it.
- **Every tool is on.** `pt:v1:tools-on` is only written once someone hides a
  tool on the Tools page ("Choose your tools"); Paint can't be hidden. The hidden
  developer switches are gone.
- Home shows recent projects above the tools.
- "What's new" now also shows for people who installed fresh and then updated.
- `.smoke/update-from-old.mjs` makes a job in a packaged old version and opens it
  in the new one, on a throwaway data folder. Run it before each release.

### 0.10.1 — clicking a trade shows something (branch `trade-tabs`, 2026-12-22)
Nicholas clicked the tabs and asked whether they were supposed to do anything:
on a plan with nothing measured only the highlight moved.
- **Trade bar**: a tab click opens that trade's bar under the toolbar: Count
  symbols (trades that count), its measure choices, and one line on how to start
  (`startHint` on each TradeTool). A choice goes straight to measuring it. It
  shows in Move Around only, so browsing trades never starts a line by accident.
- Measure, Count and Quick Area name the trade in their bar.
- The Quote / Estimate / Bid button keeps its name at every window width.
- Home's trade cards are buttons: they start a project in that trade.
- With only Paint on, none of this shows. Test: `.smoke/trade-tabs-app.mjs`.
- Fixed on the way: number boxes selected their text a frame after the click,
  which on a busy computer landed mid-typing and saved 12.5 as 5
  (`useSelectOnFocus.ts`, also used by HVAC's size box).

### 0.10.2 — reliability (branch `scan-count`, 2026-12-22)
- **Saves** reach the disk within a second (`saveWatch.ts`, `flushSaves` in the
  desktop app). Before, closing the app by force lost the latest ones.
- **Damaged data stays small**: a spare project list, bad measurement rows put
  aside under `pt:v1:damaged:…`, a crash screen, backups open whole or not at all.
- **Count on scans** has its own search (`measure/scanMatch.ts`); what it isn't
  sure of is offered on the card. Numbers: `.smoke/bench/FINDINGS.md`, round 6.
- Big scans open about twice as fast; `whyNotOpened` says why a plan won't open.
- Tests: `scan-match-unit`, `safe-saves-app`, and `desktop-safety` (real Electron
  on a throwaway profile; run it on its own).

### 0.11.0 — sign-in, and a misplaced click (branch `accounts`, 2026-12-25)

- Emailed-code sign-in and tools per person (see the accounts notes below).
- Fixed: the bar above the plan can change height while measuring. The plan
  was shifted to match a moment later, so a click in between landed as far off
  as the bar had moved (27 px on screen in the test). Viewer now shifts in the
  same render. `.smoke/plan-still-app.mjs` clicks in that gap on purpose.

### Phase 5 — accounts and payments (only when Nicholas says go)
Starts when the trade tools are good enough to beta test with other trades.
- Website: sign-up, company, users/seats, add/cancel tools, trials, invoices.
  A merchant-of-record payment service so sales tax/GST/HST are handled for us.
- Licence service: the app signs in and receives a **signed entitlement**
  (company, tools, seats, expiry). The app verifies the signature offline and
  works without internet until the entitlement expires (30 days proposed), so
  people can quote on site.
- Sign-in screen in the app (designed already: "Tool Box app screens").
- Code signing so Windows stops warning on install.
- Current users become Paint owners automatically.
- Beta testers could get free trial entitlements before real billing starts.

**Started 2026-12-25 (branch `accounts`): sign-in and tools per person, no payments.**
- Supabase, on a free test project for now (`app/src/auth/server.ts`).
- Sign in with an emailed code. The "signed entitlement" is Supabase's own
  sign-in token (signed ES256) with the person's tools added by a database
  function, so there is no licence server and no private key of ours to keep.
  The app checks the signature offline and accepts a token for 30 days.
- `supabase/members.sql`: one row per person, a tick per tool, last day, last
  used. The owner edits it in Supabase's Table Editor.
- By invitation since 0.11.1: only emails in the `invites` table can sign in
  (`only_invited` hook), and taking one off stops that person's tools at their
  next check. No way past the sign-in page any more, even when our side is
  down; someone signed in still has their 30 days. Versions before 0.11 have
  no sign-in check at all, and 0.11.0 could be skipped with the internet off.
- Report a problem since 0.12.0 (title bar and crash screen): kept on the
  computer until the server has it, then `send_report` files it in `reports`
  (`supabase/reports.sql`). Plans, their names and prices are never sent.
- Discord (optional for testers): Connect Discord links their account to their
  sign-in and adds them to our server; each report then opens a private ticket
  with them and the owner. Without it the report goes to #owner-only and is
  answered by email. `supabase/discord.sql` holds the queue, and the Edge
  Function `supabase/functions/discord-connect` does the talking and holds the
  bot's keys as secrets (never in the app or the repo). `discord_setup()`
  builds the channels, roles and permissions, and is safe to run again.
  - Close ticket (a button) saves the conversation as a text file in
    #ticket-logs and locks it; a ticket silent for a week is logged by the
    daily check (pg_cron, `discord-daily`).
  - A release posts `app/src/whatsNew.json` to #updates, one version at a time with none
    skipped (`.github/check-version.cjs`). #announcements is the owner's own
    channel: the bot never posts there. Each release pings the Update pings role, which people
    turn on with a button in #start-here.
  - Taking an email off `invites` removes that person from the server.
  - Adding an email to `invites` sends the welcome email by itself
    (`supabase/welcome.sql`; the same function calls Supabase's invite). The
    `welcome` column says what happened; emptying it sends it again.
    The Activity page has an invite box for the owner (`owner_invite()` in
    `supabase/owner.sql`): add, send the email again, or remove someone who
    never signed in.
- Activity page (owner only, link on Home): who is testing, when each was last
  online, who hasn't signed in yet, and their reports. It shows only what
  we already held. The server decides who may see it: `owners` and
  `owner_activity()` in `supabase/owner.sql`. Anything new to collect goes in
  the privacy wording first (sign-in page, download page, #start-here).
- Before anyone can sign in: our own email sender (Resend). Supabase's own
  one can't send codes on a new Free project, only links. Without a domain
  Resend reaches just our own address; real testers need the domain.
- First real sign-in and a tool turned off and on again: worked 2026-12-25.
- Before charging: new accounts default to no tools, a
  view-only mode for tools that ended (today an account with no tools stops at
  the sign-in page), seats, and the automated-test skip of the sign-in page.

## Renaming — read before changing the name

Changing the app's id or product name moves where Windows keeps the app's data
(`userData`), which holds every project. Renaming must copy the old data folder
first, keep auto-update pointing at the same release feed, and keep reading
`.ptproj` backups. Places that carry the name: `package.json` (appId
`com.painttakeoff.app`, productName), `TitleBar`, the `window.painttakeoff`
bridge, the `painttakeoff` IndexedDB, the `.ptproj` format tag, the updater log.

## What the website must provide (for phase 5)

| Website | App |
|---|---|
| Sign-up, sign-in, password reset | Sign-in screen; "create an account" opens the site |
| Company, users, seats | Shows who is signed in; seat check on sign-in |
| Tool subscriptions, add-ons, trials | Reads the signed entitlement; unlocks tools |
| Payments, invoices, cancel | Links to the site; the app never sees a card |
| Entitlement endpoint + signing key | Verifies offline; re-checks when online |
| Downloads | Auto-update keeps using GitHub releases (or moves later) |

## Trades

Full findings: `reports/Tool Box other trades research.md`. The short version:
every trade estimates the same way (count and measure → each item expands into
materials and labour → adjust for hard conditions → markup and tax → bid
summary, material list, proposal). So each tool is mostly **content**
(recipes, starter labour hours, symbol presets, wording, sample price books)
plus one or two special measuring helpers.

**Core upgrades the trades need** (fold into phases 1–4, in this order):

1. Tags on every measurement: floor, area, system, phase, base bid or alternate.
2. Attributes on any measurement: height, thickness, pitch, pipe size, wall type.
3. Recipe (assembly) engine: one measurement → many priced items by formula.
   Paint's own maths becomes Paint's recipes.
4. Labour as hours per unit × difficulty factors (paint production rates are a
   special case).
5. Item library with supplier, price and price date; CSV price import.
6. Waste and rounding to what you can buy (sheets, cartons, rolls, sticks, yards).
7. Symbol legend + click-to-count, then "find all like this" (the app already
   has a symbol matcher).
8. Run tool with vertical drops/risers and a sloped (pitch) mode.
9. Room finish record (room no., finish codes per surface) and typed schedules.
10. Canada-ready outputs: GST/HST separate, PST embedded or exempt, metric and
    imperial, French proposal.

Rules: measurements belong to the project, pricing to the tool; a lapsed tool's
data shows read-only, never deleted. Don't license paid labour manuals or
national price databases; ship editable starter values.

**Build order** (by how much of the engine each reuses; no demand data yet):

| # | Tool | Why then |
|---|---|---|
| 1 | Paint + Wallcovering | Already built; wallcovering is too thin to sell alone |
| 2 | Walls & Ceilings (drywall, framing, insulation, acoustic ceilings) | Reuses walls, openings, heights, rooms — the phase-3 proof |
| 3 | Flooring & Tile | Room finish codes pay off; many small shops |
| 4 | General Contractor | Rolls up the three interior tools; buys the bundle |
| 5 | Exterior (siding, gutters, steep-slope roofing) | Siding ≈ outside paint already; roofing adds pitch |
| 6 | Electrical | Counts + runs; incumbents cost ~US$300/user/mo |
| 7 | Plumbing | Reuses Electrical's counter and run tool |
| 8 | Concrete & Masonry | Section schedules → volume, forms, rebar, units |
| 9 | HVAC (counts + simple duct + pipe) | Hardest, most entrenched; no shop-grade sheet metal |

Electrical vs Plumbing is close to a coin flip; Concrete & Masonry can move up
if early customers ask.

## Still open

- Final prices, trial length, offline period (30 days proposed).
- Whether a tool that lapses keeps its projects viewable (proposed: yes,
  view-only, nothing deleted).
- Name.
