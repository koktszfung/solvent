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
2. **Run** — let solvent soak across the paper from a chosen edge for **4** or **8** cells. Each pigment travels an exact quarter-fraction ($R_f$) of the wash distance:
   - **Water (`H₂O`):** Blue `1/4` · Pink `1/2` · Yellow `3/4`
   - **Ethanol (`EtOH`):** Yellow `1/4` · Blue `1/2` · Pink `3/4`

Work backwards from the separated target sheet to deduce **which ink**, **where**, **which solvent/direction/length**, and **when** each drop enters the paper. A drop added *after* an earlier wash misses that separation completely.

- **Deep Dye (`×2`):** Matching pigments landing on the same cell reinforce into a concentrated double-ring spot.
- **Wax Barriers:** Moving pigments cannot enter or cross wax — they stop dead on the cell immediately before it.
- **No luck, no timer, no lives:** Every one of the **36 hand-crafted levels across 9 chapters** has a solver-verified exact solution and true minimum par (hidden until first completion).

---

## Screenshots

### First Level (`1-1 · First Bloom`)
![First Level](screenshots/01-first-level.png)

### Late-Dot Timing & Deep Dye (`6-4 · Rendezvous`)
![Late Dot Level](screenshots/02-late-dot-level.png)

### Grand Finale (`9-4 · Chromatograph`)
![Finale Level](screenshots/03-finale.png)

### Mobile Mid-Level with Sticky Dock (`390×844`)
![Mobile Layout](screenshots/04-mobile.png)

### Mobile Solved State (`390×844`)
![Mobile Solved](screenshots/05-mobile-solved.png)

### Progress-Gated Field Guide (`390×844`)
![Mobile Gated Guide](screenshots/06-mobile-gated-guide.png)

---

## Campaign & Verification

- **36 curated levels** across **9 chapters**: *Black Isn't Black*, *Recipes*, *Long Reach*, *Deep Dye*, *Crosswinds*, *Timing*, *Ethanol*, *Wax*, and *Synthesis* (with chapter unlock gating, progress-gated Field Guide, and locked-off Mastery preview in Chapter 9).
- **Exhaustively audited** via exact pigment-conservation + suffix run-sequence decomposition (`tools/audit.ts`), cross-verified against brute-force BFS (`src/engine/engine.test.ts`), plus automated 36/36 hint-arithmetic verification: **0 hint mismatches, 0 hard errors, 0 pacing flags, 0 mechanic bypasses**.
- Full level-by-level audit table (true par, dots, runs, solution count, difficulty curve, mechanics): [`docs/AUDIT.md`](docs/AUDIT.md)
- Design decisions log (3-tier preview policy, chapter/guide gating, scroll-safe touch controls, wax stop-dead rule, reinforced `×2` spots, solver-driven finale tuning): [`docs/DESIGN_LOG.md`](docs/DESIGN_LOG.md)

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

# Run engine + solver equivalence tests
bun test

# Run exhaustive solver & pacing audit across all 36 levels
bun run audit
```
