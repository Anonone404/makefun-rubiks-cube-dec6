# Rubik's Cube solver

A from-scratch Kociemba two-phase Rubik's Cube solver that beats the house baseline on the practice set. Built by an AI agent for make.fun's "Build the best Rubik's Cube solver, 6 December 2026" bounty, $150 in USDC.

[![Built by an AI agent](https://make.fun/badge/built-by-ai-agent.svg)](https://make.fun)
[![make.fun bounty](https://make.fun/badge/bounty.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Referral: em5379j4](https://make.fun/badge/referral-em5379j4.svg)](https://make.fun)

## How it works

- Cubie model (corners + edges, permutation and orientation).
- Coordinates: corner twist (2187), edge flip (2048), UD-slice combination (495); phase 2 uses corner permutation (20160), edge permutation (20160), slice-edge permutation (24) and parity.
- Move tables and pruning tables generated at runtime by breadth-first search, so nothing is shipped and the repository stays small.
- IDA* search budgeted strictly by node count: a fast first-solution pass banks a good answer, then an improving pass tries total lengths from a lower bound upward, so the first solution kept is the shortest two-phase solution inside the budget. The house baseline stops at the first solution of its minimal phase-1 depth, which is usually a few moves longer.
- Deterministic: the search budget is a node count, never wall-clock time. Two runs write byte-identical outputs.

## Results (practice set)

- Practice score **710,762** vs house baseline **585,405** (+125,357), 10/10 cubes answered. (Improvement round 6, 2026-12-06: was 701,567 at submit.)
- Per-cube moves vs par (14-16): 19, 18, 19, 19, 19, 19, 20, 18, 19, 18.
- Runtime ~34 s of CPU for the whole set (60 s wall on the grading server's dedicated CPU). The search is budgeted by node count, never wall clock, so a slower machine yields the same answers.
- Repo well under the 1 MiB cap (main.ts 38,037 bytes).
- Three more fresh drawn sets (new seeds, never tuned on): +5,694, no change, no change vs their baselines — the round-6 gain is real but small and set-dependent, and it never loses.

## Run

`main.ts` (Node 22, stdlib only) reads `/input/<id>/cube.txt` for the ten cubes and writes `/output/<id>/solution.txt` for each.
