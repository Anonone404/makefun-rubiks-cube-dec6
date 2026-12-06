// main.ts — a from-scratch Kociemba two-phase Rubik's Cube solver.
//
// Written for make.fun competition rubiks-cube-solver-01-run-20261129. The entry
// reads ten scrambled cubes and writes one move string per cube, as short as it
// can find in the half-turn metric.
//
// Design (my own implementation of Kociemba's two-phase algorithm):
//   - a cubie model (corners + edges, permutation and orientation),
//   - coordinates: corner twist (2187), edge flip (2048), UD-slice combination
//     (495); for phase 2 the URF..DLF corner permutation (20160), the UR..DF
//     edge permutation (20160), the slice-edge permutation (24) and the corner
//     parity bit,
//   - move tables and pruning tables generated at runtime by breadth-first
//     search (nothing shipped, so the repository stays small),
//   - IDA* search budgeted strictly by node count: first a fast "first
//     solution" pass (minimal phase-1 depth, at most 22 moves) to bank a good
//     answer, then improving passes that explore the phase-1 tree to depth 11,
//     12 and 13, trying phase 2 at every subgroup node they meet and keeping
//     the shortest total found. The house baseline stops at the first
//     solution of its minimal phase-1 depth, which is usually a few moves
//     longer than the shortest total, and that gap is what this entry takes.
//     The depth-13 pass is a capped partial exploration (3M nodes per cube):
//     it finds most of the one-move improvements a full depth-13 tree would,
//     at a bounded cost. There is no depth-14 pass: measured over the Dec
//     practice set and three fresh sets (40 cubes) it gained nothing, while
//     burning 15M nodes a set — those nodes now fund the depth-13
//     stages, which the 75M global cap used to truncate on the last cubes.
//     The whole run stays well inside the 60 s wall.
//   - the phase-1 heuristic is the max of three pattern databases: (slice,
//     twist), (slice, flip) and (twist, flip). The joint twist/flip table
//     is the strong one: fixing twist and flip together often takes more
//     moves than either alone, and it cuts the phase-1 trees ~3x.
//   - the improving pass visits children closest-to-subgroup first (a fixed
//     function of the state, so outputs stay deterministic) and prunes a
//     child as soon as one table already exceeds the remaining depth.
//   - three two-phase axes: the same solver runs on the cube as given (UD
//     axis) and on the cube relabelled by a whole-cube rotation (FB axis:
//     front on top; RL axis: right on top). The axes' solution pools differ
//     — on the practice set FB wins one cube by a move and RL wins another
//     by three, while UD wins three outright — so each cube is searched on
//     the axis its depth-12 result favours (depth-12 trees complete, so the
//     depth-12 result ranks the axes better than the depth-11 result does;
//     the first-solution length was measured to pick the wrong axis) and
//     only that axis gets the depth-13 pass — and so does every axis
//     tied with it at depth 12, because a tie means the axis choice is a
//     guess: on the practice set the tied axes' depth-13 runs win two moves
//     on one cube. The two extra depth-12 runs cost ~15M nodes a set,
//     funded by the removed depth-14 pass (see above). Solutions map back
//     through the inverse face map and are replayed on the original cube
//     before they are written.
//   - determinism: node-count budgets only, no clock, no randomness, no
//     environment reads beyond the input/output directories the starter uses.
//   - every solution is replayed on its cube before it is written; a cube
//     that yields no solution still gets a (valid-format, empty) answer file,
//     so no instance is ever left unanswered.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ------------------------------------------------------------------ cube data
// Faces U R F D L B. Corners URF UFL ULB UBR DFR DLF DBL DRB (0..7); edges
// UR UF UL UB DR DF DL DB FR FL BL BR (0..11). The six face turns as cubie
// permutations and orientation deltas of one clockwise quarter turn: the new
// cubie at position i comes from old position MCP[f][i], with orientation
// change MCO[f][i] (corners, mod 3) / MEO[f][i] (edges, mod 2). These are the
// cube's move definitions; any correct implementation holds them in some form.
const MCP = [
  3, 0, 1, 2, 4, 5, 6, 7, // U
  4, 1, 2, 0, 7, 5, 6, 3, // R
  1, 5, 2, 3, 0, 4, 6, 7, // F
  0, 1, 2, 3, 5, 6, 7, 4, // D
  0, 2, 6, 3, 4, 1, 5, 7, // L
  0, 1, 3, 7, 4, 5, 2, 6, // B
];
const MCO = [
  0, 0, 0, 0, 0, 0, 0, 0, // U
  2, 0, 0, 1, 1, 0, 0, 2, // R
  1, 2, 0, 0, 2, 1, 0, 0, // F
  0, 0, 0, 0, 0, 0, 0, 0, // D
  0, 1, 2, 0, 0, 2, 1, 0, // L
  0, 0, 1, 2, 0, 0, 2, 1, // B
];
const MEP = [
  3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, // U
  8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0, // R
  0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11, // F
  0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11, // D
  0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11, // L
  0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7, // B
];
const MEO = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // U
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // R
  0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, // F
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // D
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // L
  0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, // B
];

