// Drums core (no DOM). The page loads it, and tools/drums-test.js loads it in Node.
// A drum is a planar region built from right isosceles triangle "tiles" (legs 1, axis-aligned, integer corners).
// We solve -Δu = λu with u = 0 on the edge (Dirichlet) by linear finite elements on a mesh that splits
// every tile into n² small right isosceles triangles, with a lumped (diagonal) mass matrix.
"use strict";

// ---------- Tiles and gluing ----------
// A tile is [V0, V1, V2] with V0 the right-angle corner. Edge "a" = V0V1, "b" = V0V2, "c" = V1V2 (hypotenuse).
const EDGE = { a: [0, 1], b: [0, 2], c: [1, 2] };
function reflectPoint(P, A, B) {   // mirror P in the line AB (integer in, integer out for our edges)
  const dx = B[0] - A[0], dy = B[1] - A[1], t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / (dx * dx + dy * dy);
  return [Math.round(2 * (A[0] + t * dx) - P[0]), Math.round(2 * (A[1] + t * dy) - P[1])];
}
function reflectTile(T, e) {        // reflect a tile across its edge e, keeping vertex roles
  const [i, j] = EDGE[e], k = 3 - i - j, out = T.slice();
  out[k] = reflectPoint(T[k], T[i], T[j]);
  return out;
}
// Build a drum from a gluing: perms = {a, b, c}, each an involution on tile indices 0..m-1.
// perm[x] = y ≠ x means tiles x and y are mirror images across that edge; perm[x] = x means that edge is drum boundary.
// Returns null if the gluing isn't a tree or the tiles overlap or touch along an edge they aren't glued on.
function buildDrum(perms, start = [[0, 0], [1, 0], [0, 1]]) {
  const m = perms.a.length, tiles = new Array(m).fill(null);
  tiles[0] = start;
  const queue = [0]; let edges = 0;
  for (const e of 'abc') for (let x = 0; x < m; x++) if (perms[e][x] > x) edges++;
  if (edges !== m - 1) return null;
  while (queue.length) {
    const x = queue.shift();
    for (const e of 'abc') {
      const y = perms[e][x];
      if (y !== x && !tiles[y]) { tiles[y] = reflectTile(tiles[x], e); queue.push(y); }
    }
  }
  if (tiles.some(t => !t)) return null;
  // Overlap: tiles live in unit squares; two tiles in one square must be the two halves of it.
  const sq = new Map();
  for (const T of tiles) {
    const xs = T.map(p => p[0]), ys = T.map(p => p[1]), key = Math.min(...xs) + ',' + Math.min(...ys);
    const cen = [(xs[0] + xs[1] + xs[2]) / 3, (ys[0] + ys[1] + ys[2]) / 3];
    if (!sq.has(key)) sq.set(key, []);
    sq.get(key).push(cen);
  }
  for (const list of sq.values()) {
    if (list.length > 2) return null;
    if (list.length === 2) {   // complementary halves have centroids symmetric about the square's centre
      const [p, q] = list, sx = Math.floor(Math.min(p[0], q[0])), sy = Math.floor(Math.min(p[1], q[1]));
      if (Math.abs(p[0] + q[0] - 2 * sx - 1) > 1e-9 || Math.abs(p[1] + q[1] - 2 * sy - 1) > 1e-9) return null;
    }
  }
  // Shared edges must be glued edges.
  const owner = new Map();
  for (let x = 0; x < m; x++) for (const e of 'abc') {
    const [i, j] = EDGE[e], P = tiles[x][i], Q = tiles[x][j];
    const key = P[0] < Q[0] || (P[0] === Q[0] && P[1] < Q[1]) ? `${P}|${Q}` : `${Q}|${P}`;
    if (owner.has(key)) {
      const [y, f] = owner.get(key);
      if (f !== e || perms[e][x] !== y) return null;
    } else owner.set(key, [x, e]);
  }
  return { tiles, perms };
}

