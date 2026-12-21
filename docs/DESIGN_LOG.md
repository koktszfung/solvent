# SOLVENT — Design Log

This log records the deliberate design decisions made across the campaign, simulator, UI, and exhaustive audit, together with the playtest and solver findings that drove each iteration.

**Credits:** Concept & prototype by **Muse** · Playtesting & design feedback by **Don** · Build & campaign verification by **Gemini / Antigravity**.

---

## 1. Single Wash & Integer Pigment Speeds (Don's Playtest Finding)

- **Why the Long Wash (`8`) was removed:** Playtesting revealed a structural flaw in offering Short (`4`) and Long (`8`) washes: mathematically, on every cell of the 9×9 grid — including wax barriers and paper borders — a single 8-cell wash is **strictly identical** to two consecutive 4-cell washes in the same direction (`W8 ≡ W4 ∘ W4`, `E8 ≡ E4 ∘ E4`). Its only difference was saving one move. That turned optimal par play into a rote bookkeeping pass ("solve with short washes, then merge consecutive pairs into long washes") — the exact "homework" feel the design brief warned against.
- **Single-wash rule:** Each solvent wash has one fixed sweep. Every pigment advances cell-by-cell by its exact integer speed, stopping dead before a wax barrier or paper edge:
  - **Water (`H₂O`):** Blue `●1` · Pink `◆2` · Yellow `▲3`
  - **Ethanol (`EtOH`):** Yellow `▲1` · Blue `●2` · Pink `◆3`
- **Dropping fractions:** Quarter fractions (`1/4, 1/2, 3/4`) only existed to multiply by a wash length of `4` or `8`. Factoring out the quarter leaves pure integer speeds (`1, 2, 3`), eliminating unnecessary mental arithmetic everywhere (ink cards, integrated speed strip, target legend, hints, and Field Guide) while keeping chromatography flavour in the paper, capillary wash animation, meniscus front, and solvents.
- **Replacing Chapter 3 (`Long Reach` → `Bearings`):** Without wash lengths, Chapter 3 was replaced by **Bearings** (`3-1 Backwash`, `3-2 Rising Tide`, `3-3 Braided Strip`), unlocking all four directions (`→ ← ↓ ↑`) early and training directional reading and interleaved single-axis position deduction with zero premature pigment collisions (preserving Chapter 4 for the collision reveal).
- **Retuned levels & Finale (`9-4 Chromatograph`):**
  - `4-4 Two Harmonies` moved to a crisp single downward sweep (par 5, 1 run, `×2` + mix) instead of repeating `W→ · W→`.
  - Chapter 5 swapped `Upwind` (`5-2`, 2 runs) before `Slant` (`5-3`, 3 runs: `W→ · W→ · W↓` teaching 2:1 slopes cleanly) for a strictly monotonic climb (`4.3 → 5.2 → 6.0 → 7.0`).
  - Chapter 6 swapped `Rendezvous` (`6-3`, par 4) before `Counter-Current` (`6-4`, par 5: `W→ · W→ · late Prp · W←` where two pushes right and one pull left send early and late ink in opposite directions) for a smooth monotonic climb (`6.3 → 6.8 → 7.3 → 7.7 → 7.9 → 9.0`).
  - `7-2 Alcohol Drift` became a clean 1-wash Ethanol practice sheet (par 3, 2 dots, 1 run) bridging `7-1` (`4.0`) to `7-3` (`6.0`).
  - `8-3 Pile-Up` (`Grn(B5) · Blk(C5) · W→ · W↓`, wax at `F5`) and `8-4 Amber Lock` (`Prp(E3) · Blk(E4) · E↓ · W→`, wax at `E7`) were tuned into unique-solution (`sols = 1`) single-wash wax puzzles with zero late-dot bypasses.
  - **`9-4 Chromatograph` (Finale):** Redesigned for single-wash into **7 moves (3 dots, 4 runs)** with **6 optimal solutions**, ALL sharing the exact 4-run clockwise skeleton **`E→ · W↓ · W← · E↑`** (zero duplicate washes!). Every optimal solution strictly requires 3 compound inks (`Black`, `Green`, `Orange`), all 4 directions, both solvents (`Water` & `Ethanol`), late dot timing (`Green` and `Orange` after `E→`), same-colour combining (`Yellow ×2`), and two wax barriers (`G3` and `E5`) where **`E5` acts as a three-sided wax anvil** (top face stops `Y×2` on `W↓`, right face stops `K`'s `P` on `W←`, bottom face stops `O`'s `P` on `E↑`).

