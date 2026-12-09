// Checks the Ising page's core: the exact formulas against each other, then both simulation methods against the exact answers.
// node tools/ising-test.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../projects/ising/ising-core.js'), 'utf8');
const I = new Function(src + '\nreturn { Lattice, bruteForce, kaufman, onsagerU, yangM, TC, hysteresisLoop };')();
const { Lattice, bruteForce, kaufman, onsagerU, yangM, TC, hysteresisLoop } = I;
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failed++; };

// 1. Kaufman's finite-lattice formula against brute-force enumeration (both orientations of non-square lattices).
{
  let worstU = 0, worstC = 0;
  for (const [W, H] of [[4, 4], [3, 4], [4, 3], [2, 5], [4, 5]]) for (const T of [1.2, 2, TC, 3, 6]) {
    const b = bruteForce(W, H, T), k = kaufman(H, W, T);
    worstU = Math.max(worstU, Math.abs(b.u - k.u)); worstC = Math.max(worstC, Math.abs(b.c - k.c));
  }
  check(worstU < 1e-6 && worstC < 1e-4, `Kaufman = brute force on 5 small lattices x 5 temperatures (worst |du| ${worstU.toExponential(1)}, |dc| ${worstC.toExponential(1)})`);
}
// 2. Large finite lattice -> Onsager's infinite-lattice energy (away from Tc, where finite-size effects are exponentially small).
{
  let worst = 0;
  for (const T of [1.5, 2, 2.5, 3, 4]) worst = Math.max(worst, Math.abs(kaufman(256, 256, T).u - onsagerU(T)));
  check(worst < 1e-6, `Kaufman 256x256 = Onsager away from Tc (worst ${worst.toExponential(1)})`);
  check(Math.abs(onsagerU(TC) + Math.SQRT2) < 1e-12 && Math.abs(kaufman(512, 512, TC).u + Math.SQRT2) < 2e-3, 'energy at Tc is -sqrt(2) (exact) and the 512x512 lattice is within 0.002');
  check(yangM(TC + 1e-9) === 0 && Math.abs(yangM(2) - 0.9113) < 1e-4, 'Yang magnetization: 0 above Tc, 0.9113 at T = 2');
}
// 3. Both Markov chains reproduce exact averages. 4x4 against brute force (including <|m|>), 16x16 against Kaufman.
function measure(L, T, method, sweeps, seed) {
  const lat = new Lattice(L, seed), n = lat.n, B = 20, per = sweeps / B;
  const k = method === 'wolff' ? lat.wolffPerSweep(T) : 0, step = k ? () => lat.wolffSweep(T, k) : () => lat.metropolis(T);
  for (let i = 0; i < 2000; i++) step();
  const blocks = [];
  for (let b = 0; b < B; b++) {
    let e = 0, e2 = 0, m = 0;
    for (let i = 0; i < per; i++) { step(); const E = lat.energy(); e += E; e2 += E * E; m += Math.abs(lat.mag()); }
    e /= per; e2 /= per; m /= per;
    blocks.push({ u: e / n, c: (e2 - e * e) / (T * T * n), m: m / n });
  }
  const stat = k => { const v = blocks.map(b => b[k]), mu = v.reduce((a, b) => a + b) / B; return [mu, Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (B * (B - 1)))]; };
  return { u: stat('u'), c: stat('c'), m: stat('m') };
}
const within = ([mu, se], x, k = 4) => Math.abs(mu - x) <= k * se + 1e-12;
for (const method of ['metropolis', 'wolff']) {
  for (const T of [1.8, TC, 3.2]) {
    const ex = bruteForce(4, 4, T), r = measure(4, T, method, 40000, 11);
    check(within(r.u, ex.u) && within(r.c, ex.c) && within(r.m, ex.m),
      `${method} 4x4 T=${T.toFixed(3)}: u ${r.u[0].toFixed(4)}±${r.u[1].toFixed(4)} (exact ${ex.u.toFixed(4)}), c ${r.c[0].toFixed(3)}±${r.c[1].toFixed(3)} (${ex.c.toFixed(3)}), |m| ${r.m[0].toFixed(4)}±${r.m[1].toFixed(4)} (${ex.m.toFixed(4)})`);
  }
  for (const T of [2.0, TC, 2.8]) {
    const ex = kaufman(16, 16, T), r = measure(16, T, method, 20000, 5);
    check(within(r.u, ex.u) && within(r.c, ex.c),
      `${method} 16x16 T=${T.toFixed(3)}: u ${r.u[0].toFixed(4)}±${r.u[1].toFixed(4)} (exact ${ex.u.toFixed(4)}), c ${r.c[0].toFixed(3)}±${r.c[1].toFixed(3)} (${ex.c.toFixed(3)})`);
  }
}
// 5. External field h (Metropolis only). Brute force first: h = 0 must reproduce the zero-field code, and <m>(h) is odd in h.
{
  let worst = 0, odd = 0;
  for (const T of [1.5, TC, 3]) {
    const a = bruteForce(4, 4, T), b = bruteForce(4, 4, T, 0); worst = Math.max(worst, Math.abs(a.u - b.u), Math.abs(a.c - b.c), Math.abs(b.ms));
    for (const h of [0.1, 0.5]) { const p = bruteForce(4, 4, T, h), q = bruteForce(4, 4, T, -h); odd = Math.max(odd, Math.abs(p.ms + q.ms), Math.abs(p.u - q.u)); }
  }
  check(worst < 1e-12 && odd < 1e-12, `brute force with a field: h = 0 unchanged, <m> odd and u even in h (worst ${Math.max(worst, odd).toExponential(1)})`);
}
function measureField(L, T, h, sweeps, seed) {
  const lat = new Lattice(L, seed), n = lat.n, B = 20, per = sweeps / B;
  for (let i = 0; i < 2000; i++) lat.metropolis(T, h);
  const blocks = [];
  for (let b = 0; b < B; b++) {
    let e = 0, e2 = 0, m = 0;
    for (let i = 0; i < per; i++) { lat.metropolis(T, h); const M = lat.mag(), E = lat.energy() - h * M; e += E; e2 += E * E; m += M; }
    e /= per; e2 /= per; m /= per;
    blocks.push({ u: e / n, c: (e2 - e * e) / (T * T * n), m: m / n });
  }
  const stat = k => { const v = blocks.map(b => b[k]), mu = v.reduce((a, b) => a + b) / B; return [mu, Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (B * (B - 1)))]; };
  return { u: stat('u'), c: stat('c'), m: stat('m') };
}
for (const [T, h] of [[1.8, 0.1], [TC, 0.3], [3, -0.5], [2.5, 1.2]]) {
  const ex = bruteForce(4, 4, T, h), r = measureField(4, T, h, 40000, 3);
  check(within(r.u, ex.u) && within(r.c, ex.c) && within(r.m, ex.ms),
    `metropolis 4x4 T=${T.toFixed(3)} h=${h}: u ${r.u[0].toFixed(4)}±${r.u[1].toFixed(4)} (exact ${ex.u.toFixed(4)}), c ${r.c[0].toFixed(3)}±${r.c[1].toFixed(3)} (${ex.c.toFixed(3)}), m ${r.m[0].toFixed(4)}±${r.m[1].toFixed(4)} (${ex.ms.toFixed(4)})`);
}
// 6. Hysteresis: below Tc the loop is open (switches at -hc on the way down, +hc on the way up); well above Tc it closes.
{
  const cold = hysteresisLoop(new Lattice(32, 7, false), 1.5, 1.5, 0.05, 5), hot = hysteresisLoop(new Lattice(32, 7, false), 5, 1.5, 0.05, 5);
  check(cold.hcDown < -0.2 && cold.hcUp > 0.2 && cold.area > 1 && Math.abs(hot.area) < 0.15 * cold.area,
    `hysteresis 32x32: T=1.5 switches at ${cold.hcDown.toFixed(2)} / +${cold.hcUp.toFixed(2)}, area ${cold.area.toFixed(2)}; T=5 area ${hot.area.toFixed(3)}`);
}
// 4. Bookkeeping: a ground state has E = -2n, and flipping everything changes nothing but the sign of m.
{
  const lat = new Lattice(8, 1, false);
  const e0 = lat.energy(); for (let i = 0; i < lat.n; i++) lat.s[i] = -lat.s[i];
  check(e0 === -2 * lat.n && lat.energy() === e0 && lat.mag() === -lat.n, 'ground state energy -2n, symmetric under a global flip');
}
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log('all Ising checks passed');
