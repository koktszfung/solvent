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

---

## 8. One-Moment Rendering Model, Draggable Solvent Bar, Scroll Affordances & v3 Campaign (Don's Follow-Up)

After real-phone playtesting of the Opus Magnum timeline, Don identified three remaining issues — two usability bugs and one fundamental puzzle-feel flaw:
1. **Instant re-simulation killed the reveal:** because the board always displayed the final post-wash state alongside full multi-wash pigment trails, editing became total-knowledge trial-and-error — players could read the solved answer off the paper without ever running a wash or watching pigments smear across the sheet.
2. **Timeline scrolling was undiscoverable:** with 8 drop rows and 6 washes (`T1–T7`), mobile OSes hid scrollbars completely; there were no edge fades, no chevrons, no row/turn counts, no auto-scroll on new rows/turns or board taps, no edge auto-scroll when dragging a pill to an off-screen turn, and ~1.5 rows of blank overscroll space at the bottom.
3. **Mid-level board shrink on real phones:** real phone browsers with visible address bars have `100dvh < 780px`, bypassing the previous `@media (min-height: 780px)` fixed timeline rule so row 4 shrank the filter paper by ~11% mid-level.

### A. Fundamental Fix: The Board Renders One Moment; the Timeline Holds the Whole Programme
Instead of reverting the Opus Magnum timeline, we separated **programme state** (owned by the timeline) from **rendered temporal state** (owned by the playhead):
- **Solid = now; Ghost = not now (`src/ui/renderer.ts`, `src/main.ts`):**
  - A playhead (`playheadTurn ∈ [0..washes.length]`) sits in one turn column. The board renders **only that moment** (`deriveBoardAtTurn(level, program, playheadTurn)`): pigments currently on the sheet after all washes before `playheadTurn`, plus drops placed in `playheadTurn`. Present-moment spots are **solid** — the only real substance on the paper.
  - **Past drops (`d.turn < playheadTurn`) are ghosts:** quiet dotted origin markers with hollow ink-coloured corner rings. History, not substance; their pigments have already travelled.
  - **Future drops (`d.turn > playheadTurn`) are ghosts:** dashed translucent ink rings with hollow corner rings + faint centre pips. Intention, not substance yet — still selectable and draggable on the paper (tapping a ghost lights up its timeline row; stacked solid + ghost cells preserve fixed `G` TL / `V` TR / `O` BL / `K` BR corners and hold-expand quadrant picking), with **zero** future pigment paths, trails, or settled spots leaking into the present.
- **Strictly 1-step preview (`computeOneStepPreview` in `src/engine/timeline.ts`):**
  - Deleted multi-wash pigment trails (`drawSelectedDropTrace`) completely.
  - When Preview is enabled, the renderer computes **at most one wash ahead from the playhead's current moment only** — using only solid spots currently on the sheet and projecting them across `washes[playheadTurn]` (or the aimed solvent button when at the end turn). Future drops receive **zero** preview; past drop origins receive **zero** preview; moving the playhead immediately recomputes preview for that single moment alone.
- **Restoring the animated reveal (`launchWashStepAnimation`, `playAllRemainingWashes`):**
  - Integrated compact transport controls (`◀`, `T1 / T3`, `▶`, `▶▶`, `↺`) directly into the timeline header bar (`.om-bar`), with `[` / `]` keyboard shortcuts.
  - Editing a drop or wash earlier than the playhead rewinds `playheadTurn` to the edited moment so downstream washes stay un-simulated until the player steps (`▶`) or plays (`▶▶`) them — bringing back the tactile capillary smear and climax of watching pigments separate into the target. Solved status still derives strictly from the programme at the final turn (`isProgramSolved`).