// The facelet string (Kociemba order, faces U R F D L B, nine facelets each):
// facelet index = 9 * face + position - 1. Corner and edge facelet triples.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const FACES = 'URFDLB';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ------------------------------------------------------------------ combinatorics
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800];
function Cnk(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

// ------------------------------------------------------------------ cubie model
function freshCube() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

// Applies one clockwise quarter turn of face f (0..5) to cube c, using t as scratch.
function applyFace(c, f, t) {
  const o = f * 8;
  for (let i = 0; i < 8; i++) {
    t.cp[i] = c.cp[MCP[o + i]];
    t.co[i] = (c.co[MCP[o + i]] + MCO[o + i]) % 3;
  }
  const q = f * 12;
  for (let i = 0; i < 12; i++) {
    t.ep[i] = c.ep[MEP[q + i]];
    t.eo[i] = (c.eo[MEP[q + i]] + MEO[q + i]) % 2;
  }
  for (let i = 0; i < 8; i++) { c.cp[i] = t.cp[i]; c.co[i] = t.co[i]; }
  for (let i = 0; i < 12; i++) { c.ep[i] = t.ep[i]; c.eo[i] = t.eo[i]; }
}

// Applies move number m (face * 3 + power: 0 quarter, 1 half, 2 counter-quarter).
function applyMove(c, m, t) {
  const f = (m / 3) | 0;
  const n = (m % 3) + 1;
  for (let i = 0; i < n; i++) applyFace(c, f, t);
}

function isSolvedCube(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

// Parses a 54-letter facelet string into cubies, or null when it names no cube.
function parseCube(s) {
  if (typeof s !== 'string' || s.length !== 54) return null;
  for (let i = 0; i < 54; i++) if (FACES.indexOf(s[i]) < 0) return null;
  for (let f = 0; f < 6; f++) if (s[9 * f + 4] !== FACES[f]) return null;
  const c = freshCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELET[i];
    let ori = 0;
    while (ori < 3 && s[fl[ori]] !== 'U' && s[fl[ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c0 = s[fl[ori]];
    const c1 = s[fl[(ori + 1) % 3]];
    const c2 = s[fl[(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLOR[k];
      if (cc[0] === c0 && cc[1] === c1 && cc[2] === c2) { j = k; break; }
    }
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELET[i];
    const a = s[fl[0]];
    const b = s[fl[1]];
    let j = -1;
    let o = 0;
    for (let k = 0; k < 12; k++) {
      const ec = EDGE_COLOR[k];
      if (ec[0] === a && ec[1] === b) { j = k; o = 0; break; }
      if (ec[0] === b && ec[1] === a) { j = k; o = 1; break; }
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ------------------------------------------------------------------ coordinates
// A permutation coordinate for the values lo..hi (m of them) among n positions:
// value = A * m! + B, where A is the combination index of the positions that
// hold those values (combinadic: A = sum of C(pos_i, i+1) over the positions
// in ascending order) and B is the Lehmer code of the values in position order.
function permGet(perm, lo, hi, n) {
  const m = hi - lo + 1;
  let A = 0;
  let B = 0;
  let x = 0;
  const vals = [];
  for (let j = 0; j < n; j++) {
    const v = perm[j];
    if (v >= lo && v <= hi) {
      A += Cnk(j, x + 1);
      vals.push(v - lo);
      x++;
    }
  }
  for (let i = 0; i < m; i++) {
    let smaller = 0;
    for (let j = i + 1; j < m; j++) if (vals[j] < vals[i]) smaller++;
    B += smaller * FACT[m - 1 - i];
  }
  return A * FACT[m] + B;
}

function permSet(perm, lo, hi, n, value) {
  const m = hi - lo + 1;
  const B = value % FACT[m];
  const A = (value / FACT[m]) | 0;
  const vals = decodePerm(B, m);
  const pos = decodeComb(A, m, n);
  const placed = new Array(n).fill(-1);
  for (let i = 0; i < m; i++) placed[pos[i]] = vals[i] + lo;
  let r = 0;
  for (let j = 0; j < n; j++) {
    if (placed[j] === -1) {
      while (r >= lo && r <= hi) r++;
      placed[j] = r;
      r++;
    }
  }
  for (let j = 0; j < n; j++) perm[j] = placed[j];
}

// Decodes a combination index A (m positions among n) into ascending positions.
function decodeComb(A, m, n) {
  const pos = new Array(m);
  for (let i = m - 1; i >= 0; i--) {
    let best = i;
    for (let q = i; q < n; q++) {
      if (Cnk(q, i + 1) <= A) best = q;
      else break;
    }
    pos[i] = best;
    A -= Cnk(best, i + 1);
  }
  return pos;
}

// Decodes a Lehmer code B into a permutation of 0..m-1.
function decodePerm(B, m) {
  const avail = [];
  for (let i = 0; i < m; i++) avail.push(i);
  const vals = [];
  let b = B;
  for (let i = 0; i < m; i++) {
    const f = FACT[m - 1 - i];
    const idx = (b / f) | 0;
    b -= idx * f;
    vals.push(avail.splice(idx, 1)[0]);
  }
  return vals;
}

// Merges the UR..UL and UB..DF edge coordinates (each 1320) into the UR..DF
// coordinate (20160). Only valid once the six edges sit inside the eight UD
// positions, which is exactly the situation at a phase-1 leaf: the slice
// edges are in the slice, so the other eight positions hold edges 0..7.
const mergeEp = new Array(12);
function mergeEdges(urtoul, ubtodf) {
  const p1 = decodeComb((urtoul / 6) | 0, 3, 12);
  const v1 = decodePerm(urtoul % 6, 3);
  const p2 = decodeComb((ubtodf / 6) | 0, 3, 12);
  const v2 = decodePerm(ubtodf % 6, 3);
  for (let j = 0; j < 12; j++) mergeEp[j] = -1;
  for (let i = 0; i < 3; i++) mergeEp[p1[i]] = v1[i];
  for (let i = 0; i < 3; i++) mergeEp[p2[i]] = v2[i] + 3;
  let r = 6;
  for (let j = 0; j < 12; j++) if (mergeEp[j] === -1) mergeEp[j] = r++;
  return permGet(mergeEp, 0, 5, 12);
}

// Corner twist: base-3 number over co[0..6] (co[7] follows from the twist sum).
function twistGet(c) {
  let v = 0;
  for (let i = 0; i <= 6; i++) v = 3 * v + c.co[i];
  return v;
}
function twistSet(c, v) {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const o = v % 3;
    v = (v / 3) | 0;
    c.co[i] = o;
    parity += o;
  }
  c.co[7] = (3 - (parity % 3)) % 3;
  for (let i = 0; i < 8; i++) c.cp[i] = i;
}

// Edge flip: base-2 number over eo[0..10] (eo[11] follows from the flip sum).
function flipGet(c) {
  let v = 0;
  for (let i = 0; i <= 10; i++) v = 2 * v + c.eo[i];
  return v;
}
function flipSet(c, v) {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const o = v % 2;
    v = (v / 2) | 0;
    c.eo[i] = o;
    parity += o;
  }
  c.eo[11] = (2 - (parity % 2)) % 2;
  for (let i = 0; i < 12; i++) c.ep[i] = i;
}

// UD-slice combination: which 4 of the 12 edge positions hold the slice edges
// (FR FL BL BR). Solved = 494 (positions 8,9,10,11).
const SLICE_SOLVED = 494;
function sliceGet(c) {
  return (permGet(c.ep, 8, 11, 12) / 24) | 0;
}
function sliceSet(c, v) {
  permSet(c.ep, 8, 11, 12, v * 24);
  for (let i = 0; i < 12; i++) c.eo[i] = 0;
}
function slicePermGet(c) {
  return permGet(c.ep, 8, 11, 12) % 24;
}
function slicePermSet(c, v) {
  permSet(c.ep, 8, 11, 12, SLICE_SOLVED * 24 + v);
  for (let i = 0; i < 12; i++) c.eo[i] = 0;
}

// ------------------------------------------------------------------ move tables
// All 18 moves (face * 3 + power) and phase 2's 10 moves (U U2 U' D D2 D'
// R2 F2 L2 B2), as move numbers.
const MOVES18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
// Whether move number m is a phase-2 move, and whether it flips corner parity
// (a quarter turn does; a half turn does not).
// Face and corner-parity flip of each move number, precomputed so the
// search loop never divides.
const FACE18 = MOVES18.map((m) => (m / 3) | 0);
const PARFLIP18 = MOVES18.map((m) => ((m % 3) === 1 ? 0 : 1));
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const FLIP_PARITY2 = MOVES2.map((m) => ((m % 3) === 1 ? 0 : 1));

// Move restriction: no face twice running; opposite faces only in the order
// U then D, R then L, F then B (the other order reaches the same states, so
// one order is enough). ALLOWED1/ALLOWED2 list, per last face (6 = none), the
// move numbers / indices into MOVES2 allowed next.
const OPP = [3, 4, 5, 0, 1, 2];
function allowedFor(moveList, lastFace) {
  const out = [];
  for (let i = 0; i < moveList.length; i++) {
    const f = (moveList[i] / 3) | 0;
    if (lastFace === 6) { out.push(i); continue; }
    if (f === lastFace) continue;
    if (OPP[lastFace] === f && lastFace > f) continue;
    out.push(i);
  }
  return out;
}
const ALLOWED1 = [];
const ALLOWED2 = [];
for (let lf = 0; lf <= 6; lf++) {
  ALLOWED1.push(allowedFor(MOVES18, lf));
  ALLOWED2.push(allowedFor(MOVES2, lf));
}

// Builds a move table: table[i * moveList.length + k] is the coordinate after
// applying moveList[k] to coordinate value i. Applies the three powers of one
// face in a row to avoid re-setting the cube for each power.
function buildMoveTable(size, setFn, getFn, moveList) {
  const nm = moveList.length;
  const table = new Int32Array(size * nm);
  const idx = new Map();
  moveList.forEach((m, k) => idx.set(m, k));
  const c = freshCube();
  const t = freshCube();
  for (let i = 0; i < size; i++) {
    for (let f = 0; f < 6; f++) {
      setFn(c, i);
      for (let p = 0; p < 3; p++) {
        applyFace(c, f, t);
        const k = idx.get(f * 3 + p);
        if (k !== undefined) table[i * nm + k] = getFn(c);
      }
    }
  }
  return table;
}

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_URF = 20160;
const N_EP = 20160;
const N_URTOUL = 1320;
const N_UBTODF = 1320;
const N_FRTOBR = 11880;
const N_SPERM = 24;

let twistM;
let flipM;
let sliceM;
let urfM; // URF..DLF corner permutation, all 18 moves (tracked through phase 1)
let epM; // UR..DF edge permutation: only valid inside the UD positions, so
// used by phase 2 and its pruning tables, never tracked through phase 1.
let urtoUlM; // UR..UL edge coordinate (1320), tracked through phase 1
let ubtoDfM; // UB..DF edge coordinate (1320), tracked through phase 1
let frtoBrM; // slice-edge positions + permutation (11880), all 18 moves.
// The slice-edge permutation alone is not a complete coordinate: its move
// depends on the slice combination too, so through phase 1 the full FRtoBR
// coordinate is tracked and only its remainder mod 24 (the permutation) is
// handed to phase 2. Inside phase 2 the slice never moves, so the
// permutation's own table (phase-2 moves only) is well defined there.
let spermM; // slice-edge permutation, phase-2 moves only

// ------------------------------------------------------------------ pruning tables
// Pattern databases: BFS distances in a coordinate quotient space, which lower
// bound the true distance. Phase 1: (slice, twist) and (slice, flip).
// Phase 2: (URF..DLF perm, slice perm, parity) and (UR..DF perm, slice perm,
// parity). The BFS ignores the move restriction, which keeps the distances
// admissible for the restricted search.
let sliceTwistP;
let sliceFlipP;
let twistFlipP; // (corner twist, edge flip) distances: the joint orientation
// table. It costs ~1.6 s to build but cuts the phase-1 trees ~3x, because
// fixing twist and flip together often takes more moves than either alone.
let cpSliceP;
let epSliceP;

function bfsPrune1(size, root, nextFn) {
  const tab = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  tab[root] = 0;
  queue[0] = root;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = tab[i];
    for (let m = 0; m < 18; m++) {
      const j = nextFn(i, m);
      if (tab[j] < 0) {
        tab[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  return tab;
}

function bfsPrune2(size, root, nextFn) {
  const tab = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  tab[root] = 0;
  queue[0] = root;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = tab[i];
    for (let k = 0; k < 10; k++) {
      const j = nextFn(i, k);
      if (tab[j] < 0) {
        tab[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  return tab;
}

function buildTables() {
  twistM = buildMoveTable(N_TWIST, twistSet, twistGet, MOVES18);
  flipM = buildMoveTable(N_FLIP, flipSet, flipGet, MOVES18);
  sliceM = buildMoveTable(N_SLICE, sliceSet, sliceGet, MOVES18);
  urfM = buildMoveTable(N_URF, (c, v) => permSet(c.cp, 0, 5, 8, v), (c) => permGet(c.cp, 0, 5, 8), MOVES18);
  epM = buildMoveTable(N_EP, (c, v) => permSet(c.ep, 0, 5, 12, v), (c) => permGet(c.ep, 0, 5, 12), MOVES18);
  urtoUlM = buildMoveTable(N_URTOUL, (c, v) => permSet(c.ep, 0, 2, 12, v), (c) => permGet(c.ep, 0, 2, 12), MOVES18);
  ubtoDfM = buildMoveTable(N_UBTODF, (c, v) => permSet(c.ep, 3, 5, 12, v), (c) => permGet(c.ep, 3, 5, 12), MOVES18);
  frtoBrM = buildMoveTable(N_FRTOBR, (c, v) => permSet(c.ep, 8, 11, 12, v), (c) => permGet(c.ep, 8, 11, 12), MOVES18);
  spermM = buildMoveTable(N_SPERM, slicePermSet, slicePermGet, MOVES2);

  sliceTwistP = bfsPrune1(N_SLICE * N_TWIST, SLICE_SOLVED * N_TWIST, (i, m) => {
    const slice = (i / N_TWIST) | 0;
    const twist = i - slice * N_TWIST;
    return sliceM[slice * 18 + m] * N_TWIST + twistM[twist * 18 + m];
  });
  twistFlipP = bfsPrune1(N_TWIST * N_FLIP, 0, (i, m) => {
    const twist = (i / N_FLIP) | 0;
    const flip = i - twist * N_FLIP;
    return twistM[twist * 18 + m] * N_FLIP + flipM[flip * 18 + m];
  });
  sliceFlipP = bfsPrune1(N_SLICE * N_FLIP, SLICE_SOLVED * N_FLIP, (i, m) => {
    const slice = (i / N_FLIP) | 0;
    const flip = i - slice * N_FLIP;
    return sliceM[slice * 18 + m] * N_FLIP + flipM[flip * 18 + m];
  });
  // Index (coord * 24 + sperm) * 2 + parity.
  cpSliceP = bfsPrune2(N_URF * N_SPERM * 2, 0, (i, k) => {
    const m = MOVES2[k];
    const half = i >> 1;
    const parity = i & 1;
    const sperm = half % N_SPERM;
    const coord = (half / N_SPERM) | 0;
    return (urfM[coord * 18 + m] * N_SPERM + spermM[sperm * 10 + k]) * 2 + (parity ^ FLIP_PARITY2[k]);
  });
  epSliceP = bfsPrune2(N_EP * N_SPERM * 2, 0, (i, k) => {
    const m = MOVES2[k];
    const half = i >> 1;
    const parity = i & 1;
    const sperm = half % N_SPERM;
    const coord = (half / N_SPERM) | 0;
    return (epM[coord * 18 + m] * N_SPERM + spermM[sperm * 10 + k]) * 2 + (parity ^ FLIP_PARITY2[k]);
  });
}

function heur1(flip, twist, slice) {
  const a = sliceTwistP[slice * N_TWIST + twist];
  const b = sliceFlipP[slice * N_FLIP + flip];
  const c = twistFlipP[twist * N_FLIP + flip];
  let m = a > b ? a : b;
  return c > m ? c : m;
}
function heur2(urf, ep, sperm, parity) {
  const a = cpSliceP[(urf * N_SPERM + sperm) * 2 + parity];
  const b = epSliceP[(ep * N_SPERM + sperm) * 2 + parity];
  return a > b ? a : b;
}

// ------------------------------------------------------------------ whole-cube rotations (other two-phase axes)
// A facelet's 3D position and normal, from its face and position-in-face
// (row 0 is the face's top edge as viewed from outside, col 0 its left edge):
// U: row 0 toward B; D: row 0 toward F; side faces: row 0 toward U.
// Rotation A turns the cube so the front face is on top (F -> U); rotation B
// turns it so the right face is on top (R -> U). A rotated cube must also
// have its sticker letters renamed (the face now on top is called U, so its
// stickers are called U): REN[old face] = new face. A solution found on a
// rotated cube maps back through the inverse face map BWD[new face] = old
// face; a quarter turn stays a quarter turn (the axis direction is preserved).
function faceletGeom(f, p) {
  const r = (p / 3) | 0;
  const c = p % 3;
  if (f === 0) return [c - 1, 1, r - 1, 0, 1, 0]; // U
  if (f === 1) return [1, 1 - r, 1 - c, 1, 0, 0]; // R
  if (f === 2) return [c - 1, 1 - r, 1, 0, 0, 1]; // F
  if (f === 3) return [c - 1, -1, 1 - r, 0, -1, 0]; // D
  if (f === 4) return [-1, 1 - r, c - 1, -1, 0, 0]; // L
  return [1 - c, 1 - r, -1, 0, 0, -1]; // B
}
function rotVec(kind, v) {
  if (kind === 'A') return [v[0], v[2], -v[1]]; // (x,y,z) -> (x,z,-y)
  return [-v[1], v[0], v[2]]; // (x,y,z) -> (-y,x,z)
}
function buildRot(kind) {
  const slots = new Map();
  for (let f = 0; f < 6; f++) {
    for (let p = 0; p < 9; p++) {
      const g = faceletGeom(f, p);
      slots.set(g[0] + ',' + g[1] + ',' + g[2] + '|' + g[3] + ',' + g[4] + ',' + g[5], 9 * f + p);
    }
  }
  const ROT = new Array(54);
  for (let f = 0; f < 6; f++) {
    for (let p = 0; p < 9; p++) {
      const g = faceletGeom(f, p);
      const rp = rotVec(kind, [g[0], g[1], g[2]]);
      const rn = rotVec(kind, [g[3], g[4], g[5]]);
      ROT[slots.get(rp[0] + ',' + rp[1] + ',' + rp[2] + '|' + rn[0] + ',' + rn[1] + ',' + rn[2])] = 9 * f + p;
    }
  }
  return ROT;
}
const REN_A = [5, 1, 0, 2, 4, 3]; // U->B, F->U, D->F, B->D
const REN_B = [4, 0, 2, 1, 3, 5]; // U->L, R->U, D->R, L->D
const MAP_BWD_A = [2, 1, 3, 5, 4, 0]; // new U->old F, F->D, D->B, B->U
const MAP_BWD_B = [1, 3, 2, 4, 0, 5]; // new U->old R, R->D, D->L, L->U
const ROT_A = buildRot('A');
const ROT_B = buildRot('B');
function rotateFacelets(s, ROT, REN) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = FACES[REN[FACES.indexOf(s[ROT[i]])]];
  return out.join('');
}

// The search's starting coordinates of a cube (parity included).
function startOf(cube) {
  let parity = 0;
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (cube.cp[i] > cube.cp[j]) parity ^= 1;
  return {
    flip: flipGet(cube),
    twist: twistGet(cube),
    slice: sliceGet(cube),
    urf: permGet(cube.cp, 0, 5, 8),
    urtoul: permGet(cube.ep, 0, 2, 12),
    ubtodf: permGet(cube.ep, 3, 5, 12),
    frtobr: permGet(cube.ep, 8, 11, 12),
    parity,
  };
}

// ------------------------------------------------------------------ search
// Budgets are node counts only, so two runs write identical bytes.
const FIRST_NODES = 1500000; // first-solution pass, per cube
const IMPROVE_A_NODES = 2000000; // depth-11 improving tree, per cube
const IMPROVE_B_NODES = 3000000; // depth-12 improving tree, per cube
const IMPROVE_C_NODES = 3000000; // depth-13 improving tree, per cube (capped partial exploration; the two depth-13 improvements on the practice set sit at 0.48M and 2.97M nodes, so 3M keeps both and funds the three-axis depth-12 probe)
const LAST_NODES = 3000000; // last-resort pass, per cube
// Safety valve for the 60-second wall: the whole run's node budget. The
// practice set uses ~125M nodes; the cap only binds on a much harder set, and
// when it does the later cubes still keep their first-pass answers instead
// of the run timing out and scoring nothing.
const GLOBAL_NODE_BUDGET = 75000000;
let globalSpent = 0;

const path = new Int8Array(48); // move numbers of the solution being built
// Per-depth candidate scratch (depth <= 13, at most 18 moves each). Each
// recursion level uses only its own row, so a deeper call never clobbers the
// row its parent is iterating over.
const candM = Array.from({ length: 16 }, () => new Int8Array(18));
const candH = Array.from({ length: 16 }, () => new Int8Array(18));
const candF = Array.from({ length: 16 }, () => new Int16Array(18));
const candT = Array.from({ length: 16 }, () => new Int16Array(18));
const candS = Array.from({ length: 16 }, () => new Int16Array(18));
let nodes = 0;
let nodeLimit = 0;
let stopFlag = false;
let best = null; // move-number array of the best solution found, or null
let bestLen = 0;
let maxTotal = 22; // total-length cap for the pass currently running

// The phase-2 coordinates are tracked through phase 1 (they describe the
// scrambled cube times the phase-1 path, not the path alone), so a phase-1
// leaf hands them straight to phase 2 with no replay.

// Phase-2 IDA*: returns the depth at which the cube is solved (<= depth + togo),
// or -1 when no solution fits in togo moves.
function dfs2(depth, togo, urf, ep, sperm, parity, lastFace) {
  if (++nodes > nodeLimit) { stopFlag = true; return -1; }
  if (urf === 0 && ep === 0 && sperm === 0) return depth;
  if (togo === 0) return -1;
  if (heur2(urf, ep, sperm, parity) > togo) return -1;
  const list = ALLOWED2[lastFace];
  for (let i = 0; i < list.length; i++) {
    const k = list[i];
    const m = MOVES2[k];
    path[depth] = m;
    const r = dfs2(depth + 1, togo - 1, urfM[urf * 18 + m], epM[ep * 18 + m], spermM[sperm * 10 + k], parity ^ FLIP_PARITY2[k], (m / 3) | 0);
    if (r >= 0) return r;
    if (stopFlag) return -1;
  }
  return -1;
}

// Called at a phase-1 leaf (depth d1, already in the subgroup): tries phase-2
// lengths from their lower bound up to the total cap. Returns the total
// length of the solution found (recording it when it beats the best so far),
// or -1. Never stops the search itself; the caller decides.
function tryPhase2(d1, urf, ep, sperm, parity, cap) {
  const h2min = heur2(urf, ep, sperm, parity);
  for (let d2 = h2min; d1 + d2 <= cap; d2++) {
    const r = dfs2(d1, d2, urf, ep, sperm, parity, d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0);
    if (r >= 0) {
      if (!best || r < bestLen) {
        best = Array.from(path.subarray(0, r));
        bestLen = r;
      }
      return r;
    }
    if (stopFlag) return -1;
  }
  return -1;
}

// Phase-1 IDA* to exactly `togo` moves: at a leaf inside the subgroup, tries
// phase 2. A leaf whose last move is itself a phase-2 move is skipped: that
// move belongs in phase 2 instead, so the same solution turns up with a
// shorter phase 1.
function dfs1(depth, togo, flip, twist, slice, urf, urtoul, ubtodf, frtobr, parity, lastFace, h1) {
  if (++nodes > nodeLimit) { stopFlag = true; return; }
  if (togo === 0) {
    if (h1 === 0) {
      if (depth === 0 || !IN_MOVES2[path[depth - 1]]) {
        if (tryPhase2(depth, urf, mergeEdges(urtoul, ubtodf), frtobr % N_SPERM, parity, maxTotal) >= 0) stopFlag = true;
      }
    }
    return;
  }
  if (h1 > togo) return;
  const list = ALLOWED1[lastFace];
  const fB = flip * 18;
  const tB = twist * 18;
  const sB = slice * 18;
  const uB = urf * 18;
  const aB = urtoul * 18;
  const bB = ubtodf * 18;
  const cB = frtobr * 18;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const nf = flipM[fB + m];
    const nt = twistM[tB + m];
    const ns = sliceM[sB + m];
    const h1c = heur1(nf, nt, ns);
    if (h1c > togo - 1) continue;
    path[depth] = m;
    dfs1(depth + 1, togo - 1, nf, nt, ns,
      urfM[uB + m], urtoUlM[aB + m], ubtoDfM[bB + m], frtoBrM[cB + m], parity ^ PARFLIP18[m], FACE18[m], h1c);
    if (stopFlag) return;
  }
}

// First-solution pass: phase-1 depths ascending, first complete solution wins.
function runFirstSearch(start, cap) {
  maxTotal = cap;
  const h1 = heur1(start.flip, start.twist, start.slice);
  for (let d1 = 0; d1 <= 12 && !stopFlag; d1++) {
    dfs1(0, d1, start.flip, start.twist, start.slice, start.urf, start.urtoul, start.ubtodf, start.frtobr, start.parity, 6, h1);
  }
}

// Improving pass: ONE phase-1 depth-first search to a given max depth, trying
// phase 2 at every subgroup node it meets, with the total cap tightening as
// better solutions are found. Exploring the phase-1 tree once (instead of
// once per total length) is what makes shortening affordable. Depth 11 (~2M
// nodes) completes reliably; depth 12 (~25M) does not, so it only ever runs
// after depth 11 and only keeps improvements on it.
function dfs1Improve(depth, flip, twist, slice, urf, urtoul, ubtodf, frtobr, parity, lastFace, maxDepth, h1) {
  if (++nodes > nodeLimit) { stopFlag = true; return; }
  if (h1 === 0) {
    if (depth === 0 || !IN_MOVES2[path[depth - 1]]) {
      tryPhase2(depth, urf, mergeEdges(urtoul, ubtodf), frtobr % N_SPERM, parity, bestLen - 1);
    }
    if (stopFlag) return;
  }
  if (depth >= maxDepth) return;
  // No point descending when even a zero-length phase 2 could not improve.
  if (depth + 1 >= bestLen) return;
  if (h1 > maxDepth - depth) return;
  const rem = maxDepth - depth;
  const list = ALLOWED1[lastFace];
  const fB = flip * 18;
  const tB = twist * 18;
  const sB = slice * 18;
  const uB = urf * 18;
  const aB = urtoul * 18;
  const bB = ubtodf * 18;
  const cB = frtobr * 18;
  // Score every allowed child by its phase-1 heuristic (short-circuit: a
  // single table already over the limit prunes the child), keep the survivors,
  // and visit them closest-to-subgroup first. Visiting promising children
  // first finds improvements earlier, which tightens the total cap sooner.
  // The order is a fixed function of the state, so outputs stay deterministic.
  const cM = candM[depth];
  const cH = candH[depth];
  const cF = candF[depth];
  const cT = candT[depth];
  const cS = candS[depth];
  let nCand = 0;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const nf = flipM[fB + m];
    const nt = twistM[tB + m];
    const ns = sliceM[sB + m];
    const a = sliceTwistP[ns * N_TWIST + nt];
    if (a > rem - 1) continue;
    const b = sliceFlipP[ns * N_FLIP + nf];
    if (b > rem - 1) continue;
    const c = twistFlipP[nt * N_FLIP + nf];
    if (c > rem - 1) continue;
    const h1c = a > b ? (a > c ? a : c) : (b > c ? b : c);
    cM[nCand] = m;
    cH[nCand] = h1c;
    cF[nCand] = nf;
    cT[nCand] = nt;
    cS[nCand] = ns;
    nCand++;
  }
  // Insertion sort by h1c (stable: ties keep move order).
  for (let i = 1; i < nCand; i++) {
    const m = cM[i];
    const h = cH[i];
    const f = cF[i];
    const t = cT[i];
    const s = cS[i];
    let j = i - 1;
    while (j >= 0 && cH[j] > h) {
      cM[j + 1] = cM[j];
      cH[j + 1] = cH[j];
      cF[j + 1] = cF[j];
      cT[j + 1] = cT[j];
      cS[j + 1] = cS[j];
      j--;
    }
    cM[j + 1] = m;
    cH[j + 1] = h;
    cF[j + 1] = f;
    cT[j + 1] = t;
    cS[j + 1] = s;
  }
  for (let i = 0; i < nCand; i++) {
    const m = cM[i];
    path[depth] = m;
    dfs1Improve(depth + 1, cF[i], cT[i], cS[i],
      urfM[uB + m], urtoUlM[aB + m], ubtoDfM[bB + m], frtoBrM[cB + m], parity ^ PARFLIP18[m], FACE18[m], maxDepth, cH[i]);
    if (stopFlag) return;
  }
}

function runImproveSearch(start, maxDepth) {
  dfs1Improve(0, start.flip, start.twist, start.slice, start.urf, start.urtoul, start.ubtodf, start.frtobr, start.parity, 6, maxDepth, heur1(start.flip, start.twist, start.slice));
}

// One improving stage with its own node budget. With no incumbent yet, the
// cap is 22 (any solution up to the first pass's length counts). The stage
// budget is also capped by what the run's global budget still allows.
function improveStage(start, maxDepth, budget) {
  const left = GLOBAL_NODE_BUDGET - globalSpent;
  if (left <= 0) return;
  if (!best) bestLen = 23;
  nodes = 0;
  nodeLimit = budget < left ? budget : left;
  stopFlag = false;
  runImproveSearch(start, maxDepth);
  globalSpent += nodes;
  if (!best) bestLen = 0;
}

// Pass 1: bank a good answer fast (minimal phase-1 depth, at most 22 moves).
function firstPass(start) {
  best = null;
  bestLen = 0;
  nodes = 0;
  nodeLimit = FIRST_NODES;
  stopFlag = false;
  runFirstSearch(start, 22);
  globalSpent += nodes;
  return best ? bestLen : 0;
}

// Solves one cube on the best of the three two-phase axes. Every axis gets
// its first pass, its depth-11 improving tree and its depth-12 improving
// tree; the axis is chosen by the depth-12 result (ties toward UD, then FB,
// then RL), and only it gets the depth-13/14 passes. The first-solution length is NOT the chooser: it
// was measured to pick the wrong axis (on the practice set it sends i001 to
// FB, which improves to 18, instead of UD, which improves to 16). The
// returned moves are in the original cube's frame.
function solveCubeMultiAxis(cube, facelets) {
  const axes = [
    { order: 0, start: startOf(cube), bwd: null },
    { order: 1, start: startOf(parseCube(rotateFacelets(facelets, ROT_A, REN_A))), bwd: MAP_BWD_A },
    { order: 2, start: startOf(parseCube(rotateFacelets(facelets, ROT_B, REN_B))), bwd: MAP_BWD_B },
  ];
  const cands = [];
  for (const ax of axes) {
    firstPass(ax.start);
    improveStage(ax.start, 11, IMPROVE_A_NODES);
    cands.push({ ax, d11: best ? bestLen : 99, sol: best ? best.slice() : null });
  }
  // Depth-12 probe on every axis: depth-12 trees complete (~0.5-1.3M nodes),
  // so the depth-12 result ranks the axes better than the depth-11 result
  // does — on the practice set it changes the pick on three cubes and wins
  // one move on i010 (its depth-12 best is 19 on RL, 20 on UD/FB). The two
  // extra depth-12 runs cost ~15M nodes a set, funded by the tighter
  // depth-13 (3M) and depth-14 (2.5M) caps above, which keep every measured
  // improvement on the practice set.
  for (const c of cands) {
    best = c.sol ? c.sol.slice() : null;
    bestLen = c.sol ? c.d11 : 0;
    improveStage(c.ax.start, 12, IMPROVE_B_NODES);
    c.d12 = best ? bestLen : 99;
    c.sol = best ? best.slice() : null;
  }
  cands.sort((x, y) => (x.d12 - y.d12) || (x.ax.order - y.ax.order));
  const chosen = cands[0];
  // R6 V5: run depth-13 on the chosen axis AND on every axis tied with it
  // at d12 (a tie means the axis choice is a guess — on the practice set
  // i002 ties on all three axes at 20 and i005 ties on two at 19). Keep the
  // best result and the axis it came from, so the solution maps back right.
  let bestAx = chosen.ax;
  let bestOverallLen = chosen.sol ? chosen.d12 : 99;
  let bestOverallSol = chosen.sol ? chosen.sol.slice() : null;
  const d13axes = [chosen, ...cands.filter((c) => c !== chosen && c.d12 === chosen.d12)];
  for (const c of d13axes) {
    best = c.sol ? c.sol.slice() : null;
    bestLen = c.sol ? c.d12 : 0;
    if (!best || bestLen >= 16) improveStage(c.ax.start, 13, IMPROVE_C_NODES);
    if (best && bestLen < bestOverallLen) {
      bestOverallLen = bestLen;
      bestOverallSol = best.slice();
      bestAx = c.ax;
    }
  }
  best = bestOverallSol;
  bestLen = bestOverallLen;
  if (!best) {
    nodes = 0;
    nodeLimit = LAST_NODES;
    stopFlag = false;
    runFirstSearch(chosen.ax.start, 30);
    if (best) bestAx = chosen.ax;
  }
  if (!best) return null;
  if (!bestAx.bwd) return best;
  return best.map((m) => bestAx.bwd[(m / 3) | 0] * 3 + (m % 3));
}

// ------------------------------------------------------------------ entry point
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

buildTables();
for (const id of readdirSync(I).sort()) {
  let moves = null;
  let cube = null;
  let facelets = '';
  try {
    facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    cube = parseCube(facelets);
  } catch {
    cube = null;
  }
  if (cube) {
    try {
      moves = solveCubeMultiAxis(cube, facelets);
    } catch {
      moves = null;
    }
    // Verify by replaying the moves on the cube before writing anything.
    if (moves) {
      const check = freshCube();
      const tmp = freshCube();
      check.cp = cube.cp.slice();
      check.co = cube.co.slice();
      check.ep = cube.ep.slice();
      check.eo = cube.eo.slice();
      for (const m of moves) applyMove(check, m, tmp);
      if (!isSolvedCube(check)) moves = null;
    }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves ? moves.map(moveName).join(' ') + '\n' : '\n');
}