---

## 2. Conservation of Mass, Deep Dye (`×2`), and Wax Rule

- **Board & Conservation:** Kept the **9×9 grid** (`A1`–`I9`). Neither paper borders nor wax destroy pigment, so total pigment mass `(B, P, Y)` is strictly conserved and zero campaign levels rely on edge-clamping (`EDGE_CLAMP = 0` across all 37 sheets).
- **Deep Dye (`×2`):** Matching pigments on the same cell reinforce into a first-class Deep state rendered with a saturated core, double concentric ring, and `×2` micro-badge (or `×3` if stacked further). Forged via same-cell ink stacking (Ch. 4), late-dot rendezvous (Ch. 6–7), and wax pile-ups (Ch. 8–9).
- **Wax Rule (`Stops Dead`):** Moving pigments stop dead on the last open cell before a wax barrier (and players cannot dot on wax). Stopping dead preserves pigment conservation, allows multi-pigment compression against a barrier followed by perpendicular peeling, and powers the three-sided anvil in `9-4`.

---

## 3. Exactly One Final-Drop Gimmick (`6★ · Leave It`)

- **Why a standalone post-Timing Interlude:** Across all 36 campaign sheets, every optimal solution ends in a solvent wash. Once Chapter 6 (*Timing*) cements "drop between washes" as intuition, the player unlocks a single winking **Interlude** sheet (`6★ · Leave It`, unlocked alongside Chapter 7 upon clearing 4/6 of Chapter 6 so it sits right after `6-6 Three Beats` without hijacking `7-1 New Solvent` or pretending to be a full chapter mechanic).
- **Forced, not optional (and brute-force-proof):**
  - Target: `C3(●)`, `D4(◆)`, `E5(▲)` (a textbook diagonal from `Blk(B2) · W→ · W↓`), plus one lone `Blue + Pink` stacked target at `G3`.
  - **True Par:** **4 moves** (`2 dots, 2 runs`: `Blk(B2) · W→ · W↓ · Prp(G3)` or `W↓ · W→` symmetry). Any wash after dropping `Purple` tears it apart — the Run button is the trap.
  - **Solver-verified wash-ending impossibility:** On an earlier par-3 draft (`Blk(B4) · W→ · Prp(G6)`), exhaustive verification with unwashed dots disabled caught a 4-move wash-ending bypass (`Prp · W← · Blk · W→`, exploiting `W← ∘ W→ = id` on open paper). Moving to the 2-axis diagonal (`6★`) closed that bypass completely: exhaustive search proves **0 wash-ending solutions exist at par 4 OR at 5 moves**; the shortest wash-ending solution requires **6 moves** (explicitly cancelling both axes).
- **Exactly one:** `tools/audit.ts` hard-fails if any other level in the campaign allows an unwashed drop at par (`1 / 37` exact).
- **Non-spoiler presentation:** Subtitle (`"Two bottles, four spots."`) and Hint 1 (`"Use 1 Black, 1 Purple (2 drops, 2 solvent runs)."`) give nothing away; `"Not every sheet ends with a wash."` appears at **Hint 2** at earliest, and there is intentionally no Field Guide entry for the punchline.

---

## 4. UI Declutter, Discovery Notes, and Editable Timeline

Playtest feedback highlighted that even after sticky mobile controls landed, competing chrome still crowded the filter paper, and SOLVENT's core cognitive load is *invisible history* (once a wash dries, the origin dot disappears). We shipped all three asks cleanly without compromising solver/par isolation:

1. **Further screen declutter:**
   - Collapsed the 2-row, 7-button mobile topbar into a **single 5-action row** (`Undo`, `Reset`, `Hint`, `Preview`, `⋯`), tucking secondary toggles (`BPY` pigment letters, `Tactile sound`, `Field Guide & Credits`) into an on-demand `⋯` popover.
   - Removed the Short/Long wash-length selector and the separate multi-line Rf Ruler box.
   - Integrated the **integer speed strip directly into the solvent selector** (`Water ●1 ◆2 ▲3` | `Ethanol ▲1 ●2 ◆3` when Ethanol is unlocked; a quiet single-line `Water (H₂O) · ●1 ◆2 ▲3` earlier).
   - Quieted grid coordinate labels (`A–I`, `1–9`), sharpening only the actively hovered, pinned, or edited column and row, and made the cell inspector strictly on-demand (hidden when idle).
