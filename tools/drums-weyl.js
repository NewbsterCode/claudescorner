// Weyl's law on the GWW drums: count modes for a clamped and a free rim, and compare with Aλ/4π ∓ P√λ/4π + C.
//   node tools/drums-weyl.js          two meshes (32, 64), 100 modes each rim, writes projects/drums/weyl-data.js (~2 min)
//   node tools/drums-weyl.js quick    two meshes (16, 32), 40 modes, checks only (used by check.sh)
// Each mode is extrapolated from the two meshes as λ ≈ λ_fine + (λ_fine − λ_coarse)/3 (second-order error).
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../projects/drums/');
const src = ['drum-core.js', 'weyl.js'].map(f => fs.readFileSync(dir + f, 'utf8')).join('\n');
const D = new Function(src + '\nreturn { gwwPair, buildMesh, eigs, areaPerimeter, rimCorners, cornerTerm, meanRemainder };')();
const quick = process.argv[2] === 'quick', [n1, n2, K] = quick ? [16, 32, 40] : [32, 64, 100], LEG = 2;
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failed++; };
const t0 = Date.now();

const { A, B } = D.gwwPair(), { area, perimeter } = D.areaPerimeter(A.tiles, LEG);
const C = D.cornerTerm(A.tiles), angles = D.rimCorners(A.tiles).map(c => Math.round(c.angle / (Math.PI / 4))).filter(a => a !== 4);
check(Math.abs(C - 5 / 12) < 1e-12 && Math.abs(D.cornerTerm(B.tiles) - C) < 1e-12,
  `corner term C = ${C.toFixed(6)} (= 5/12) for both drums; corners in units of π/4: ${angles.sort((a, b) => a - b).join(' ')}`);
const turning = D.rimCorners(A.tiles).reduce((s, c) => s + Math.PI - c.angle, 0);
check(Math.abs(turning - 2 * Math.PI) < 1e-9, 'the rim turns once (exterior angles sum to 2π)');

const out = {};
for (const [bc, rim] of [['dirichlet', -1], ['neumann', 1]]) {
  const coarse = D.eigs(D.buildMesh(A.tiles, n1, LEG, bc), K).map(e => e.lambda);
  const fine = D.eigs(D.buildMesh(A.tiles, n2, LEG, bc), K).map(e => e.lambda);
  const ext = fine.map((l, i) => l + (l - coarse[i]) / 3);
  const r = [coarse, fine, ext].map(ev => D.meanRemainder(ev, area, perimeter, rim));
  console.log(`${bc}: mean of N − (Aλ/4π ${rim < 0 ? '−' : '+'} P√λ/4π) over ${K} modes: n=${n1} ${r[0].toFixed(3)}, n=${n2} ${r[1].toFixed(3)}, extrapolated ${r[2].toFixed(3)}`);
  check(Math.abs(r[2] - C) < (quick ? 0.1 : 0.05), `${bc}: extrapolated mean remainder ${r[2].toFixed(3)} is near C = ${C.toFixed(3)}`);
  out[bc] = ext;
}
// The perimeter term has opposite signs: at the same λ a free drum has more modes below it than a clamped one.
const L = Math.min(out.dirichlet[K - 1], out.neumann[K - 1]), cnt = ev => ev.filter(x => x <= L).length;
check(cnt(out.neumann) - cnt(out.dirichlet) > 0.8 * perimeter * Math.sqrt(L) / (2 * Math.PI),
  `below λ = ${L.toFixed(1)}: ${cnt(out.neumann)} free modes vs ${cnt(out.dirichlet)} clamped (P√λ/2π = ${(perimeter * Math.sqrt(L) / (2 * Math.PI)).toFixed(1)})`);

if (!quick && !failed) {
  const fmt = a => '[' + a.map(x => +x.toFixed(4)).join(',') + ']';
  fs.writeFileSync(dir + 'weyl-data.js', `// Written by tools/drums-weyl.js: the ${K} lowest eigenvalues of GWW drum A (legs 2), clamped and free,\n` +
    `// extrapolated from meshes n = ${n1} and ${n2}. Drum B has the same numbers.\nconst WEYL_DATA = { n: [${n1}, ${n2}], area: ${area}, perimeter: ${perimeter},\n` +
    `  dirichlet: ${fmt(out.dirichlet)},\n  neumann: ${fmt(out.neumann)} };\n`);
  console.log('wrote projects/drums/weyl-data.js');
}
console.log(`${failed ? failed + ' FAILED' : 'all passed'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(failed ? 1 : 0);
