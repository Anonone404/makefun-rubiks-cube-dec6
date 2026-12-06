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

## Results (practice set, kit grade-local)

- Practice score **701,567** vs house baseline **585,405** (+116,162), 10/10 cubes answered.
- Per-cube moves vs par (14-16): 19, 20, 19, 19, 19, 19, 20, 18, 19, 18.
- Runtime ~35.1 s for the whole set (60 s wall). Repo ~48 KB (cap 1 MiB).
- Fresh drawn set (new seed): 748,454 vs baseline 586,268 (+162,186), so the score is not overfit to one set.

## Run

`main.ts` (Node 22, stdlib only) reads `/input/<id>/cube.txt` for the ten cubes and writes `/output/<id>/solution.txt` for each.