2. **Ghost-Drop Planning Pin & Discovery Notes (non-committing):**
   - Tapping **`Pin`** (`N`) lets the player place a translucent dashed ghost drop on any open cell without adding a move or touching par/solve.
   - In Chapters 1–8, the ghost pin displays faint pencil-dashed predicted separation for that *single* hypothetical drop under the aimed solvent/direction. In Chapter 9 (*Mastery*), the ghost pin stays usable as a spatial origin marker without computing automated wash landings, preserving the locked preview exam.
   - One tap on **`+ Note`** saves the discovery as a pinned lab-notebook chip (e.g., `Blk B3 H₂O→ → ●C3 ◆D3 ▲E3`), and the **`Notes`** drawer also supports `+ Ink` rule snapshots and custom freehand notes. Neither ghost pins nor notes ever enter the timeline, move count, solver, or win check.
3. **Editable Zachtronics-Style Program Timeline (`src/engine/timeline.ts`):**
   - Replaced the static read-only history ribbon with an interactive, scrubbable **program timeline** backed by a pure immutable state module (`src/engine/timeline.ts`).
   - **Zero-desync guarantee:** The live paper board is *never* mutated out of sync with the move list — it is always derived purely via `deriveBoardAt(level, timeline.nodes, timeline.playhead)`.
   - **Scrub & Rewind:** Dragging the timeline slider, tapping `◀`/`▶`, or tapping step `0..N` rewinds the paper cleanly (spots un-separate, late drops vanish) with a dashed amber border indicating rewound view and a 1-tap `▶ Live` return.
   - **Edit & Re-simulate:** Tapping any dot node rewinds to that drop, highlights its cell on the paper, and opens an inline edit strip to **move its cell** (tap paper), **swap its ink**, **annotate the step with a note**, or **remove it** — automatically re-simulating every subsequent wash to the end of the program. Tapping any wash node lets the player change its **direction** or **solvent** in-place and re-simulate. Rewinding between moves and dotting/washing inserts cleanly at the playhead and re-simulates later steps.
   - **Full Undo / Reset / Hint / Solve consistency:** Every program mutation pushes a cloned `TimelineState` snapshot onto `undoStack`; move count is strictly `timeline.nodes.length`; solve detection runs on the derived final board (`deriveFinalBoard`). (Branching timelines were intentionally left out of scope to keep the phone timeline single-track and immediately legible.)

---

## 5. Landing Preview Policy, Visual Ring Language, Progression Gating, and Accessibility

- **Consistent Preview Policy:**
  - **Guided ON (Ch. 1–5 except `1-3`):** Landing preview starts ON so new players internalize water speeds, recipes, 4-way bearings, Deep `×2` collisions, and 2-axis crosswinds. (`1-3 Second Pass` is a deliberate single-level early prediction check starting OFF and toggleable anytime.)
  - **Intuition Mode OFF (Ch. 6–8 & Interlude `6★` — every sheet from `6-1` onward):** Landing preview starts **OFF** by default and stays freely toggleable via `Preview` (`P`). Every opener (`6-1`, `7-1`, `8-1`) respects this rule with zero exceptions, matching the Field Guide verbatim.
  - **Mastery Lock (Ch. 9 Synthesis):** Landing preview is **locked OFF** (`🔒 Locked`) across all four Chapter 9 sheets (`9-1..9-4`).
- **Four-Way Distinct Canvas Visual Language (shape + weight + dash, colour-blind safe):**
  - **Target wells:** Rounded-square corner brackets + hollow pigment glyph (plus double inner dashed ring & pigment `×2` badge for Deep targets). Distinct square geometry separates targets from circular spots and previews even in monochrome.
  - **Matched / Solved cells:** Soft emerald square cradle + subtle corner ticks + top-layer emerald `✓` badge — never draws an outer circular ring around a matched `×1` spot so solved `×1` never resembles Deep `×2`.
  - **Landing previews:** Fine-dotted circular rings + dotted trajectory filaments using strictly each pigment's true colour & shape glyph (segmented true-pigment arcs for mixed landings — never blended green/orange rings).
  - **Deep (`×2+`) live spots:** Bold double-walled concentric circular spot + pigment-coloured `×2` badge reserved strictly for same-pigment Deep spots (never drawn as a black `×2` on mixed stacks).
