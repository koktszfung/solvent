# SOLVENT

A deterministic chromatography puzzle game about separating ink into its hidden pigments. **Black isn't black.**

**Play live:** https://solvent-game.cloud.run

---

## Credits

- **Concept:** Muse
- **Playtest & feedback:** Don
- **Build:** Gemini / Antigravity

*(Footer colophon: `Concept: Muse · Playtest & feedback: Don · Build: Gemini / Antigravity`)*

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
- **One-Moment Board + Opus Magnum Programme Timeline:**
  - **The board renders one moment; the timeline holds the whole programme.** A playhead sits in one turn (`T1 / T3`): present-moment spots on the sheet are **solid**, past drop origins are quiet **dotted ghosts**, and future drops are **dashed ghosts** (selectable and movable on the paper, with zero future trails or settled spots leaking into the present).
  - **Strictly one-step preview:** when Preview is on, the board projects **at most one wash ahead** computed exclusively from the playhead's solid spots. Advance the playhead (`▶` / `▶▶` / `]`) to animate each capillary wash smear across the paper.
  - **Draggable drops AND draggable solvent bars:** drag any drop pill horizontally across wash dividers to retime that single drop, or **drag a wash bar itself** left/right across an adjacent turn column to regroup every drop relative to that wash in one gesture (bars keep their order and never cross each other; empty turns and trailing turns stay legal).
  - **Fixed-corner ink selection:** **Green** top-left · **Purple** top-right · **Orange** bottom-left · **Black** bottom-right across both solid and ghost drops. On stacked cells (`2–4` inks), **tap** cycles drops and **press-and-hold** expands four colour-coded quadrants (`Now` / `Past` / `Next`) to slide-select directly.
  - **Discoverable dual-axis timeline scrolling & constant board size:** persistent hairline scrollbars, edge fades, interactive chevrons, row/turn overflow count badges (`3 of 8 rows`, `T4 of T7`), partial row/column peek, auto-reveal on add/select, and rAF edge auto-scroll while dragging pills or bars — inside a fixed-height timeline viewport that never shrinks the board mid-level.
- **No luck, no timer, no lives:** Every one of the **28 curated sheets across 6 chapters** has a solver-verified exact solution and true minimum par (hidden until first completion).

---

## Screenshots

### One-Moment Playhead & Animated Wash Reveal (`390×844` · `3-4 Still Life`)

| T1: Solid Present + 1-Step Preview + Future Ghost | Mid-Wash Capillary Smear (`▶`) | T2: Past Ghost + Solid Present + Future Ghost |
|---|---|---|
| ![Playhead T1](screenshots/25-phone-moment-t1-solid-future.png) | ![Wash Animating](screenshots/26-phone-moment-wash-animating.png) | ![Playhead T2](screenshots/27-phone-moment-t2-past-present-future.png) |

### Draggable Solvent Bar & Dual-Axis Scroll Affordances (`390×844`)

| Dragging Wash Bar `W↓` Left Across `T2` (`3-4 Still Life`) | 8 Rows × 6 Washes Scroll Affordances & Constant Board (`3-1`) | Stacked Solid + Ghost Hold-Expand (`2-1 Double Dose`) |
|---|---|---|
| ![Draggable Wash Bar](screenshots/29-phone-bar-drag.png) | ![Timeline Scroll Affordances](screenshots/24-phone-scroll-affordances.png) | ![Stacked Ghost Hold-Expand](screenshots/30-phone-stacked-ghost-hold-picker.png) |

### Desktop Synthesis Finale (`1280×800` · `6-4 Distillation` · Playhead `T2 / T4`, Preview Locked)
![Desktop 6-4 Distillation](screenshots/31-desktop-6-4-moment-t2.png)

---

## Campaign & Verification

- **28 curated levels** across **6 chapters**: *1. First Wash* (`1-1`–`1-4`), *2. Confluence* (`2-1`–`2-5`), *3. Timing* (`3-1`–`3-5`, including final-drop sheet `3-4 Still Life`), *4. Second Solvent* (`4-1`–`4-6`), *5. Wax* (`5-1`–`5-4`), and *6. Synthesis* (`6-1`–`6-4`, Mastery finale `6-4 Distillation`), with spoiler-safe Free Play, 6-chapter progress-gated Field Guide, Intuition Mode defaulting OFF from Chapter 3 onward, and Preview locked off in Chapter 6.
- **Exhaustively audited** via exact pigment-conservation + suffix run-sequence decomposition (`tools/audit.ts`, ~50ms total, with same-ink-same-cell banned), cross-verified against brute-force BFS (`src/engine/engine.test.ts`), Opus Magnum one-moment/bar-drag/1-step-preview tests (`src/engine/timeline.test.ts`), and automated 28/28 hint-par & persistence tests (`src/ui/progression.test.ts`): **0 hint mismatches, 0 hard errors, 0 pacing flags, 0 mechanic bypasses**.
- Full audit table & pacing curve: [`docs/AUDIT.md`](docs/AUDIT.md)
- Design decisions & rendering-model log: [`docs/DESIGN_LOG.md`](docs/DESIGN_LOG.md)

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

# Run exhaustive solver & pacing audit across all 28 levels
bun run audit
```
