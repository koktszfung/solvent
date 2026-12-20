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
- **Lab Notebook & Editable Timeline:** Test drops without committing using the **Ghost-Drop Planning Pin**, save **persistent Discovery Notes** (`localStorage`, global notebook + per-sheet scope, badged count), and scrub or edit any drop or wash on the **Zachtronics-style program timeline** (including rewinding solved sheets) to re-simulate later moves automatically.
- **No luck, no timer, no lives:** Every one of the **37 hand-crafted sheets (36 across 9 chapters + 1 post-Timing Interlude)** has a solver-verified exact solution and true minimum par (hidden until first completion).

---

## Screenshots (Tall Phone Viewport `390×844`)

### Grand Finale with Full Hint 3 Open (`9-4 · Chromatograph`)
![Finale with Hint 3 Open](screenshots/13-phone-finale-hint.png)

### Finale Editable Timeline & Overflow Affordance (`9-4 · Chromatograph`)
![Finale Timeline Edit](screenshots/14-phone-finale-timeline-edit.png)

### Persistent Discovery Notes After Reload (`1-2 · Parallel Strips`)
![Persistent Notes After Reload](screenshots/15-phone-notes-after-reload.png)

### Rewound Solved Sheet with Restored Controls & Editing (`1-1 · First Bloom`)
![Rewound Solved Sheet](screenshots/16-phone-rewound-solved.png)

### High-Contrast Solved Finale & Distinct Target/Deep Grammar (`9-4 · Chromatograph`)
![Finale Solved](screenshots/18-phone-finale-solved.png)

---

## Campaign & Verification

- **37 curated levels** across **9 chapters + 1 post-Timing Interlude**: *Black Isn't Black*, *Recipes*, *Bearings*, *Deep Dye*, *Crosswinds*, *Timing*, *Interlude (`6★ Leave It`)*, *Ethanol*, *Wax*, and *Synthesis* (with spoiler-safe Free Play, 9-chapter progress-gated Field Guide, Intuition Mode defaulting OFF from Chapter 6 onward, and locked-off Mastery preview in Chapter 9).
- **Exhaustively audited** via exact pigment-conservation + suffix run-sequence decomposition (`tools/audit.ts`, ~130ms total), cross-verified against brute-force BFS (`src/engine/engine.test.ts`), pure timeline tests (`src/engine/timeline.test.ts`), and automated 37/37 hint-par & persistence tests (`src/ui/progression.test.ts`): **0 hint mismatches, 0 hard errors, 0 pacing flags, 0 mechanic bypasses**.
- Full before/after audit table & pacing trend: [`docs/AUDIT.md`](docs/AUDIT.md)
- Design decisions & audit calibration log: [`docs/DESIGN_LOG.md`](docs/DESIGN_LOG.md)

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
