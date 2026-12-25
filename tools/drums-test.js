// Checks the Drums page's core: the eigensolver against an exact answer, then the isospectral pair.
// node tools/drums-test.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../projects/drums/drum-core.js'), 'utf8');
const tsrc = fs.readFileSync(path.join(__dirname, '../projects/drums/transplant.js'), 'utf8');
const D = new Function(src + tsrc + '\nreturn { buildDrum, fanoPairs, gwwPair, buildMesh, eigs, residual, areaPerimeter, shapeKey, involutions, DRISCOLL, signedPerms, intertwiners, recipe, transplant, tileVertices };')();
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
console.log(`${failed ? failed + ' FAILED' : 'all passed'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
