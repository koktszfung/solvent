# SOLVENT

A deterministic chromatography puzzle game about separating ink into its hidden pigments. **Black isn't black.**

**Play live:** https://solvent-game.cloud.run

---

## Credits

- **Concept & prototype:** Muse
- **Playtesting & design feedback:** Don
- **Build & exhaustive campaign verification:** Gemini / Antigravity

---

## How It Works

Each ink bottle hides a mixture of primary pigments:

- **Black** = Blue `●` + Pink `◆` + Yellow `▲`
- **Green** = Blue `●` + Yellow `▲`
- **Purple** = Blue `●` + Pink `◆`
- **Orange** = Pink `◆` + Yellow `▲`

Two core verbs:

1. **Dot** — place a drop of ink on any open cell of the 9×9 filter paper.
2. **Run** — let solvent soak across the paper from a chosen edge. Each wash moves every pigment by its exact integer speed:
   - **Water (`H₂O`):** Blue `●1` · Pink `◆2` · Yellow `▲3`
   - **Ethanol (`EtOH`):** Yellow `▲1` · Blue `●2` · Pink `◆3`

Work backwards from the separated target sheet to deduce **which ink**, **where**, **which solvent and direction**, and **when** each drop enters the paper. A drop added *after* an earlier wash misses that separation completely.

- **Deep Dye (`×2`):** Matching pigments landing on the same cell reinforce into a concentrated double-ring spot.
- **Wax Barriers:** Moving pigments cannot enter or cross wax — they stop dead on the cell immediately before it.
- **Opus Magnum Timeline & Fixed-Corner Selection:**
  - **X axis = time (Turns cut by vertical Solvent Wash dividers); Y axis = ink drops (one row per drop).** Drops in the same turn share a column; **drag any drop horizontally across wash dividers** to change its timing and re-simulate live.
  - **Spatial + row selection:** Every ink owns a fixed corner on its origin cell across the entire game (**Green** top-left · **Purple** top-right · **Orange** bottom-left · **Black** bottom-right). Selecting a row highlights its drop and live multi-wash pigment trails on the paper; drag on the paper to relocate the drop with grid snapping. On stacked cells (`2–4` inks), **tap** cycles drops and **press-and-hold** expands the four quadrants to slide-select directly (release in an empty corner or centre to cancel).
  - **Same-ink-same-cell banned** across all turns in UI and solver (multi-ink stacking stays legal for Deep Dye), guaranteeing every drop row is uniquely `(ink, cell)`.
  - **Fixed-viewport play (`100dvh`, zero page scroll):** Ghost Pin stays as a zero-panel `⌖` toggle; Lab Notes (`localStorage`, global + per-sheet scope, persistent count badge), Campaign Map (with scroll fade/cue and spoiler-safe Free Play), and Field Guide open cleanly as overlay sheets.
- **No luck, no timer, no lives:** Every one of the **37 hand-crafted sheets (36 across 9 chapters + 1 post-Timing Interlude)** has a solver-verified exact solution and true minimum par (hidden until first completion).

---

## Screenshots

### Stacked-Cell Press-and-Hold Corner Expansion (`390×844` · `4-1 Double Dose`)
![Hold-Expand Corner Selection](screenshots/19-phone-hold-expand-corners.png)

### Opus Magnum Timeline Horizontal Drag Across Wash Divider (`390×844` · `6-1 Second Drop`)
![Opus Magnum Timeline Drag](screenshots/20-phone-opus-timeline-drag.png)

### Grand Finale Solved on Fixed-Viewport Tall Phone (`390×844` · `9-4 Chromatograph`)
![Finale Solved Opus Timeline](screenshots/21-phone-9-4-finale-opus.png)

### Campaign Map Scroll Affordance & Spoiler-Safe Free Play (`390×844`)
![Map Scroll Cue](screenshots/22-phone-map-scroll-cue.png)

### Desktop Opus Magnum Timeline & Multi-Wash Pigment Trails (`1280×840` · `9-4 Chromatograph`)
![Desktop Opus Finale](screenshots/23-desktop-opus-finale.png)

---

## Campaign & Verification

- **37 curated levels** across **9 chapters + 1 post-Timing Interlude**: *Black Isn't Black*, *Recipes*, *Bearings*, *Deep Dye*, *Crosswinds*, *Timing*, *Interlude (`6★ Leave It`)*, *Ethanol*, *Wax*, and *Synthesis* (with spoiler-safe Free Play hiding unreached chapter & level names, 9-chapter progress-gated Field Guide with persistent spoiler reveal, Intuition Mode defaulting OFF from Chapter 6 onward, and locked-off Mastery preview in Chapter 9).
- **Exhaustively audited** via exact pigment-conservation + suffix run-sequence decomposition (`tools/audit.ts`, ~115ms total, with same-ink-same-cell banned), cross-verified against brute-force BFS (`src/engine/engine.test.ts`), Opus Magnum program timeline tests (`src/engine/timeline.test.ts`), and automated 37/37 hint-par & persistence tests (`src/ui/progression.test.ts`): **0 hint mismatches, 0 hard errors, 0 pacing flags, 0 mechanic bypasses**.
- Full before/after audit table & pacing trend: [`docs/AUDIT.md`](docs/AUDIT.md)
- Design decisions, subtraction log & audit calibration: [`docs/DESIGN_LOG.md`](docs/DESIGN_LOG.md)

---

## Local Development & Audit

```bash
# Install dependencies
bun install   # or npm install

# Start local dev server
bun run dev

# Build production bundle & run Node.js static server (PORT=8080)
bun run build
npm start

# Run engine, timeline & progression tests
bun test

# Run exhaustive solver & pacing audit across all 37 levels
bun run audit
```