// ---------- The Fano plane and isospectral pairs ----------
// Points of PG(2,2) are the nonzero vectors 1..7 of F2^3, lines are nonzero dual vectors; p is on l when p·l = 0.
// An involution M of GL(3,2) permutes points (p -> Mp) and lines (l -> M^-T l). Gluing tiles by the same three
// involutions, once indexed by points and once by lines, gives two drums with the same spectrum (Sunada; Buser,
// Conway, Doyle and Semmler 1994) whenever both gluings can be laid flat without overlap.
const dot = (p, l) => { let v = p & l, c = 0; while (v) { c ^= v & 1; v >>= 1; } return c; };
function matVec(M, v) { let r = 0; for (let i = 0; i < 3; i++) if (dot(M[i], v)) r |= 1 << i; return r; }
function matMul(A, B) {   // rows as bitmasks
  const out = [];
  for (let i = 0; i < 3; i++) { let r = 0; for (let j = 0; j < 3; j++) if (A[i] >> j & 1) r ^= B[j]; out.push(r); }
  return out;
}
const transpose = M => [0, 1, 2].map(j => M.reduce((r, row, i) => r | ((row >> j & 1) << i), 0));
function involutions() {
  const out = [];
  for (let a = 0; a < 512; a++) {
    const M = [a & 7, a >> 3 & 7, a >> 6 & 7], S = matMul(M, M);
    if (S[0] === 1 && S[1] === 2 && S[2] === 4 && !(M[0] === 1 && M[1] === 2 && M[2] === 4)) out.push(M);
  }
  return out;   // 21 of them
}
function actions(M) {   // permutation of points (as 0..6) and of lines (as 0..6). For an involution M^-T = M^T.
  const Mt = transpose(M);
  return { pts: [1, 2, 3, 4, 5, 6, 7].map(p => matVec(M, p) - 1), lines: [1, 2, 3, 4, 5, 6, 7].map(l => matVec(Mt, l) - 1) };
}
// All isospectral pairs from three involutions (each edge type gets one), laid out flat.
function fanoPairs() {
  const inv = involutions().map(actions), found = [], seen = new Set();
  for (let i = 0; i < inv.length; i++) for (let j = 0; j < inv.length; j++) for (let k = 0; k < inv.length; k++) {
    if (i === j || j === k || i === k) continue;
    const A = buildDrum({ a: inv[i].pts, b: inv[j].pts, c: inv[k].pts });
    const B = A && buildDrum({ a: inv[i].lines, b: inv[j].lines, c: inv[k].lines });
    if (!A || !B) continue;
    const sig = shapeKey(A.tiles) + '/' + shapeKey(B.tiles);
    if (seen.has(sig)) continue;
    seen.add(sig); seen.add(shapeKey(B.tiles) + '/' + shapeKey(A.tiles));
    found.push({ A, B, ijk: [i, j, k] });
  }
  return found;
}
// Mixed rims. Each mirror symmetry M of the Fano plane fixes 3 points and 3 lines, and one of each is special: its
// centre, the image of M + I (a point), and the matching line for M^T. Those are the tiles where the "twisted" mixed
// rims flip the condition. centres(pair) gives that tile for each edge type, in drum A (points) and drum B (lines).
function centres(pair) {
  const inv = involutions(), out = { A: {}, B: {} };
  [...'abc'].forEach((e, k) => {
    const M = inv[pair.ijk[k]], Mt = transpose(M);
    for (let v = 1; v < 8; v++) {
      if (matVec(M, v) !== v) out.A[e] = (matVec(M, v) ^ v) - 1;
      if (matVec(Mt, v) !== v) out.B[e] = (matVec(Mt, v) ^ v) - 1;
    }
  });
  return out;
}
// A rim rule for buildMesh: pat = { a, b, c } with 'D' (clamped) or 'N' (free) per edge type; with `twist`
// (one drum's centres, from centres()), the rim edge of each type on its centre tile gets the other condition.
function rimRule(pat, twist = null) {
  return (e, x) => (twist && twist[e] === x ? (pat[e] === 'D' ? 'N' : 'D') : pat[e]);
}
const signOf = rule => (e, x) => (rule(e, x) === 'D' ? -1 : 1);   // the same rule as rim signs, for transplant.js

// Shape up to the 8 symmetries of the square grid and translation.
function shapeKey(tiles) {
  const maps = [([x, y]) => [x, y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x],
    ([x, y]) => [-x, y], ([x, y]) => [y, x], ([x, y]) => [x, -y], ([x, y]) => [-y, -x]];
  let best = null;
  for (const f of maps) {
    const pts = tiles.map(T => T.map(f)), mx = Math.min(...pts.flat().map(p => p[0])), my = Math.min(...pts.flat().map(p => p[1]));
    const s = pts.map(T => T.map(([x, y]) => `${x - mx},${y - my}`).sort().join(';')).sort().join(' ');
    if (best === null || s < best) best = s;
  }
  return best;
}