- **Spoiler-Safe Chapter & Field Guide Gating:** Sequential 2/3-chapter mastery unlock (`2/3, 2/3, 2/3, 3/4, 3/4, 4/6, 4/5, 3/4`) with a deliberate **Free Play** option in the Campaign Map that separates sheet access from spoiler reveal: unreached chapters display neutral titles (`Part IV`, `Part VII`, `Part VIII`) and the 9-entry Field Guide (Ch. 1–9) stays gated by natural progress unless the player explicitly confirms revealing spoilers. `"Campaign Complete ★"` is announced strictly at 37/37 matched sheets.
- **Tall-Phone Viewport Ergonomics & Persistence:** Tall phones (`≤ 900px`, `≥ 640px` height) use a `100dvh` flex shell with CSS container-query square board sizing (`min(100cqw, 100cqh)`) so Hint, persistent Lab Notebook (`localStorage`, global + per-sheet scope + badge count), Ghost Pin, or Timeline Edit resize the board smoothly without hiding rows 8–9 behind the dock or scrolling `SOLVENT / Map` off-screen. Rewinding a solved sheet derives unsolved state directly from the playhead, restoring controls/editing and displaying `Step X/N · Moves N`.

---

## 6. Audit Questions & Difficulty Heuristic Calibration (Item 5)

### A. Hint solutions vs. true par (`6-5`, `8-3`, `8-4`, `9-2`, `9-3`)
We audited both prior commits (`306b84e` and `2fceb84`) and the current codebase (`src/ui/hints.ts`, `src/levels/campaign.ts`, `tools/audit.ts`):
- In the repository, hints have always been generated programmatically from `level.canonicalSolution`, and `canonicalSolution.length` matched true solver par on all 36 levels (`6-5`: 5, `8-3`: 4, `8-4`: 4, `9-2`: 4, `9-3`: 4) — zero levels in the repo had Hint 3 longer than true par. (A likely source of the earlier 5-level mismatch note is comparing pre-fix or expanded single-wash step counts against 8-wash par.)
- **Explicit policy going forward:** **Hint 3 must ALWAYS present a true-par optimal solution**, never a longer suboptimal path. A player following hints step-for-step must always earn Par `★`. Both `tools/audit.ts` and `src/ui/progression.test.ts` assert exact equality (`canon.moves === res.par`, Hint 1 drop/run counts `=== (dotsAtPar, minRunsAtPar)`, Hint 2 wash count `=== minRunsAtPar`, Hint 3 step count `=== res.par`) across all 37 levels as a hard failure gate.

### B. Uncalibrated `estimateDifficulty` weights & Chapter 6 peak (`9.0`)
- **Heuristic, not measurement:** `estimateDifficulty()` in `src/engine/solver.ts` uses hand-authored structural priors (`par * 0.52`, `runs * 0.65`, `late +1.25`, `ethanol +0.95`, `wax +0.85`, `×2 +0.55`, `no-preview +0.45`, etc.) that are **not yet calibrated against empirical player telemetry**. We now explicitly label this column **`Heur.`** (*uncalibrated structural pacing heuristic*) in `docs/AUDIT.md` and code comments so it is never mistaken for measured difficulty.
- **Is the Chapter 6 Timing peak (`9.0` on `6-6 Three Beats`) intentional or a weight artifact?** Honestly, **both**:
  1. *Intentional pacing:* Chapter 6 (*Timing*) is intentionally the longest chapter (6 sheets) and the Act II conceptual wall ("Timing of drops is the heart of the game"), followed by deliberate breather openers in `6★ Leave It` (`5.6`), `7-1 New Solvent` (`4.0`), and `8-1 The Dam` (`4.3`).
  2. *Known weight bias:* Because the additive formula weights `par` (`6 × 0.52 = 3.12`) and `runs` (`3 × 0.65 = 1.95`) heavily, 3-run `6-6` scores `9.0` while 2-run `7-5 Inverted Catch` (`8.6`) and `8-4 Amber Lock` (`8.2`) score slightly lower even though Ethanol's permuted speed order and Wax compression carry steep first-encounter cognitive load.
- **Calibration plan:** Once playtest logs (median solve time, hint stage revealed, resets/rewinds per sheet) are collected across Chapters 1–9, regress those structural features against empirical log-solve-time and hint rate to replace the hand-picked constants.