### B. Draggable Solvent Bar (`shiftWashGate` in `src/engine/timeline.ts`, `attachWashBarDrag` in `src/ui/timelineView.ts`)
- Every wash pill and vertical wash divider in the timeline can be dragged horizontally across its adjacent turn column (`| a b | c d |` → drag right → `| a b c d |   |`; drag left → `|   | a b c d |`), regrouping every drop in that turn relative to that wash in one gesture without dragging pills individually.
- **Order invariant:** wash bars never cross neighbour bars (dragging past a neighbour triggers a visual wall-bump highlight; reordering washes stays an explicit action via the wash tap popover's swap buttons).
- Drops stay anchored to their board coordinates — only their turn index shifts as the wash cut passes them. Empty turns (consecutive washes and trailing turns, required by `3-4 Still Life` at par 4) remain completely legal. Snaps to column boundaries with rAF edge auto-scroll.

### C. Discoverable Dual-Axis Scrolling & Constant Board Size (`src/ui/timelineView.ts`, `src/styles/main.css`)
- **Persistent dual-axis scroll affordances:** custom always-visible hairline scrollbar thumbs (`.om-sb-v`, `.om-sb-h`, unaffected by mobile OS auto-hiding), directional edge fades, tappable scroll chevrons (`‹ › ▲ ▼`), live overflow count badges (`"3 of 8 rows"`, `"T4 of T7"`), and calibrated viewport dimensions so the next hidden row (~15px of row 4) and next hidden turn column (`T5`) visibly peek at the edges.
- **Atomic auto-reveal & edge auto-scroll:** adding a drop, adding a wash, advancing the playhead, or tapping/cycling/hold-picking a hidden drop on the board automatically scrolls both axes in one atomic `scrollTo({ top, left })` call so the row and turn pill appear immediately; dragging either a drop pill or a wash bar near the left/right viewport edge smoothly rAF-auto-scrolls off-screen turns into view in one gesture (while vertical finger swipes on pills still scroll rows via directional intent locking).
- **Overscroll clamping & unmistakable selection:** explicit `grid-auto-rows`, `align-content: start`, `overscroll-behavior: none`, and `clampScrollBounds()` leave `0px` blank space below the last row; selected rows receive a full-row amber highlight, left colour bar, and crisp double-ring halo on their pill token.
- **Zero board shrink across all screen heights:** `.om-scroll-wrap` now uses an unconditional fixed height at every breakpoint (`138px` desktop, `120px` tall phone `390×844` → constant `37.3px` cells across 0–8+ rows and 6 washes, and `84px` compact phone `< 760px` tall → constant `30.3px` cells with `0.0px` mid-level shrink).

### D. Redesigned Campaign v3 (`28` Curated Levels · `6` Chapters)
Incorporated the tightened 28-level, 6-chapter campaign (`src/levels/campaign.ts`, `src/ui/progression.ts`, `tools/audit.ts`, `docs/AUDIT.md`):
- **6 focused chapters:** *1. First Wash* (`1-1`–`1-4`), *2. Confluence* (`2-1`–`2-5`), *3. Timing* (`3-1`–`3-5`, including **`3-4 Still Life`** as the sole unwashed final-drop sheet at par 4 with wash-only par 6), *4. Second Solvent* (`4-1`–`4-6`), *5. Wax* (`5-1`–`5-4`), and *6. Synthesis* (`6-1`–`6-4`, Preview locked off, culminating in unique-solution **`6-4 Distillation`** at par 5 combining `×2`, `mix`, `late`, `EtOH`, `H₂O`, and two wax barriers).
- **Intuition mode** starts OFF by default from Chapter 3 onward (toggleable in Ch. 3–5, locked off in Ch. 6), with 6 progress-gated Field Guide entries updated for the one-moment model and draggable solvent bar.
- **Exhaustive verification:** `bun run audit -- --write` verifies **28/28 levels in ~43ms** with **0 hint mismatches, 0 hard errors, and 0 pacing/necessity flags**, backed by 24 automated unit tests (`bun test`) and end-to-end Playwright tall-phone (`390×844`), compact-phone (`390×700`), and desktop (`1280×800`) verification.

---

## 9. Controls Subtraction, Immediate Direction Wash & Reversible Animation Model

Building on the shipped 28-level v3 campaign and one-moment rendering model, this pass removes redundant chrome/scaffolding and replaces wash playback with a unified, deterministic, time-reversible animation engine:

1. **Subtraction — Ghost Pin & Preview Removed Everywhere:**
   - Deleted Ghost Pin (`⌖`), floating pin overlay, `N` shortcut, and Field Guide copy completely; the programme timeline and past/future drop ghosts already hold planning intention.
   - Deleted the landing-preview toggle (`Preview` / `P`), `computeOneStepPreview`, `previewByDefault`, and all landing-preview canvas rendering everywhere. One-moment solid/ghost rendering, explicit integer speeds (`1·2·3`), small opening targets, and Prev/Next re-watching teach without leaking future state.
2. **Unified Control Row (`← ↑ ↓ →`  |  `⏪ ⏯️ ⏩`):**
   - **Immediate Direction Wash (left cluster):** arming Water or Ethanol and tapping a direction immediately inserts that wash at the current playhead turn (splitting the programme there — shifting later drops right by `+1` rather than silently appending at the end), updates the timeline, and plays the wash smear animation advancing the playhead past the new wash. No Run/Insert confirmation button and no confirmation dialog (Undo and timeline editing make every wash cleanly reversible).
   - **Thumb-Sized Transport (right cluster, always visible — no jump-to-end):** `⏪` Prev, `⏯️` Play/Pause, `⏩` Next (`50–52×44px` primary targets, kept permanently visible at the bottom of the dock across both playing and solved states with `0.0px` board resize). Duplicate tiny transport buttons and `▶▶` jump-to-end were removed from the timeline header bar.
   - **Play / Pause Semantics:**
     - Pressing **Play** (`⏯️` / `Space`) from idle runs the **entire programme from blank paper** (Turn 1 drops → Wash 1 → Turn 2 drops → … → final drops).
     - Pressing **Pause** while playing freezes cleanly mid-wash or mid-drop at exact elapsed milliseconds; pressing **Play** while paused resumes seamlessly from that exact frozen frame.
     - Pressing **Prev** or **Next** while paused mid-wash reverses or completes that wash smoothly from its frozen canonical progress `u`.
     - Any edit or drag during playback, rewind, or pause cancels the animation immediately and settles at the target moment so dragging never queues or stalls.
3. **Finish Playback (`src/engine/animation.ts`, `src/main.ts`):**
   - Freshly solving a sheet immediately records completion/star in `localStorage` (even if skipped), settles briefly (`320ms`), then automatically plays the entire programme once from blank paper — including `3-4 Still Life`'s unwashed Purple final drop landing last — before settling (`180ms`) and revealing the solved banner, emerald pulse, and win chime.
   - Skippable anytime by tapping the paper (or `Space`/`Esc`/`Enter`), respects `prefers-reduced-motion: reduce`, and remembers celebrated signatures per level so re-entry, scrubbing, editing back to an already-celebrated state, or manual Play/Replay never retrigger it.
   - Slower, savoury wash pacing (`720ms` sweep + `320ms` lingering trail/tint fade) lets the chromatographic bloom read cleanly.
4. **Exact Frame-for-Frame Time-Reversed Rewind (`src/engine/animation.ts`, `src/ui/renderer.ts`):**
   - Forward and reverse wash/drop steps share a single pure canonical-time evaluator `evaluateWashFrame(step, canonicalU)` where `canonicalU ∈ [0, 1]` advances `0 → 1` forward and `1 → 0` in reverse over the recorded deterministic forward `PigmentMotion[]`.
   - Pressing **Prev** (`⏪`) or tapping an earlier turn header plays the exact recorded motions backwards (trails retract into drops, Deep spots split back apart, wax-clamped spots glide cleanly off barriers without inference, meniscus recedes to entry edge, and drops un-land back into translucent ghosts). Multi-wash rewinds reverse washes last-wash-first with gentle speed scaling (`1.0×` single-wash inverse up to `2.2×` for 6-wash rewinds, never teleporting).
5. **Visual Honesty, Selection Borders & Playtest Leak Fixes:**
   - **Selection borders:** Fixed CSS specificity so `:hover:not(:disabled)` can never outrank `.active` (and kept selected ink active in every mode including Select mode); both the selected ink and armed solvent always display a crisp `--ink-primary` black border.
   - **Single-source corner regression test:** `resolveHoldPickerCorner`, `drawDropOriginCorners`, and `drawHoldPickerOverlay` now all read from `INK_CORNER` / `CORNER_INK_ORDER` (`G` TL, `V` TR, `O` BL, `K` BR), locked down by automated unit tests.
   - **Count-neutral target brackets & mixed Deep badges:** Unmatched target brackets always use one neutral warm charcoal-umber (`#685D4E`) rather than repeating pigment colours across 4 corners; pigment identity and counts appear exclusively via centre glyphs/letters plus explicit pigment-coloured `×2` badges for both single and mixed Deep targets (`1/1/1`, `1/1`, `2/1`, `2/2/1`, Labels ON and OFF).
   - **Small leaks fixed:** green target-match ticks appear strictly on the final turn (never intermediate turns); Solved-banner `Replay` replays the animation non-destructively (and `Reset` is Undo-able); per-level programmes and playheads persist across level navigation; tapping separated board pigments in Select/Solved mode selects and scrolls their timeline row into view; past/future ghosts have boosted legibility without becoming solid; and `2-1 Double Dose` keeps only `"Heavy hand."` without the extra teaching note.

---

## 10. Final Subtraction, Verbosity Cuts, Finish Replay Performance & Swappable Wash Bars

Following live playtesting of `3ed5c51`, this pass removes the remaining visual redundancy, elevates Finish Replay into a genuine chromatographic performance, speeds up rewind navigation, restores training-wheel preview strictly where it leaks nothing, and unlocks drag-to-swap wash reordering:

1. **Lab Notes & Target Minimap Removed:**
   - Deleted Lab Notes completely (topbar button, modal overlay, `L` shortcut, Field Guide references, and `notebook` storage types); `parseSaveJson()` cleanly ignores and drops legacy `notebook` data from existing saves without errors.
   - Deleted both desktop and mobile `TARGET` minimap panels and legend copy (`Corners = Target`, `Double ring = Deep`); targets already live directly on the paper as count-neutral brackets. Kept only a single compact totals line (e.g. `●1 ◆1 ▲1`) integrated into the board header, reclaiming vertical and horizontal space for larger, constant-size paper cells.
2. **UI Verbosity Cuts:**
   - Removed repeated chrome from the play screen: footer credits (retained verbatim in Field Guide), timeline instruction banner & duplicate floating `T1` pill, `"Tap to place · drag drop to move"`, `"Arrow washes Water now"`, `"Water armed"`, `"(H₂O)"`, `"WASH & PLAYBACK"`, touch ink keyboard hints, wash toast speed recaps (at most `"Water →"`), solved panel's duplicate `"Optimal"` and repeated par, and the `1-1` teaching callout once solved.
   - Shortened header pill to level ID only (`1-1`), combined chapter + title onto a single line (`Ch.1 First Wash · First Bloom`), simplified ink buttons to colour + shape chips (keeping ink names for screen readers via `.sr-only`), shortened `"1. Dot Ink"` / `"2. Solvent"` to `INK` / `SOLVENT` after Chapter 1, condensed the solved panel to one line (`★ Optimal · 2 moves`), and shortened `"Field Guide & Credits"` to `"Field Guide"`.
   - Gated timeline retiming guidance to a one-time floating hint on first timeline interaction (`seenTimelineHint`), and moved cell pigment composition behind long-press inspection.
3. **Finish Replay as Performance (Zero Skip Text):**
   - Every fresh solve — including when triggered by the final wash or by retiming an earlier turn — plays the whole programme once from blank paper as a chromatographic performance: target brackets fade away as replay begins, watercolour trails linger as fading ribbons across washes so the full separation geometry reads at once, the final wash slows to `0.6×` (`3-4 Still Life` slows and holds on the final Purple drop), ribbons fade, the paper gently dries (warm tone shift + sharpened spot edges), and ghost origins fade last before the one-line solved banner appears.
   - Removed all `"tap to skip"` copy everywhere in UI and strings; tapping/keypress still skips silently, completion/star record immediately even if skipped, `prefers-reduced-motion` is respected, and re-entry / scrubbing / manual Play never retrigger Finish Replay.
4. **Quicker Time-Reversed Rewind (`src/engine/animation.ts`):**
   - Raised rewind speed scale to `1.75×` on single-wash rewinds (`computeRewindSpeedScale(1) = 1.75`) and up to `3.2×` on multi-wash rewinds while keeping exact frame-for-frame canonical time-reversal (retracting trails, splitting Deep spots, never an opposite wash or teleport).
5. **Scoped Single-Direction Preview (`1-1` & `1-2` Only):**
   - Restored landing preview strictly on levels with a single wash direction (`level.directions.length === 1`: `1-1 First Bloom` and `1-2 Missing Middle`), visible immediately on touch after placing ink (not hover-only) as training wheels for the `1·2·3` speed ladder. From `1-3 Rising Tide` onward: zero preview, zero toggle.
6. **Playtest Polish Fixes:**
   - Made Select mode (`↖`) and ink selection mutually exclusive so only one control reads active at a time.
   - Tapping separated pigments on the board reveals and scrolls their timeline row into view (with smooth scroll preservation across renders).
   - Boosted past/future ghost legibility with cream halos and hollow dashed future styling while fixing mid-wash `ghostRefTurn` / `cornerTurn` so future-turn drops never render solid while the playhead is earlier.
7. **Drag-to-Swap Wash Bars (`reorderWash` in `src/engine/timeline.ts`, `src/ui/timelineView.ts`):**
   - Dragging a wash bar past an adjacent neighbour's centre smoothly slides the neighbour aside and swaps the two washes' order while every drop keeps its exact turn (`|a| W→ |b| E↓ |c|` → `|a| E↓ |b| W→ |c|`). Live re-simulation updates the board immediately, `playheadTurn` stays unchanged, and Undo restores the prior order cleanly.

---

## 11. Cap-at-3 Stacking (`≤ 3`), Full-Cell 64-Color Swatches & 3-Lane Shaped Pips

To unite the puzzle quality of stacking (exact target-count hints, sharp compound bottle choices, fluid timeline editing) with clutter-free legibility at `37×37px` phone scale:

1. **Same-Colour `≤ 3` Limit (`MAX_PIGMENT_COUNT = 3` in `src/engine/types.ts`, `src/engine/simulator.ts`, `src/engine/solver.ts`):**
   - Every cell holds `0–3` layers of each primary pigment (`B`, `P`, `Y`), giving $4^3 = 64$ possible cell states.
   - Pigments travel independently through occupied cells and through one another, stopping only at wax or the paper edge. Any same-colour count past `3` merges cleanly into `3` (`min(sum, 3)`).
   - Because `min(3, min(3, a) + b) === min(3, a + b)` and same-colour pigments in the same cell never split apart on later washes, the solver retains an exact semiring homomorphism over wash sequences — auditing all 33 levels exhaustively in ~450ms with zero approximations and keeping timeline editing 100% fluid (no cap-triggered illegal states).
2. **Locked Visual Grammar (`src/ui/renderer.ts`):**
   - **Full-cell 64-color weighted swatches (no circle underneath, no darkening):** every stained cell fills completely with the linear-RGB barycentric mixture symmetrically decomposed over the 7 exact anchor colours (`B #1D56A8`, `P #C8286B`, `Y #DC9000`, `G #1E7A50`, `V #6B3691`, `O #D65C14`, `K #27232A`), preserving every anchor hex digit-for-digit.
   - **3-lane horizontal shaped color pips (`●` Blue, `◆` Pink, `▲` Yellow):**
     - **Target empty (missing):** `cell color` → cream outline (`#FAF7F0`) → target-colour dashed outline → cream fill.
     - **Target filled / live:** `cell color` → cream outline (`#FAF7F0`) → solid target-colour fill.
     - **Wrong pigment / unwanted extra:** filled pip layers + pure cream `×` cutout (`1.15/37 × s` stroke, lowered `+0.28r` centroid on Yellow triangles) with exact analytical ray-edge intersection so every arm protrudes the **exact same perpendicular distance `d = 0.44r`** past the cut edge.
   - **Target frames:** crisp cream corner brackets on coloured tiles (charcoal-umber on blank paper), switching to a cream + emerald inset border when matched.
3. **33-Level, 7-Chapter Campaign (`src/levels/campaign.ts`, `docs/AUDIT.md`):**
   - Restored all **28 classic stacking puzzles** (`Ch. 1–5` and `7-1..7-4`), all verified at exact par with zero shortcuts.
   - Added **Chapter 6: Overflow** (`6-1 The Funnel`, `6-2 Tidewall`, `6-3 Spillway`, `6-4 Counterweight`) — 4 unique-solution (`sols = 1`) puzzles strictly requiring `4 → 3` overflow across Water, Ethanol, and late-drop timing.
   - Added **Grand Finale `7-5 Chromatograph`** (`par 7`, `4 drops, 3 runs`, `sols = 1`), strictly requiring every mechanic in the game (`×2` stacking, `≤ 3` overflow cap, late drop, Water + Ethanol, and twin wax barriers).