// ---------- Mesh and finite elements ----------
// Split each tile into n² small triangles, merge shared vertices, assemble stiffness (cotangent weights) and lumped mass.
// Physical leg length of a tile is `leg`, so the mesh spacing is h = leg / n.
// bc = 'dirichlet' (clamped rim: rim vertices are fixed at 0 and dropped) or 'neumann' (free rim: every vertex moves;
// the natural boundary condition ∂u/∂n = 0 needs no extra terms in this weak form). For a mixed rim, bc is a function
// (edge type, tile) -> 'D' or 'N', asked for each rim edge; a vertex on any clamped rim edge is clamped (ends included).
function buildMesh(tiles, n, leg = 1, bc = 'dirichlet') {
  const id = new Map(), X = [], Y = [], tris = [];
  const vid = (x, y) => { const k = x * 100003 + y; let v = id.get(k); if (v === undefined) { v = X.length; id.set(k, v); X.push(x); Y.push(y); } return v; };
  for (let t = 0; t < tiles.length; t++) {
    const [V0, V1, V2] = tiles[t], u = [V1[0] - V0[0], V1[1] - V0[1]], w = [V2[0] - V0[0], V2[1] - V0[1]];
    const P = (i, j) => vid(n * V0[0] + i * u[0] + j * w[0], n * V0[1] + i * u[1] + j * w[1]);
    for (let j = 0; j < n; j++) for (let i = 0; i + j < n; i++) {
      tris.push([P(i, j), P(i + 1, j), P(i, j + 1), t]);                              // right angle at the first vertex
      if (i + j < n - 1) tris.push([P(i + 1, j + 1), P(i, j + 1), P(i + 1, j), t]);
    }
  }
  const nv = X.length, h = leg / n;
  // Boundary vertices: on an edge used by only one small triangle.
  const edgeCount = new Map(), ek = (p, q) => p < q ? p * nv + q : q * nv + p;
  for (const [r, p, q] of tris) for (const k of [ek(r, p), ek(r, q), ek(p, q)]) edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
  const onB = new Uint8Array(nv);
  for (const [k, c] of edgeCount) if (c === 1) { onB[Math.floor(k / nv)] = 1; onB[k % nv] = 1; }
  const fixed = new Uint8Array(nv);
  if (typeof bc === 'function') {   // walk each tile edge; it is rim when its first mesh segment belongs to one small triangle
    for (let t = 0; t < tiles.length; t++) for (const e of 'abc') {
      const [i, j] = EDGE[e], P = tiles[t][i], Q = tiles[t][j], line = [];
      for (let k = 0; k <= n; k++) line.push(id.get((n * P[0] + k * (Q[0] - P[0])) * 100003 + n * P[1] + k * (Q[1] - P[1])));
      if (edgeCount.get(ek(line[0], line[1])) === 1 && bc(e, t) === 'D') for (const v of line) fixed[v] = 1;
    }
  } else if (bc !== 'neumann') fixed.set(onB);
  const dof = new Int32Array(nv).fill(-1); let N = 0;
  for (let v = 0; v < nv; v++) if (!fixed[v]) dof[v] = N++;
  // Stiffness for a right isosceles triangle: weight 1/2 on each leg, 0 on the hypotenuse.
  const mass = new Float64Array(N), diag = new Float64Array(N), off = new Map();
  for (const [r, p, q] of tris) {
    for (const v of [r, p, q]) if (dof[v] >= 0) mass[dof[v]] += h * h / 6;
    for (const s of [p, q]) {
      const a = dof[r], b = dof[s];
      if (a >= 0) diag[a] += 0.5;
      if (b >= 0) diag[b] += 0.5;
      if (a >= 0 && b >= 0) { const k = a < b ? a * N + b : b * N + a; off.set(k, (off.get(k) || 0) - 0.5); }
    }
  }
  // CSR of the off-diagonal part (symmetric, both triangles stored).
  const rowCnt = new Int32Array(N + 1);
  for (const k of off.keys()) { rowCnt[Math.floor(k / N) + 1]++; rowCnt[k % N + 1]++; }
  for (let i = 0; i < N; i++) rowCnt[i + 1] += rowCnt[i];
  const col = new Int32Array(rowCnt[N]), val = new Float64Array(rowCnt[N]), fill = rowCnt.slice(0, N);
  for (const [k, w] of off) { const a = Math.floor(k / N), b = k % N; col[fill[a]] = b; val[fill[a]++] = w; col[fill[b]] = a; val[fill[b]++] = w; }
  return { X, Y, tris, dof, N, nv, n, h, bc, onB, mass, diag, rowPtr: rowCnt, col, val };
}
function applyK(m, x, y) {
  const { N, diag, rowPtr, col, val } = m;
  for (let i = 0; i < N; i++) { let s = diag[i] * x[i]; for (let p = rowPtr[i]; p < rowPtr[i + 1]; p++) s += val[p] * x[col[p]]; y[i] = s; }
}
// Solve K z = b by conjugate gradients (Jacobi preconditioned).
function solveK(m, b, z, tol = 1e-12) {
  const N = m.N, r = Float64Array.from(b), p = new Float64Array(N), q = new Float64Array(N), s = new Float64Array(N);
  z.fill(0);
  let bn = 0; for (let i = 0; i < N; i++) bn += b[i] * b[i]; bn = Math.sqrt(bn) || 1;
  for (let i = 0; i < N; i++) s[i] = r[i] / m.diag[i];
  p.set(s);
  let rs = 0; for (let i = 0; i < N; i++) rs += r[i] * s[i];
  let it = 0;
  for (; it < 20 * N + 100; it++) {
    applyK(m, p, q);
    let pq = 0; for (let i = 0; i < N; i++) pq += p[i] * q[i];
    const al = rs / pq; let rn = 0;
    for (let i = 0; i < N; i++) { z[i] += al * p[i]; r[i] -= al * q[i]; rn += r[i] * r[i]; }
    if (Math.sqrt(rn) < tol * bn) break;
    let rs2 = 0; for (let i = 0; i < N; i++) { s[i] = r[i] / m.diag[i]; rs2 += r[i] * s[i]; }
    const be = rs2 / rs; rs = rs2;
    for (let i = 0; i < N; i++) p[i] = s[i] + be * p[i];
  }
  return it + 1;
}
// Symmetric tridiagonal eigensolver (implicit QL), returns eigenvalues and eigenvectors (columns of Z).
function tridiagEig(alpha, beta) {
  const n = alpha.length, d = alpha.slice(), e = beta.slice(0, n - 1).concat([0]);
  const Z = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = 1; return r; });
  for (let l = 0; l < n; l++) {
    let iter = 0, mm;
    do {
      for (mm = l; mm < n - 1; mm++) { const dd = Math.abs(d[mm]) + Math.abs(d[mm + 1]); if (Math.abs(e[mm]) <= 1e-15 * dd) break; }
      if (mm !== l) {
        if (iter++ > 60) break;
        let g = (d[l + 1] - d[l]) / (2 * e[l]), r = Math.hypot(g, 1);
        g = d[mm] - d[l] + e[l] / (g + (g >= 0 ? Math.abs(r) : -Math.abs(r)));
        let s = 1, c = 1, p = 0, i;
        for (i = mm - 1; i >= l; i--) {
          let f = s * e[i]; const b = c * e[i];
          r = Math.hypot(f, g); e[i + 1] = r;
          if (r === 0) { d[i + 1] -= p; e[mm] = 0; break; }
          s = f / r; c = g / r; g = d[i + 1] - p; r = (d[i] - g) * s + 2 * c * b; p = s * r; d[i + 1] = g + p; g = c * r - b;
          for (let k = 0; k < n; k++) { f = Z[k][i + 1]; Z[k][i + 1] = s * Z[k][i] + c * f; Z[k][i] = c * Z[k][i] - s * f; }
        }
        if (r === 0 && i >= l) continue;
        d[l] -= p; e[l] = g; e[mm] = 0;
      }
    } while (mm !== l);
  }
  return { d, Z };
}
// Lowest `count` eigenpairs of K u = λ M u. Lanczos on the inverse operator in the symmetric form
// A = M^-1/2 K M^-1/2, with full reorthogonalization. Eigenvectors are returned as nodal values u (M-normalized).
// A free drum's K is singular (constants have λ = 0), so when no vertex is clamped we work with K + σM (σ = 1) and subtract σ after.
function eigs(m, count, steps = null, seed = 1) {
  const N = m.N, ms = Array.from(m.mass, Math.sqrt), sigma = m.N === m.nv ? 1 : 0;   // nothing clamped: K is singular, so shift
  if (sigma) m = { ...m, diag: m.diag.map((d, i) => d + sigma * m.mass[i]) };
  steps = Math.min(N, steps || Math.max(3 * count + 20, 40));
  const V = [], alpha = [], beta = [];
  let v = new Float64Array(N), x = seed;
  for (let i = 0; i < N; i++) { x = (x * 1103515245 + 12345) % 2147483648; v[i] = x / 2147483648 - 0.5; }
  let nrm = 0; for (const t of v) nrm += t * t; nrm = Math.sqrt(nrm);
  for (let i = 0; i < N; i++) v[i] /= nrm;
  const b = new Float64Array(N), z = new Float64Array(N);
  let cgIters = 0;
  for (let j = 0; j < steps; j++) {
    V.push(v);
    for (let i = 0; i < N; i++) b[i] = v[i] * ms[i];          // A^-1 v = M^1/2 K^-1 M^1/2 v
    cgIters += solveK(m, b, z);
    const w = new Float64Array(N);
    for (let i = 0; i < N; i++) w[i] = z[i] * ms[i];
    let a = 0; for (let i = 0; i < N; i++) a += w[i] * v[i];
    alpha.push(a);
    for (let r = 0; r < 2; r++) for (const q of V) { let c = 0; for (let i = 0; i < N; i++) c += w[i] * q[i]; for (let i = 0; i < N; i++) w[i] -= c * q[i]; }
    let bb = 0; for (let i = 0; i < N; i++) bb += w[i] * w[i]; bb = Math.sqrt(bb);
    if (j < steps - 1) { if (bb < 1e-14) break; beta.push(bb); for (let i = 0; i < N; i++) w[i] /= bb; v = w; }
  }
  const k = alpha.length, { d, Z } = tridiagEig(alpha, beta.slice(0, k - 1));
  const order = [...d.keys()].sort((p, q) => d[q] - d[p]).slice(0, Math.min(count, k));
  return order.map(o => {
    const y = new Float64Array(N);
    for (let j = 0; j < k; j++) { const c = Z[j][o]; if (c) for (let i = 0; i < N; i++) y[i] += c * V[j][i]; }
    const u = new Float64Array(N);
    for (let i = 0; i < N; i++) u[i] = y[i] / ms[i];
    return { lambda: 1 / d[o] - sigma, u };
  });
}
// Relative residual ||K u - λ M u|| / (max(λ, 1) ||M u||), to check an eigenpair. (The max keeps it meaningful for a
// free drum's λ = 0 mode; every clamped λ here is above 1, so for those it is the plain relative residual.)
function residual(m, pair) {
  const { N, mass } = m, Ku = new Float64Array(N), sc = Math.max(Math.abs(pair.lambda), 1); applyK(m, pair.u, Ku);
  let r = 0, s = 0; for (let i = 0; i < N; i++) { const t = mass[i] * pair.u[i]; r += (Ku[i] - pair.lambda * t) ** 2; s += (sc * t) ** 2; }
  return Math.sqrt(r / s);
}