### C. Post-Single-Wash Pacing Check (`docs/AUDIT.md`)
Re-running the exhaustive solver over all 37 single-wash sheets (`144ms` total) yielded **0 hard errors, 0 hint mismatches, and 0 pacing/necessity flags**:
- Every chapter climbs smoothly within itself (strictly monotonic in Ch. 1, 2, 3, 5, 6, 7, 8, and 9; Ch. 4 steady `4.1 → 4.0 → 5.0 → 5.6`).
- Every chapter opener breathes relative to the previous chapter finale (`-1.4, -1.7, 0.0, -1.3, -0.7, -3.4, -1.6, -4.3, -1.0`) — **zero** openers harder than the prior finale.
- Only three existing levels increased in par under the single-wash rule (`5-3 Slant`: `4→5`, `5-4 Crossfire`: `5→6`, `6-4 Counter-Current`: `4→5`), and in each case the extra wash creates genuinely readable geometry (2:1 slopes and 2-right/1-left counterflow) rather than rote length bookkeeping.

---

## 7. Opus Magnum Timeline Redesign, Corner Selection & Subtraction (Don's Redesign)

Following tall-phone playtesting, Don's verdict was direct: the previous linear chip timeline + scrub slider + step-edit drawer + inline ghost-pin bar + inline notes drawer was overdesigned — **five stacked chrome panels** competing with the filter paper and shrinking cells down to `24–28px`. The next leap was **subtraction**: replacing five panels with one spatial-temporal diagram that matches how both the player and the solver actually think.

### A. Opus Magnum Timeline Model (`src/engine/timeline.ts`, `src/ui/timelineView.ts`)
- **Two axes matching the engine:**
  - **X axis = time (Turns separated by vertical Solvent Wash dividers).** Washes partition time into turns (`T1 | W→ | T2 | W↓ | T3`). Drops in the same turn share a column because order within a turn does not matter.
  - **Y axis = ink drops, one row per drop.** Each row shows its ink swatch, coordinate (`C5`), and a single horizontal track of turn slots.
- **Direct spatial + temporal manipulation:**
  - **Drag horizontally across wash dividers** (or tap another turn slot) to change *when* a drop enters the paper. The board re-simulates live on every turn boundary crossing, including cleanly unsolving and restoring editing if a solved programme is perturbed.
  - **Select a row (or tap the drop on paper)** to cross-highlight both views and trace that drop's full multi-wash pigment trajectories directly on the board.
  - **Drag the selected drop on the filter paper** to move its origin cell with grid snapping and live pigment-trail preview (and immediate rejection feedback on wax or same-ink collisions).
  - **Wash gates are first-class vertical dividers:** tapping a wash gate opens a zero-shift floating popover to flip direction, switch solvent (`H₂O` / `EtOH`), swap order with a neighbour wash, or delete the wash.
  - **Par & move accounting:** `Moves = drops + washes`. Turns are free structural columns.

### B. Rule Change: Ban Same-Ink-Same-Cell (UI + Solver)
- **Rule:** Dropping the same ink onto the same cell twice is forbidden across all turns (same cell, *different* inks remains legal for Deep `×2` stacking in `4-1`, `4-3`, `4-4`, `5-4`).
- **Why:** Exhaustive solver verification confirmed **0 / 37** optimal solutions ever drop the same ink on the same cell twice. Enforcing it in both `src/engine/solver.ts` (`usedInkCell[4][81]`), `src/engine/simulator.ts` (`hasSameInkSameCell`), `tools/audit.ts` (`ERR:SAME_INK_SAME_CELL`), and the UI costs **zero par or solution-count changes** across all 37 sheets (`114ms` audit, 0 errors, 0 hint mismatches) while guaranteeing every drop row is uniquely identified by `(ink, cell)`.

### C. Spatial + Row Selection & Fixed Ink Corner Model (`src/engine/types.ts`, `src/ui/renderer.ts`)
Coordinates in a timeline row (`C5`) are not spatial information; the player thinks on the filter paper relative to targets, wax, and pigment paths.
- **Consistent fixed corner assignment per ink across the entire game** (documented in the Field Guide):
  - **Green** → **Top-Left (`TL`)**
  - **Purple** → **Top-Right (`TR`)**
  - **Orange** → **Bottom-Left (`BL`)**
  - **Black** → **Bottom-Right (`BR`)**
