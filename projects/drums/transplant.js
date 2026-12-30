// Transplantation (no DOM; loaded after drum-core.js by the page and by tools/drums-test.js).
// Why the GWW drums sound the same: any vibration of drum A can be cut into its 7 triangles, and B's tile y
// gets a signed sum of some of A's tiles, overlaid in the same local coordinates. The result is a vibration of B
// with the same frequency. Here the recipe (a 7×7 integer matrix T) is computed, not typed in.
"use strict";

// A gluing as signed permutation matrices, one per edge type. P[x][y] = 1 when tiles x and y are mirror images
// across that edge. When the edge is rim, P[x][x] = rimSign: −1 for a clamped rim (Dirichlet, u = 0, so the
// mirror image of u across the rim is −u) and +1 for a free rim (Neumann, the mirror image is +u). For a mixed rim,
// rimSign is a function (edge type, tile) -> ±1.
function signedPerms(perms, rimSign) {
  const out = {}, sg = typeof rimSign === 'function' ? rimSign : () => rimSign;
  for (const e of 'abc') {
    const p = perms[e], m = p.length;
    out[e] = Array.from({ length: m }, (_, x) => Array.from({ length: m }, (_, y) => (p[x] === y ? (x === y ? sg(e, x) : 1) : 0)));
  }
  return out;
}
// All T with T·PA_e = PB_e·T for every edge type e. Then if u is a mode of A, written tile by tile as a column
// of 7 functions, T·u is smooth across every glued edge of B and obeys B's rim condition, so it is a mode of B.
// Exact integer Gaussian elimination; returns an integer basis of the solution space (each T as rows of ints).
function intertwiners(PA, PB) {
  const m = PA.a.length, nv = m * m, rows = [];
  for (const e of 'abc') for (let x = 0; x < m; x++) for (let z = 0; z < m; z++) {
    const r = new Array(nv).fill(0);   // (T PA)[x][z] − (PB T)[x][z] = 0, unknown T[i][j] at index i*m + j
    for (let y = 0; y < m; y++) { r[x * m + y] += PA[e][y][z]; r[y * m + z] -= PB[e][x][y]; }
    rows.push(r);
  }
  const piv = [];   // reduced row echelon form, fraction-free
  let rank = 0;
  for (let c = 0; c < nv && rank < rows.length; c++) {
    const p = rows.findIndex((r, i) => i >= rank && r[c] !== 0);
    if (p < 0) continue;
    [rows[rank], rows[p]] = [rows[p], rows[rank]];
    for (let i = 0; i < rows.length; i++) {
      if (i === rank || rows[i][c] === 0) continue;
      const f = rows[i][c], g = rows[rank][c];
      for (let k = 0; k < nv; k++) rows[i][k] = rows[i][k] * g - rows[rank][k] * f;
      const d = rows[i].reduce((a, b) => gcd(a, Math.abs(b)), 0) || 1;
      for (let k = 0; k < nv; k++) rows[i][k] /= d;
    }
    piv.push(c); rank++;
  }
  const free = [...Array(nv).keys()].filter(c => !piv.includes(c));
  return free.map(f => {   // one basis vector per free column: set it to L (lcm of pivots), solve the pivots
    const L = piv.reduce((a, c, i) => lcm(a, Math.abs(rows[i][c])), 1), v = new Array(nv).fill(0);
    v[f] = L;
    piv.forEach((c, i) => { v[c] = -rows[i][f] * L / rows[i][c]; });
    const d = v.reduce((a, b) => gcd(a, Math.abs(b)), 0) || 1;
    return Array.from({ length: m }, (_, i) => v.slice(i * m, i * m + m).map(t => t / d));
  });
}
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
function lcm(a, b) { return a / gcd(a, b) * b; }

// For each tile, the global mesh vertex at local grid position (i, j), i + j ≤ n, measured from the right-angle
// corner V0 along V0→V1 (i) and V0→V2 (j). Reflection keeps vertex roles, so (i, j) means the same spot in every tile.
function tileVertices(mesh, tiles) {
  const n = mesh.n, look = new Map();
  mesh.X.forEach((x, v) => look.set(x + ',' + mesh.Y[v], v));
  return tiles.map(([V0, V1, V2]) => {
    const out = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i + j <= n; i++)
      out.push(look.get((n * V0[0] + i * (V1[0] - V0[0]) + j * (V2[0] - V0[0])) + ',' + (n * V0[1] + i * (V1[1] - V0[1]) + j * (V2[1] - V0[1]))));
    return out;
  });
}
// Carry a nodal vector u of drum A (indexed by A's dofs) to drum B through T. A vertex on a glued edge belongs to
// two or more tiles and gets a value from each; `mismatch` is the largest disagreement (0 when T is right).
function transplant(T, meshA, tilesA, meshB, tilesB, u) {
  const va = tileVertices(meshA, tilesA), vb = tileVertices(meshB, tilesB);
  const valA = v => (meshA.dof[v] < 0 ? 0 : u[meshA.dof[v]]);
  const out = new Float64Array(meshB.N), seen = new Uint8Array(meshB.N);
  let mismatch = 0, rimMax = 0;
  for (let y = 0; y < tilesB.length; y++) for (let s = 0; s < vb[y].length; s++) {
    let val = 0;
    for (let x = 0; x < tilesA.length; x++) if (T[y][x]) val += T[y][x] * valA(va[x][s]);
    const d = meshB.dof[vb[y][s]];
    if (d < 0) { rimMax = Math.max(rimMax, Math.abs(val)); continue; }
    if (seen[d]) mismatch = Math.max(mismatch, Math.abs(out[d] - val)); else { out[d] = val; seen[d] = 1; }
  }
  return { u: out, mismatch, rimMax };
}
// The sparsest integer recipe for a pair (for GWW with a clamped rim: three ±1 entries per row).
// For a mixed rim, give each drum its own rule (signA, signB), since the twisted tiles differ (see rimRule).
function recipe(A, B, signA = -1, signB = signA) {
  const basis = intertwiners(signedPerms(A.perms, signA), signedPerms(B.perms, signB));
  let best = null, nz = Infinity;
  // One basis vector alone, or (for a 2-dim space, as here) small integer mixes of the two.
  const combos = basis.map((_, k) => basis.map((_, i) => +(i === k)));
  if (basis.length === 2) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a || b) combos.push([a, b]);
  for (const c of combos) {
    const T = basis[0].map((r, i) => r.map((_, j) => c.reduce((s, w, k) => s + w * basis[k][i][j], 0)));
    const z = T.flat().filter(Boolean).length;
    if (z && z < nz) { nz = z; best = T; }
  }
  return { T: best, dim: basis.length };
}