// Area and perimeter of a drum made of unit-leg tiles (with physical leg `leg`).
function areaPerimeter(tiles, leg = 1) {
  const cnt = new Map();
  for (const T of tiles) for (const e of 'abc') {
    const [i, j] = EDGE[e], P = T[i], Q = T[j], key = P[0] < Q[0] || (P[0] === Q[0] && P[1] < Q[1]) ? `${P}|${Q}` : `${Q}|${P}`;
    cnt.set(key, (cnt.get(key) || 0) + 1);
  }
  let per = 0;
  for (const [key, c] of cnt) if (c === 1) { const [P, Q] = key.split('|').map(s => s.split(',').map(Number)); per += Math.hypot(P[0] - Q[0], P[1] - Q[1]); }
  return { area: tiles.length / 2 * leg * leg, perimeter: per * leg };
}

// The Gordon–Webb–Wolpert pair: the one flat gluing whose two drums are not congruent.
function gwwPair() {
  return fanoPairs().find(p => shapeKey(p.A.tiles) !== shapeKey(p.B.tiles));
}
// Driscoll (SIAM Review 39, 1997), first five Dirichlet eigenvalues of the GWW drums, for tiles with legs of length 2.
const DRISCOLL = [2.53794399980, 3.65550971352, 5.17555935622, 6.53755744376, 7.24807786256];
