# SOLVENT — Design Log

This log records the deliberate design decisions made where the brief left creative freedom, together with the playtest and solver findings that drove them.

**Credits:** Concept & prototype by **Muse** · Playtesting & design feedback by **Don** · Build & campaign verification by **Gemini / Antigravity**.

---

## 1. Grid Size, Wash Lengths, and Pigment Conservation

- **Board:** Kept the prototype's **9×9 grid** (`A1`–`I9`) and wash lengths of **4** and **8** cells. With simple quarter Rf fractions (`1/4, 1/2, 3/4`), every displacement is an exact integer (`+1/+2/+3` for 4-cell washes, `+2/+4/+6` for 8-cell washes). A 9×9 sheet gives an 8-cell Yellow stride (`+6`) clean interior margin on both sides (`B` to `H`) without bumping into the paper border.
- **Full-sheet washes & Conservation of Mass:** Each wash sweeps across the entire sheet from the chosen edge, carrying every pigment unit by `Rf * D` cells and stopping at the paper border or a wax cell. Because neither edges nor wax destroy pigment, total pigment mass `(B, P, Y)` is strictly conserved. Players can count the target pigment budget (`● B`, `◆ P`, `▲ Y` shown in the Target Sheet header) and work backwards to the exact multiset of ink bottles needed — making ink deduction transparent rather than guesswork.
- **Zero edge-clamp reliance:** Every campaign level's optimal solutions keep all spots inside the interior without relying on paper-edge clamping (verified by `EDGE_CLAMP` checks in `tools/audit.ts`).

---

## 2. Same-Colour Combining & Deep (`×2`) Pigments

- **Distinct target state:** Reinforced / same-colour combined pigments are a first-class state (`count >= 2`, rendered as a **Deep** spot).
- **Visual honesty:** Single spots (`×1`) have one soft watercolour ring and centered geometric shape. Deep spots (`×2`) have a deeper saturated core, an unmistakable **double concentric ring** (both on live spots and dashed target ghosts), and a crisp `×2` micro-badge. If a player stacks 3+ of the same colour, the badge explicitly reads `×3` — never hiding state.
- **Mixed / compound cells:** When different pigments share a cell (an unwashed ink drop, or cross-colour recombination), the blended ink droplet displays crisp individual coloured pigment pips inside it, and hovering any cell reports its exact `{B, P, Y}` contents in the live inspector bar.
- **Three ways to forge Deep spots across the campaign:**
  1. Stacking two inks sharing a pigment on the same cell before a wash (Ch. 4, e.g. Green + Purple → Deep Blue).
  2. **Late-dot rendezvous:** dropping a second ink directly onto a washed pigment mid-flight before the next wash (Ch. 6 `6-4 Rendezvous`, Ch. 7 `7-5 Inverted Catch`).
  3. **Wax pile-up:** two separate dots slamming into the same wax barrier and fusing at its edge (Ch. 8 `8-3 Pile-Up`, Ch. 9 `9-2 Twin Anvil`, Finale `9-4 Chromatograph`).

---

## 3. Wax Rule: Stops Dead (Hydrophobic Barrier)

