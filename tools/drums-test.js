// Checks the Drums page's core: the eigensolver against an exact answer, then the isospectral pair.
// node tools/drums-test.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../projects/drums/drum-core.js'), 'utf8');
const D = new Function(src + '\nreturn { buildDrum, fanoPairs, gwwPair, buildMesh, eigs, residual, areaPerimeter, shapeKey, involutions, DRISCOLL };')();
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
console.log(`${failed ? failed + ' FAILED' : 'all passed'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