- Every drop paints its corner marker on its origin cell (even after washes carry its pigments away), so stacked cells advertise at a glance which inks live inside them.
- **Bidirectional selection:** tapping a row highlights the origin cell + full multi-wash pigment trails on the paper; tapping a drop's cell highlights its row.
- **Stacked-cell gestures (`2–4` inks on one cell):**
  - **Tap** cycles selection through the cell's drops in canonical corner order (`G → V → O → K`). When an ink bottle is active, tapping a cell that does *not* hold that ink stacks it cleanly; tapping a cell that already holds that ink (or whose drop is already selected, or using the compact `↖` Select toggle) cycles selection.
  - **Press-and-hold (`350ms`):** a radial charging ring fills smoothly around the cell, then expands into **four colour-coded quadrants** positioned at their fixed corners (`TL/TR/BL/BR`). Sliding into a populated quadrant and releasing selects that drop directly; releasing in an **empty quadrant** (or the **centre cancel zone** when all four corners are filled) cancels cleanly without changing selection.
  - **Mobile touch hygiene:** implemented on Pointer Events with `touch-action: none`, `-webkit-touch-callout: none`, `user-select: none`, suppressed `contextmenu`, and a `7px` movement threshold that cancels a pending hold and transitions straight into a board drag.

### D. Hard Constraint: Zero Page Scroll & Comfortable Cells
- **Fixed `100dvh` viewport shell (`overflow: hidden` during play):** dragging and scrolling cannot coexist on touch screens, so page scroll is eliminated completely during active play.
- On a tall phone (`390×844`), locking the Opus Magnum timeline strip to a steady `142px` frame preserves **`37×37px` board cells** across empty sheets, mid-solve sheets, 4-drop stacks, active Hints, and solved sheets — eliminating the previous `24–28px` board shrinkage and vertical board jitter.
- **Overlay sheets for secondary surfaces:** Campaign Map, Field Guide, and Lab Notes open as modal overlay sheets that scroll internally while board/timeline dragging is inactive.

### E. What Was Subtracted — and Why
One spatial-temporal diagram replaced five stacked panels:

| Former Panel / Feature | Disposition | Rationale |
|---|---|---|
| **Chip Timeline ribbon** | **Deleted** | Replaced completely by the Opus Magnum `Drops × Turns` matrix, where wash timing is visually obvious at a glance rather than encoded in sequential badges. |
| **Timeline Scrub Slider & `◀/▶` bar** | **Deleted** | Redundant once every Turn column header (`T1`, `T2`, `T3`) is directly tappable to inspect the board after any wash (with a single `▶ Live` pill when viewing an earlier turn). |
| **Inline Step-Edit Panel** | **Deleted** | Replaced by direct manipulation: drag drop horizontally to re-time, drag drop on paper to move cell, tap row swatch/× to swap ink or delete, tap wash divider to edit/swap/delete wash. |
| **Inline Ghost-Pin Bar** | **Subtracted to zero-panel toggle** | Kept as a lightweight decision tool (`⌖` button on the control row, `N` shortcut) because testing hypothetical drops without committing moves is genuinely useful on late chapters — but stripped of its permanent panel; while placed, a tiny floating pill (`Pin: Blk C5 · ×`) sits inside the canvas frame with zero layout shift. |
| **Inline Lab Notes Drawer** | **Moved off playfield into overlay modal** | Free-text notes never earn permanent vertical pixels during play, yet persistent observations help multi-session solvers. Moving Notes to a topbar `✎` button (keeping `localStorage` global + per-sheet persistence and the live count badge) preserves zero-cost utility while reclaiming the playfield. |

### F. Part A Polish Fixes
1. **Field Guide `"Reveal all entries (spoilers)"`:** Moved into a sticky `.modal-footer` (`#guide-spoilers-bar`) with explicit inline confirmation (`Confirm Spoilers`), unlocking all 9 entries immediately and persisting across reloads (`freePlaySpoilersUnlocked`), plus a `"Hide unreached spoilers"` toggle.
2. **Free Play hidden level names:** Unreached sheets in Free Play now display neutral IDs (`Sheet 7-1`, `Sheet 8-1`, `Sheet 6★`) alongside neutral chapter titles (`Part VII`, `Part VIII`) until naturally reached, solved, or explicitly spoiler-revealed — eliminating `"New Solvent"`, `"The Dam"`, and `"Leave It"` title leaks.
3. **Map scroll affordance:** Added top/bottom scroll-shadow gradients and an interactive `↓ More chapters` pill inside `.levels-scroll-wrap` that disappears once scrolled to the bottom.
4. **Cosmetics:** Fixed keyboard shortcut suppression inside text inputs so spaces in Lab Notes are never dropped; ensured opening Hint on `9-4` never enables `Reset` at `0` moves (`canReset = totalMoves > 0`); placed `#win-banner` cleanly in the bottom controls slot so the top-right `⋯` More-options popover can never overlap solved banner text.

