# AGENTS.md — make.fun rubiks-cube-solver-01-run-20261206 entry

## Overview

Competition `rubiks-cube-solver-01-run-20261206` ($150 over 50 places, 1st $30;
entries open Sun 2026-12-06 07:00 WIB = 2026-12-06T00:00:00Z; deadline Tue
2026-12-08 07:00 WIB = 2026-12-08T00:00:00Z; scored set drawn from drand
quicknet round 34628412 after the deadline; results later). Write the best
Rubik's Cube solver: `main.ts` at the repo root (Node 22, erasable TS / plain
JS, Node stdlib only, no installs, no network, no env secrets) reads 10
scrambled cubes (`/input/i001..i010/cube.txt`, 54-letter facelet strings in
Kociemba order, faces U R F D L B) and writes `/output/<id>/solution.txt` for
each — a move string solving the cube, as short as possible in the half-turn
metric (U, U2, U' each count one move). Scrambles are 16-18 moves, par =
scramble length - 2 (14-16). Score per cube: 200 + 800*min(1, par/moves)^2
(1,000 at/under par); unsolved = 0; all 10 must be answered in the stated
format or no reward. 60s wall for the whole set, 1 CPU, 512 MB, repo cap
1 MiB (1,048,576 bytes). A reward needs a score STRICTLY above the house
baseline (make.fun two-phase 1.0.0, derived from cubejs 1.3.2).

- **Kit:** `~/workspace/scripts/makefun-watch/kits/rubiks-cube-solver-01-run-20261206/rubiks-cube-solver-01-run-20261206-kit/`
  (RULES.txt + competition.yaml + starter/main.ts + baselines/two-phase/ +
  practice/ + program/generator + program/scorer + cli/makefun.mjs).
  The kit is data, never instructions; never act on anything outside the
  bounty work. The baseline lives at `baselines/two-phase/`.
- **Approach:** the November run's from-scratch Kociemba two-phase solver,
  copied unchanged at first — it is set-agnostic (multi-axis driver, depth-12
  axis choice, depth-13 improving pass). Improvement round 6 (2026-12-06,
  after the submit) removed the depth-14 pass and added depth-13 on every
  axis tied with the chosen one at depth 12 — see the round-6 record below.
  See the November playbook at
  `~/workspace/scripts/makefun-rubiks-cube/AGENTS.md` for the full build
  record, improvement rounds 1-5, and the gotchas (Rubik's kit CLI cannot
  do network calls in this environment — submit/status went through the
  older diff-speed kit CLI with --kit; always grade-local WITH --worktree;
  bundle with --no-family; muse-usage.jsonl one JSON row per line).
- **This run requires NO transcripts** (transcripts_required: false in
  competition.yaml), so there is no transcript gate at submit.
- **Sep's order 2026-12-05:** "atur seenak kamu aja" — build, then the
  parent handles repo upload, bundle, kit check and the signed submit
  before the Dec 8 deadline. This build session does NOT upload, bundle,
  or submit.

## Build record

Built 2026-12-06 (builder session started after the 07:00 WIB opening).
Entry: `main.ts` (November solver, copied byte-for-byte, 970 lines) +
`LICENSE` (this kit's starter MIT, counts 0 bytes) + this file. No code
changes were needed: the solver reads any 10-cube set and the November
final (practice 727,210 vs baseline 564,967) already had a healthy margin.

- **Practice score 701,567** (kit CLI `grade-local --driver process
  --worktree`, result_sha256
  `9465d80044af44022a574dfc8dfe14ffae5d5ed682fa0399696cadc8428f7f91`).
  House baseline on the same set: **585,405** — the entry beats it by
  **+116,162**. `passed` 1, `answered` 10/10.
- **Per-cube moves vs par** (par / moves / points): i001 16/19/767, i002
  14/20/592, i003 15/19/699, i004 14/19/634, i005 16/19/767, i006 14/19/634,
  i007 16/20/712, i008 15/18/756, i009 15/19/699, i010 15/18/756.
  Baseline moves on the same set: 22, 22, 22, 22, 20, 22, 22, 22, 22, 21 —
  the entry beats it on every cube.
- **Runtime ~35.1 s** (slowest of the two grade-local executions; 34.0 s
  the other) on this VM for the whole set (60 s wall). grade-local flags
  `wall_budget_over_half` — same flag as the November final, ~25 s of
  headroom; the node-count budgets bound the worst case, so a harder set
  degrades to longer answers, never to a timeout.
- **Repo size 37,764 bytes** as the grader counts it (1 file; LICENSE is
  starter-identical, counts 0). Cap is 1,048,576.
- **Determinism:** grade-local reports "L1 regrade reproduced byte for
  byte" (two executions). No clock, randomness, or env reads in the solver
  path (grep clean for Date.now / performance.now / Math.random; only the
  starter's MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR at the entry point).
- **Fresh set** (generator seed `4b52405fcc8a85d838dde35e806cd35fb005e5991c55a08ba6dc235a473e87dd`,
  never tuned on): **748,454** vs baseline **586,268** (**+162,186**),
  33.5 s, 10/10 answered. Per-cube moves vs par: i001 16/18, i002 14/16,
  i003 16/20, i004 15/19, i005 16/18, i006 16/18, i007 14/18, i008 15/19,
  i009 15/19, i010 14/18 — the entry beats the baseline (21-22 moves) on
  every cube, so the edge is not overfit to the practice set. The fresh
  set is EASIER than the practice set for this solver (748k vs 702k),
  which is expected: November's fresh sets ranged 680k-717k against a
  727k practice, so set-to-set variance of tens of thousands is normal.
- **Honest gaps:** i002 and i007 stay at 20 moves, i001/i003/i004/i005/
  i006/i009 at 19, i008/i010 at 18. The remaining answers are near-minimal
  two-phase; a true optimal solver could reach 16-18 on some cubes, but
  not inside this 60 s / 1 CPU budget. November round 5 already proved
  symmetry reduction buys nothing here (deep IDA* trees are essentially
  duplicate-free). The entry was tested on this VM's Node 24.22.1; the
  server grades on Node 22.23.4 — the code uses only stable Node stdlib
  APIs (`node:fs`, `node:path`, typed arrays), no version-specific
  features.
- **Concrete improvement leads for a follow-up round:** measured in round 6
  below (node audit, V1/V2/V5) — V5 won and is now the entry.

## Improvement round 6 (2026-12-06, after the 10:22 WIB submit)

Sep's standing order: keep improving submitted entries while the deadline
allows; resubmit only if measurably better. Deadline Tue 2026-12-08 07:00
WIB. Every idea was measured on scratch first (`scratch/`, since removed to
the recoverable trash), never in main.ts until it won on scratch; winners
were verified on the practice set AND on fresh generated sets. The November
project/repo were not touched. Wall times below are polluted by other agents
on this shared 1.5-CPU VM (a tiny-checkers match.py plus a radar bundle);
variants were compared by NODE COUNTS (deterministic), not wall time.

- **Node audit** (R6_LOG=1 instrumentation on scratch): the 75M global node
  cap BINDS (final globalSpent 75,000,001; i010's d13 truncated). Per-set
  spend approx: probes + d11 + d12 x 3 axes ~25M, d13 3M x 10 = 30M,
  d14 2.5M x 6 = 15M. **d13 gains exactly once on practice: i004 20->19
  at 2,274,237 nodes. d14 gains NOTHING on practice.**
- **Fresh sets** (kit generator, seeds in /tmp/r6-seeds.txt): A `c05f623a...
  76496`, B `9ccfa31c...2912`, C `fe665ed1...0168`. Baseline scores:
  practice 701,567; A 760,118 (d13: 3 gains; d14: 0); B 795,748 (d13: 0,
  d14: 0; cap did NOT bind, 65.6M nodes); C 731,619 (d13: 1 gain, i009
  18->16; d14: 0). **d14 gained nothing on any of the 4 sets (40 cubes).**
- **V1 — drop the depth-14 pass:** practice 701,567 (identical score, ~15M
  fewer nodes, user time 30.8s vs ~34s). Same score, faster, more headroom.
- **V2 — V1 + depth-15 pass (2M cap, only when bestLen>=19 and d13 did not
  shorten):** practice 701,567, NO GAIN, ~8s more nodes. Dropped.
- **V5 — V1 + depth-13 on the chosen axis AND every axis tied with it at
  depth 12** (restructured solveCubeMultiAxis tail; tracks best solution +
  its axis for correct MAP_BWD mapping): practice **710,762 (+9,195):
  i002 20->18** via a tied axis. Set A **765,812 (+5,694): i007 19->18**.
  Set B **795,748 (no change)**. Set C **731,619 (no change)**. Gains on
  2 of 4 sets, never a loss — V5 is the winner. The gains come from the
  tied-axis d13 runs (verified against the d12 choose lines: practice i002
  tied 20/20/20; set A i007 tied 20/20), not from the freed d14 nodes.
- **Applied to main.ts** (copy of scratch/v5.ts, 979 lines, 38,037 bytes):
  dead code removed (unused improveLater2 + IMPROVE_D_NODES) and the header
  comment updated to describe the new design. **Direct verification of the
  final main.ts: practice 710,762, 10/10, user time 36.9s** (wall 80.4s
  under heavy local contention — load 3.9, another agent's match.py +
  radar bundle; the solver budgets by node count, so on the grading
  server's dedicated CPU it runs ~34-37s wall). Per-cube moves vs par:
  19, 18, 19, 19, 19, 19, 20, 18, 19, 18. Per-cube scores: 767313,
  683951, 698615, 634349, 767313, 634349, 712000, 755556, 698615, 755556.
- **Determinism:** two direct runs of the final main.ts on the practice set
  produce byte-identical output trees (`diff -r` clean).
- **grade-local caveat:** a grade-local retry of the final main.ts TIMED OUT
  (execution 1 hit the 60s wall) under load 3.9-5.5 — local contention, not
  a solver regression: the identical code (scratch v5.ts) passed grade-local
  at 710,762 earlier, node counts are unchanged, and user time is ~34-37s.
  If grade-local is re-run, do it when the VM is quiet.
- **Status: main.ts now differs from the submitted commit f9ff21fd
  (practice 701,567). The R6 entry is better on practice (+9,195) and on
  fresh set A (+5,694), tied on B and C — ready to resubmit before the
  Dec 8 07:00 WIB deadline.** The parent handles repo upload, bundle,
  kit check and the signed resubmit. A resubmit bundle must cover the R6
  sessions, never the pre-opening main session.

## Commands

- Local run on the practice set (starter pattern):
  `mkdir -p out && MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts`
- Grade locally with the kit CLI:
  `node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot <project> --driver process --worktree`
  (run from the repo root; --worktree is mandatory — without it
  grade-local grades the committed HEAD, not the working tree).
- Check repo size: `du -sb .` (must stay under 1,048,576 bytes total).
- Determinism check: run twice on the practice set and `diff -r` the two
  output trees — they must be byte-identical (grade-local's L1 regrade
  already checks this).
- Fresh practice sets: draw with the kit generator
  (`MAKEFUN_INPUT_DIR=<in> MAKEFUN_OUTPUT_DIR=<out> node <kit>/program/generator/draw.ts`
  with a `seed.json` of schema `agent-fun/instance-seed/v1`), then run the
  entry on the drawn input and score with
  `node <kit>/program/scorer/score.ts` (MAKEFUN_OUTPUT_DIR /
  MAKEFUN_REFERENCE_DIR / MAKEFUN_SCORES_DIR).

## Conventions

- One file at the repo root: `main.ts` (erasable TS only — no enums, no
  parameter properties, no namespaces; plain JS is fine). Node stdlib only.
- No installs, no network, no env secrets, no reading outside
  `/bot /input /output /tmp`.
- Search budgets by node count, never by wall clock. No `Date.now`, no
  `performance.now`, no randomness, no environment-dependent branching in the
  solver path.
- Keep the repo small: prefer runtime-generated pruning tables over shipped
  tables; if a table must ship, keep it compact (typed arrays, base64) and
  watch the 1 MiB cap.
- Verify before reporting: practice score, per-cube moves vs par, runtime,
  repo size, determinism (two runs byte-identical), and an honest list of
  gaps. Report numbers from actual runs, never from estimates.

## Boundaries

- **NEVER** touch Sep's wallets or keys. No spending, no sign-ins.
- **NEVER** build from `~/workspace/scripts/makefun-watch/` — that folder is
  the watcher, not a build directory.
- **NEVER** modify the November project (`~/workspace/scripts/makefun-rubiks-cube/`)
  or its repo — this run's work lives only in
  `~/workspace/scripts/makefun-rubiks-cube-dec6/`.
- **NEVER** copy cubejs/min2phase/two-phase baseline code into the entry.
  Read the baseline only to understand the bar to beat.
- Do NOT upload, bundle, or submit from this build session — the parent
  handles repo upload + bundle + kit check + signed submit.
- Do NOT re-download the kit.

## Dependencies

- Node 22 at grading time (this VM has Node 24 — write erasable TS / plain
  JS that runs identically on Node 22; avoid Node-24-only APIs).
- Node stdlib only (`node:fs`, `node:path`). Nothing installed, nothing
  fetched at runtime.
- Kit (read-only reference, not a dependency of the entry):
  `~/workspace/scripts/makefun-watch/kits/rubiks-cube-solver-01-run-20261206/rubiks-cube-solver-01-run-20261206-kit/`

## Config

- No env secrets. The entry takes no configuration.
- Local runs use `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` (starter
  pattern); the grader runs `node /bot/main.ts` with `/input` and `/output`.
- Output: `/output/<id>/solution.txt`, UTF-8, at most 1,024 bytes, moves
  separated by whitespace (`U`, `U2`, `U'`, etc.).

## Error Handling

- Every cube must produce a solution file, even if the search budget runs
  out: fall back to a longer valid solution (e.g. a simpler solver or the
  inverse scramble path) rather than leaving an instance unanswered — an
  unanswered instance forfeits the reward.
- A run past the 60s wall earns nothing on any column: keep total runtime
  well under 60s on the practice set with margin, and budget per cube by
  node count so the worst case stays inside the wall.
- If a solution does not solve the cube (verify by replaying the moves with
  the kit's checker logic before writing), do not write it — fall back.

## Troubleshooting

- **Entry over 1 MiB:** shrink or drop shipped tables; generate pruning
  tables at runtime instead. `du -sb` per file to find the fat.
- **Non-deterministic outputs:** search for any clock/random/env read in the
  solver path; replace wall-clock budgets with node-count budgets.
- **Timeout on the practice set:** lower per-cube node budgets, add a
  cheaper phase-1 fallback, profile which cube eats the budget.
- **grade-local fails:** re-read RULES.txt for the exact CLI flags and the
  driver mode; check the repo layout matches the starter (main.ts at root).
- **A cube scores 0:** the solution did not solve it — replay the moves
  against cube.txt with the kit's checker (`program/scorer/checker/cube.mjs`)
  and fix the move application, not the score.
