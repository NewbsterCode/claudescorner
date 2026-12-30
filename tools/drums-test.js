// Checks the Drums page's core: the eigensolver against an exact answer, then the isospectral pair.
// node tools/drums-test.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../projects/drums/drum-core.js'), 'utf8');
const tsrc = fs.readFileSync(path.join(__dirname, '../projects/drums/transplant.js'), 'utf8');
const D = new Function(src + tsrc + '\nreturn { buildDrum, fanoPairs, gwwPair, buildMesh, eigs, residual, areaPerimeter, shapeKey, involutions, DRISCOLL, signedPerms, intertwiners, recipe, transplant, tileVertices, centres, rimRule, signOf };')();
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failed++; };
const t0 = Date.now();

// 1. Unit square (two tiles). On this mesh the scheme is the 5-point Laplacian, whose eigenvalues are known exactly.
{
  const sq = D.buildDrum({ a: [0, 1], b: [0, 1], c: [1, 0] });
  let worstDisc = 0, worstRes = 0;
  for (const n of [8, 16, 24]) {
    const m = D.buildMesh(sq.tiles, n), ev = D.eigs(m, 12), ex = [];
    for (let a = 1; a < n; a++) for (let b = 1; b < n; b++) ex.push(4 * n * n * (Math.sin(a * Math.PI / (2 * n)) ** 2 + Math.sin(b * Math.PI / (2 * n)) ** 2));
    ex.sort((x, y) => x - y);
    ev.forEach((e, i) => { worstDisc = Math.max(worstDisc, Math.abs(e.lambda - ex[i]) / ex[i]); worstRes = Math.max(worstRes, D.residual(m, e)); });
  }
  check(worstDisc < 1e-10, `square: 12 lowest eigenvalues = exact 5-point values at n = 8, 16, 24 (worst rel. error ${worstDisc.toExponential(1)})`);
  check(worstRes < 1e-8, `square: eigenvector residuals small (worst ${worstRes.toExponential(1)})`);
  const m = D.buildMesh(sq.tiles, 32), l1 = D.eigs(m, 1)[0].lambda, cont = 2 * Math.PI ** 2;
  check(Math.abs(l1 - cont) / cont < 1e-3, `square: lowest eigenvalue ${l1.toFixed(4)} -> 2π² = ${cont.toFixed(4)} (n = 32)`);
}
// 2. The Fano-plane search: 21 involutions, and exactly two gluings lie flat. One gives congruent drums, the other the GWW pair.
{
  check(D.involutions().length === 21, 'GL(3,2) has 21 involutions');
  const P = D.fanoPairs(), cong = P.map(p => D.shapeKey(p.A.tiles) === D.shapeKey(p.B.tiles));
  check(P.length === 2 && cong.filter(Boolean).length === 1, `flat gluings found: ${P.length}, congruent: ${cong.filter(Boolean).length}`);
  const { A, B } = D.gwwPair(), a = D.areaPerimeter(A.tiles), b = D.areaPerimeter(B.tiles);
  check(D.shapeKey(A.tiles) !== D.shapeKey(B.tiles), 'GWW drums are not congruent (under the 8 grid symmetries)');
  check(Math.abs(a.area - b.area) < 1e-12 && Math.abs(a.perimeter - b.perimeter) < 1e-12, `same area (${a.area}) and perimeter (${a.perimeter.toFixed(4)}), as Weyl's law requires`);
}
// 3. Isospectral on every mesh: the discrete spectra match to rounding, not just in the limit.
{
  const { A, B } = D.gwwPair();
  let worst = 0;
  for (const n of [4, 8, 16]) {
    const a = D.eigs(D.buildMesh(A.tiles, n, 2), 15), b = D.eigs(D.buildMesh(B.tiles, n, 2), 15);
    a.forEach((e, i) => { worst = Math.max(worst, Math.abs(e.lambda - b[i].lambda) / e.lambda); });
  }
  check(worst < 1e-10, `GWW drums: 15 lowest eigenvalues equal at n = 4, 8, 16 (worst rel. diff ${worst.toExponential(1)})`);
  // Control: move one tile (a different 7-tile drum with the same area) and the spectra must differ.
  const C = { tiles: A.tiles.slice(0, 6).concat([[[1, 1], [1, 0], [0, 1]]]) };
  const ok = D.buildMesh(C.tiles, 4).N > 0;
  const a = D.eigs(D.buildMesh(A.tiles, 8, 2), 5), c = D.eigs(D.buildMesh(C.tiles, 8, 2), 5);
  const diff = Math.max(...a.map((e, i) => Math.abs(e.lambda - c[i].lambda) / e.lambda));
  check(ok && diff > 1e-3, `control: a different 7-tile drum is not isospectral (max rel. diff ${diff.toFixed(3)})`);
}
// 4. Continuum: at n = 32 the first five eigenvalues are within 0.2% of Driscoll's (1997) 12-digit values (legs of length 2).
{
  const { A } = D.gwwPair(), m = D.buildMesh(A.tiles, 32, 2), ev = D.eigs(m, 5);
  const rel = ev.map((e, i) => Math.abs(e.lambda - D.DRISCOLL[i]) / D.DRISCOLL[i]);
  check(Math.max(...rel) < 2e-3, `n = 32 vs Driscoll: ${ev.map(e => e.lambda.toFixed(4)).join(', ')} (worst rel. ${Math.max(...rel).toExponential(1)})`);
}
// 5. Transplantation: the recipe is found by linear algebra, and it carries every computed mode of A to the same mode of B.
{
  const { A, B } = D.gwwPair(), { T, dim } = D.recipe(A, B);
  const rowsOk = T.every(r => r.filter(Boolean).length === 3 && r.every(v => Math.abs(v) <= 1));
  check(dim === 2 && rowsOk, `Dirichlet recipe: 2-dim solution space, sparsest has three ±1 per row (${T.map(r => r.map(v => '−·+'[v + 1]).join('')).join(' ')})`);
  const TtT = T[0].map((_, i) => T[0].map((_, j) => T.reduce((s, r) => s + r[i] * r[j], 0))), sv = [1, 1, -1, -1, 1, 1, -1];
  check(TtT.every((r, i) => r.every((v, j) => v === 2 * (i === j) + sv[i] * sv[j])), 'TᵀT = 2I + ssᵀ: modes come out √2× stronger, except one family (3×)');
  const neu = D.intertwiners(D.signedPerms(A.perms, 1), D.signedPerms(B.perms, 1));
  check(neu.length === 2 && neu.every(M => M.flat().every(v => v >= 0)), 'free rim (Neumann) also has a 2-dim recipe space, with no minus signs');
  // Mutation: a wrong recipe (one sign flipped) must fail.
  const bad = T.map(r => r.slice()); bad[0][bad[0].findIndex(Boolean)] *= -1;
  let worstRes = 0, worstCos = 1, worstMis = 0, badRes = Infinity, tripled = [];
  for (const n of [8, 16]) {
    const mA = D.buildMesh(A.tiles, n, 2), mB = D.buildMesh(B.tiles, n, 2), eA = D.eigs(mA, 12), eB = D.eigs(mB, 12);
    eA.forEach((e, k) => {
      const r = D.transplant(T, mA, A.tiles, mB, B.tiles, e.u);
      let ip = 0, nn = 0; for (let i = 0; i < mB.N; i++) { ip += mB.mass[i] * r.u[i] * eB[k].u[i]; nn += mB.mass[i] * r.u[i] ** 2; }
      worstRes = Math.max(worstRes, D.residual(mB, { lambda: e.lambda, u: r.u })); worstCos = Math.min(worstCos, Math.abs(ip) / Math.sqrt(nn));
      worstMis = Math.max(worstMis, r.mismatch, r.rimMax);
      if (nn > 5) tripled.push(`${k + 1}@n=${n}`);
      if (k < 3) badRes = Math.min(badRes, D.residual(mB, { lambda: e.lambda, u: D.transplant(bad, mA, A.tiles, mB, B.tiles, e.u).u }));
    });
  }
  check(worstRes < 1e-9 && worstMis < 1e-12, `12 modes of A, transplanted, are modes of B at n = 8, 16 (worst residual ${worstRes.toExponential(1)}, edge mismatch ${worstMis.toExponential(0)})`);
  check(1 - worstCos < 1e-9, `and each equals the solver's own mode of B (worst 1 − cos ${(1 - worstCos).toExponential(0)})`);
  check(tripled.join() === '9@n=8,9@n=16', `the 3× family is mode 9 (the lone triangle's mode): ${tripled.join(', ')}`);
  check(badRes > 1e-2, `control: flipping one sign in the recipe breaks it (best residual ${badRes.toFixed(3)})`);
}
// 6. Free rim (Neumann). No exact discrete formula here (lumped mass at the square's corners differs from the 5-point
// scheme), so check second-order convergence on the square, then isospectrality, transplantation and the exact family.
{
  const sq = D.buildDrum({ a: [0, 1], b: [0, 1], c: [1, 0] }), ex = [0, 1, 1, 2, 4, 4].map(k => k * Math.PI ** 2);
  const err = n => D.eigs(D.buildMesh(sq.tiles, n, 1, 'neumann'), 6).map((e, i) => Math.abs(e.lambda - ex[i]));
  const e16 = err(16), e32 = err(32), order = Math.log2(e16[1] / e32[1]);
  check(e32[0] < 1e-9 && Math.max(...e32.slice(1).map((e, i) => e / ex[i + 1])) < 4e-3 && order > 1.8 && order < 2.2,
    `free square: λ1 = 0, next five within 0.4% of π²(a² + b²) at n = 32, error order ${order.toFixed(2)}`);
  const { A, B } = D.gwwPair(), { T } = D.recipe(A, B, 1), Td = D.recipe(A, B, -1).T;
  check(T.every((r, i) => r.every((v, j) => v === Math.abs(Td[i][j]))), 'free-rim recipe = clamped recipe with every sign +');
  const exact = { 0: 0, 5: Math.PI ** 2 / 4, 9: Math.PI ** 2 / 2, 15: Math.PI ** 2 };
  let worstIso = 0, worstRes = 0, worstCos = 1, fam = [];
  for (const n of [8, 16]) {
    const mA = D.buildMesh(A.tiles, n, 2, 'neumann'), mB = D.buildMesh(B.tiles, n, 2, 'neumann'), eA = D.eigs(mA, 16), eB = D.eigs(mB, 16);
    eA.forEach((e, k) => {
      worstIso = Math.max(worstIso, Math.abs(e.lambda - eB[k].lambda) / Math.max(1, e.lambda));
      const r = D.transplant(T, mA, A.tiles, mB, B.tiles, e.u);
      let ip = 0, nn = 0; for (let i = 0; i < mB.N; i++) { ip += mB.mass[i] * r.u[i] * eB[k].u[i]; nn += mB.mass[i] * r.u[i] ** 2; }
      worstRes = Math.max(worstRes, D.residual(mB, { lambda: e.lambda, u: r.u })); worstCos = Math.min(worstCos, Math.abs(ip) / Math.sqrt(nn));
      if (n === 16 && nn > 5) fam.push(k);
    });
  }
  check(worstIso < 1e-10, `free GWW drums: 16 lowest eigenvalues equal at n = 8, 16 (worst ${worstIso.toExponential(1)})`);
  check(worstRes < 1e-9 && 1 - worstCos < 1e-9, `free: transplanted modes are B's modes (residual ${worstRes.toExponential(1)}, 1 − cos ${(1 - worstCos).toExponential(0)})`);
  const g32 = D.eigs(D.buildMesh(A.tiles, 32, 2, 'neumann'), 16), famErr = Object.keys(exact).map(k => Math.abs(g32[k].lambda - exact[k]) / Math.max(1, exact[k]));
  check(fam.join() === '0,5,9,15' && Math.max(...famErr) < 5e-3, `free: the 3× family is modes ${fam.map(k => k + 1).join(', ')}, = 0, π²/4, π²/2, π² to ${Math.max(...famErr).toExponential(1)} at n = 32`);
}
// 7. Mixed rims: clamped on some rim edges, free on others. Which of the 2^9 × 2^9 choices (one per rim edge of A, one
// per rim edge of B) admit a recipe? Expected: the 8 that depend only on edge type. Found: those, plus 8 "twisted" ones.
{
  const pair = D.gwwPair(), { A, B } = pair, C = D.centres(pair);
  const rimOf = P => [...'abc'].flatMap(e => P.perms[e].map((y, x) => [e, x, y]).filter(t => t[1] === t[2]));
  const rA = rimOf(A), rB = rimOf(B), byMask = (rim, mk) => (e, x) => (mk >> rim.findIndex(t => t[0] === e && t[1] === x) & 1 ? 1 : -1);
  const rank = M => { M = M.map(r => r.slice()); let r = 0; for (let c = 0; c < M.length; c++) { const p = M.findIndex((row, i) => i >= r && Math.abs(row[c]) > 1e-9); if (p < 0) continue; [M[r], M[p]] = [M[p], M[r]]; for (let i = r + 1; i < M.length; i++) { const f = M[i][c] / M[r][c]; for (let k = c; k < M.length; k++) M[i][k] -= f * M[r][k]; } r++; } return r; };
  const pats = [...Array(8).keys()].map(k => ({ a: k & 1 ? 'N' : 'D', b: k & 2 ? 'N' : 'D', c: k & 4 ? 'N' : 'D' }));
  const key = (rim, sg) => rim.map(([e, x]) => sg(e, x)).join();
  const expect = new Set(pats.flatMap(p => [null, 1].map(t => key(rA, D.signOf(D.rimRule(p, t && C.A))) + '|' + key(rB, D.signOf(D.rimRule(p, t && C.B))))));
  let hits = 0, unexpected = 0, singular = 0;
  for (let ma = 0; ma < 512; ma++) for (let mb = 0; mb < 512; mb++) {
    const sa = byMask(rA, ma), sb = byMask(rB, mb), tr = (rim, s) => [...'abc'].map(e => rim.filter(t => t[0] === e).reduce((q, t) => q + s(e, t[1]), 0)).join();
    if (tr(rA, sa) !== tr(rB, sb)) continue;   // an invertible recipe needs equal traces per edge type; skips most pairs
    const basis = D.intertwiners(D.signedPerms(A.perms, sa), D.signedPerms(B.perms, sb));
    if (!basis.length) continue;
    hits++;
    if (!expect.has(key(rA, sa) + '|' + key(rB, sb))) unexpected++;
    const T = basis[0].map((r, i) => r.map((_, j) => basis.reduce((s, M, k) => s + (k + 2) * M[i][j], 0)));
    if (rank(T) < 7) singular++;
  }
  check(hits === 16 && unexpected === 0 && singular === 0, `of 262144 per-edge mixed rims, ${hits} admit a recipe: the 8 by edge type and the 8 twisted at the centres (${unexpected} others, ${singular} singular)`);
  // Brute force, with no algebra: the 8 lowest notes of all 512 rims of A and all 512 of B on a coarse mesh (n = 4).
  const spec = (P, rim, mk) => D.eigs(D.buildMesh(P.tiles, 4, 2, (e, x) => (byMask(rim, mk)(e, x) < 0 ? 'D' : 'N')), 8).map(e => e.lambda);
  const SA = [...Array(512).keys()].map(m => spec(A, rA, m)), SB = [...Array(512).keys()].map(m => spec(B, rB, m));
  let iso = 0, isoExpected = 0, nearest = Infinity;
  for (let ma = 0; ma < 512; ma++) for (let mb = 0; mb < 512; mb++) {
    const d = Math.max(...SA[ma].map((v, i) => Math.abs(v - SB[mb][i]) / Math.max(1, v)));
    if (d < 1e-10) { iso++; if (expect.has(key(rA, byMask(rA, ma)) + '|' + key(rB, byMask(rB, mb)))) isoExpected++; } else nearest = Math.min(nearest, d);
  }
  check(iso === 16 && isoExpected === 16 && nearest > 1e-2, `brute force (n = 4, 8 notes): ${iso} of 262144 rim pairs sound the same, all of them the recipe ones; the next closest differ by ${(100 * nearest).toFixed(1)}%`);
  check(`${C.A.a}${C.A.b}${C.A.c}|${C.B.a}${C.B.b}${C.B.c}` === '450|453', `centre tiles (A: a${C.A.a} b${C.A.b} c${C.A.c}; B: a${C.B.a} b${C.B.b} c${C.B.c})`);
  // The new mesh path agrees with the old one for uniform rims.
  const same = (s, f) => { const x = D.eigs(D.buildMesh(A.tiles, 8, 2, s), 6), y = D.eigs(D.buildMesh(A.tiles, 8, 2, f), 6); return Math.max(...x.map((e, i) => Math.abs(e.lambda - y[i].lambda))); };
  const d1 = same('dirichlet', D.rimRule({ a: 'D', b: 'D', c: 'D' })), d2 = same('neumann', D.rimRule({ a: 'N', b: 'N', c: 'N' }));
  check(d1 < 1e-10 && d2 < 1e-10, `rule DDD = clamped and NNN = free on the mesh (${Math.max(d1, d2).toExponential(0)})`);
  let worst = 0, worstRes = 0, worstCos = 1;
  for (const p of pats) for (const tw of [0, 1]) {
    const ruleA = D.rimRule(p, tw && C.A), ruleB = D.rimRule(p, tw && C.B);
    const mA = D.buildMesh(A.tiles, 8, 2, ruleA), mB = D.buildMesh(B.tiles, 8, 2, ruleB), eA = D.eigs(mA, 10), eB = D.eigs(mB, 10);
    eA.forEach((e, k) => { worst = Math.max(worst, Math.abs(e.lambda - eB[k].lambda) / Math.max(1, e.lambda)); });
    if (!tw) continue;
    const { T } = D.recipe(A, B, D.signOf(ruleA), D.signOf(ruleB));
    eA.forEach((e, k) => {
      const r = D.transplant(T, mA, A.tiles, mB, B.tiles, e.u);
      let ip = 0, nn = 0; for (let i = 0; i < mB.N; i++) { ip += mB.mass[i] * r.u[i] * eB[k].u[i]; nn += mB.mass[i] * r.u[i] ** 2; }
      worstRes = Math.max(worstRes, D.residual(mB, { lambda: e.lambda, u: r.u }), r.mismatch, r.rimMax); worstCos = Math.min(worstCos, Math.abs(ip) / Math.sqrt(nn));
    });
  }
  check(worst < 1e-10, `all 16 mixed rims isospectral at n = 8, 10 modes each (worst ${worst.toExponential(1)})`);
  check(worstRes < 1e-9 && 1 - worstCos < 1e-9, `twisted rims: transplanted modes are B's modes (residual ${worstRes.toExponential(1)}, 1 − cos ${(1 - worstCos).toExponential(0)})`);
  // The twisted recipe uses exactly the 4 tiles the plain one leaves out (points off a line, not on it), and TᵀT = 4I.
  let shapeOk = true;
  for (const p of pats) {
    const T = D.recipe(A, B, D.signOf(D.rimRule(p, C.A)), D.signOf(D.rimRule(p, C.B))).T, P = D.recipe(A, B, D.signOf(D.rimRule(p)), D.signOf(D.rimRule(p))).T;
    shapeOk = shapeOk && T.every((r, i) => r.every((v, j) => Math.abs(v) === 1 - Math.abs(Math.sign(P[i][j])))) &&
      T.every((_, i) => T.every((_, j) => T.reduce((q, r) => q + r[i] * r[j], 0) === 4 * (i === j)));
  }
  check(shapeOk, 'twisted recipes: ±1 on the 4 tiles the plain recipe skips, TᵀT = 4I (every mode 2× stronger, no odd one out)');
  // Controls: twist only drum A, or twist the wrong c-edge in B; the spectra must part.
  const DDD = { a: 'D', b: 'D', c: 'D' }, ev = (P, r) => D.eigs(D.buildMesh(P.tiles, 8, 2, r), 5).map(e => e.lambda);
  const tA = ev(A, D.rimRule(DDD, C.A)), c1 = ev(B, D.rimRule(DDD)), c2 = ev(B, D.rimRule(DDD, { ...C.B, c: C.A.c === C.B.c ? 1 : C.A.c }));
  const gap = (x, y) => Math.max(...x.map((v, i) => Math.abs(v - y[i]) / v));
  check(gap(tA, c1) > 1e-2 && gap(tA, c2) > 1e-2, `controls: twist only A (${gap(tA, c1).toFixed(2)}), or the wrong tile in B (${gap(tA, c2).toFixed(2)}): not isospectral`);
}
console.log(`${failed ? failed + ' FAILED' : 'all passed'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
