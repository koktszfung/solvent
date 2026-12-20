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
- **Lab Notebook & Editable Timeline:** Test drops without committing using the **Ghost-Drop Planning Pin**, pin **Discovery Notes** chips, and scrub or edit any drop or wash on the **Zachtronics-style program timeline** to re-simulate later moves automatically.
- **No luck, no timer, no lives:** Every one of the **37 hand-crafted sheets (36 across 9 chapters + 1 post-Timing Interlude)** has a solver-verified exact solution and true minimum par (hidden until first completion).

---

## Screenshots (Phone Viewport `390×844`)

### Ghost-Drop Planning Pin & Discovery Notes (`6-3 · Rendezvous`)
![Mobile Ghost Pin and Notes](screenshots/08-mobile-ghost-pin-notes.png)

### Editable Program Timeline & Re-Simulation (`6-3 · Rendezvous`)
![Mobile Editable Timeline](screenshots/09-mobile-timeline-edit.png)

### Post-Timing Final-Drop Interlude (`6★ · Leave It`)
![Mobile Final-Drop Level](screenshots/10-mobile-final-drop.png)

### Clean Solved State (`6★ · Leave It`, Optimal Par 4 ★)
![Mobile Final-Drop Solved](screenshots/11-mobile-final-drop-solved.png)

### Grand Finale with Locked Mastery Preview (`9-4 · Chromatograph`)
![Mobile Finale](screenshots/12-mobile-finale.png)

---

## Campaign & Verification

- **37 curated levels** across **9 chapters + 1 post-Timing Interlude**: *Black Isn't Black*, *Recipes*, *Bearings*, *Deep Dye*, *Crosswinds*, *Timing*, *Interlude (`6★ Leave It`)*, *Ethanol*, *Wax*, and *Synthesis* (with chapter unlock gating, progress-gated Field Guide, and locked-off Mastery preview in Chapter 9).
- **Exhaustively audited** via exact pigment-conservation + suffix run-sequence decomposition (`tools/audit.ts`, ~150ms total), cross-verified against brute-force BFS (`src/engine/engine.test.ts`), pure timeline tests (`src/engine/timeline.test.ts`), and automated 37/37 hint-par verification (`src/ui/progression.test.ts`): **0 hint mismatches, 0 hard errors, 0 pacing flags, 0 mechanic bypasses**.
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