- **Chosen rule:** **Stops dead** on the last open cell immediately before a wax block. Pigments advance cell-by-cell along their wash path and cannot enter or jump over wax; players also cannot drop ink on wax.
- **Why "stops dead" over "absorbed":**
  1. Preserves pigment conservation (players never lose track of vanished dye when counting ink recipes).
  2. Creates genuinely new geometry impossible on open paper: compressing two pigments of the same ink into one column (e.g. `P` and `Y` stopped together against wax while `B` lands freely behind them) and then peeling them apart with a perpendicular wash.
  3. Enables **wax-driven same-colour combining** and **two-sided wax anvils** (used in the finale `9-4 Chromatograph`, where wax at `F6` stops `P×2` coming down from `W↓8` and stops `O`'s `P` coming up from `E↑4`).
- **Solver lesson learned during iteration:** Early drafts of `8-3` and `8-4` were flagged `WAX_NOT_REQ` by the exhaustive solver because a clever player could place a late dot in column `E` to mimic two pigments piling up against wax! To make wax mathematically indispensable, a single ink must have one pigment travel freely to column `X` while two faster pigments of that *same* ink compress together into column `X+1` against the wax — impossible on open paper under either solvent.

---

## 4. Landing Preview Policy (Guided → Intuition → Mastery)

- **Foundations (Chapters 1–5, mostly ON):** Full **dotted landing previews** (dashed trajectories + landing ghost rings computed directly from `simulateWash()`) default **ON** while learning separation, recipes, 8-cell strides, Deep Dye, and crosswinds.
- **Early Prediction Check (`1-3 Second Pass`):** Before leaving Chapter 1, `1-3` starts with landing preview **OFF** by default (with a clear note and free toggle) so new players practice predicting water's quarter-fractions by eye rather than only verifying via the preview.
- **Mechanic Openers (`6-1`, `7-1`, `8-1`):** Each brand-new late rule's single-concept opener turns landing preview back **ON** for one sheet so the player immediately observes Late Dots, Ethanol's flipped Rf order, and Wax stopping pigments dead.
- **Intuition Mode (Chapters 6–8 mastery sheets: `6-2..6-6`, `7-2..7-5`, `8-2..8-4`):** Full landing previews default **OFF** — the canvas still shows the glowing solvent entry edge and directional chevrons, while hiding computed landing markers so the player predicts outcomes by intuition. A prominent `Preview` toggle (`P`) remains available as a learning/accessibility assist.
- **Mastery Lock (Chapter 9 `Synthesis`: `9-1..9-4`):** In Chapter 9, landing preview is **deliberately locked OFF** (non-toggleable — the toolbar button explicitly reads `🔒 Locked` and keyboard `P` is disabled). By Chapter 9 every mechanic has been taught and practiced; enforcing no-preview makes the 4-sheet finale a genuine intuition exam rather than an honour-system toggle, while keeping the live Rf ruler, flipping bottle recipes, pigment budget, and 3-stage Hints available so players are never forced to memorize.

---

## 5. Solvent Choice & Flipping Bottle Recipes

- **Rf Orders:** Kept the prototype's cyclic permutation:
  - **Water (`H₂O`):** Blue `1/4` · Pink `1/2` · Yellow `3/4`
  - **Ethanol (`EtOH`):** Yellow `1/4` · Blue `1/2` · Pink `3/4`
- **Zero-memorization UI:** Switching between Water and Ethanol dynamically reorders both the live **Rf Travel Ruler** and the **recipe pips inside every ink bottle** (`+1/+2/+3` or `+2/+4/+6` sorted slow → fast).

---

## 6. Controls, Touch Polish, and Colour-Blind Safety

- **Scroll-safe touch & drag discrimination:** Dot placement commits only on `pointerup` after verifying minimal movement (`≤ 8px`), unchanged page scroll coordinates, single-touch input, and matching start/end cell — paired with `touch-action: pan-y` on the paper sheet and canvas so vertical scrolling across the paper always scrolls cleanly and never places accidental ink.
- **Sticky mobile workbench dock:** On phone/narrow viewports (`≤ 900px`), ink selection, unlocked solvent/length switches, Rf strip, inline direction buttons, and the **Run** CTA live in a compact sticky bottom dock so core controls remain immediately reachable without scrolling past the paper.
- **Mouse + Touch wash flow:** Aiming a direction button immediately updates the paper edge indicator (and landing preview when ON) without committing. Committing requires pressing **Run** (`Space` / `Enter`), eliminating accidental washes on touch screens while desktop keeps full hover-previews and keyboard shortcuts.
- **Clean solved state:** On solve, landing previews, meniscus bars, directional chevrons, and placement reticles clear immediately; dot placement and **Run** lock cleanly while **Undo**, **Reset**, **Replay**, and **Next Level** remain active.
- **Colour-blind safety & contrast:** Every pigment is dual-coded everywhere (paper spots, ghost rings, target mini-sheet, bottle recipes, Rf ruler) by high-contrast colour **and** shape: **Blue ● Circle**, **Pink ◆ Diamond**, **Yellow ▲ Triangle** (using warm ochre-amber `#DC9000` on cream paper). Toggling **BPY** swaps in large, bold, halo-outlined `B`/`P`/`Y` (and compound `BP`/`BY`/`PY`/`BPY`) letters on both live spots and target rings. During wash animations, the wet-paper solvent tint renders *under* grid lines and target rings so contrast stays crisp throughout.
- **Par & Solver-Derived Hints:** Par is hidden until a sheet's first completion, then shown as `Best / Par ★`. Hints are free and 3-stage progressive (`1. Inks` → `2. Washes` → `3. Exact Timing`), auto-generated directly from each level's solver-verified optimal solution and automatically audited against the exhaustive solver's `(par, dots, runs)` breakdown in `tools/audit.ts` and unit tests so hint arithmetic can never drift.

---

## 7. Campaign Progression & Progress-Gated Field Guide

- **Chapter unlock gating:** Only Chapter 1 is unlocked on a fresh save. Each subsequent chapter unlocks once at least two-thirds of the previous chapter is solved (`2/3`, `2/3`, `2/3`, `3/4`, `3/4`, `4/6`, `4/5`, `3/4`), ensuring mechanics are learned in order without hard-blocking a player on a single tricky sheet. Locked chapters hide their mechanic names and sheet titles to prevent spoilers.
- **Deliberate Free Play escape hatch:** A quiet, two-step confirmation action (`Unlock all chapters (Free Play)`) sits in the Campaign Map modal footer for playtesters or returning players who want immediate access to all 36 sheets, without exposing late chapters on the default map.
- **Progress-gated Field Guide:** The Field Guide starts at `1 of 8 mechanisms unlocked by progress` and reveals each entry (and its corresponding keyboard shortcuts) only as its chapter is reached. Intro copy and credits deliberately avoid naming later mechanics.

---

## 8. Campaign Pacing & Solver Audit Highlights

- **36 hand-crafted levels across 9 chapters**, exhaustively verified in ~810ms total by `tools/audit.ts` using exact pigment conservation + suffix run-sequence decomposition (cross-verified against independent brute-force BFS in `src/engine/engine.test.ts`), plus automated 36/36 hint-arithmetic verification.
- **Real shortcuts caught & fixed by the solver:**
  - Early `8-3` and `8-4` allowed late-dot bypasses of wax (`WAX_NOT_REQ`) — redesigned using multi-pigment compression invariants so every optimal solution hits wax.
  - Early `9-4` finale had a 6-move shortcut skipping Run 1 and skipping long washes — redesigned into the 7-move (3 dots, 4 runs) **Chromatograph** finale where all 10 optimal solutions share the exact clockwise 4-run architecture (`E→ · W↓8 · Org(H7) · W←4 · E↑4`), strictly requiring every single taught mechanic including two Deep (`×2`) spots, both solvents, both lengths, all 4 directions, late dot timing, and two wax barriers.
  - Pacing spikes caught on `6-5` and `7-2` were eliminated by adding bridging intuition levels (`6-5 Cross-Time` and `7-2 Alcohol Drift`), yielding **0 hint mismatches, 0 hard errors, and 0 pacing flags** across all 36 levels.

