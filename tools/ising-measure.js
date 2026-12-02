// Two measurements on the Ising core, one worker thread per job:
//  binder: Binder cumulant U4 = 1 - <m^4> / (3 <m^2>^2) near Tc for several L (Wolff); where curves for L and 2L cross estimates Tc.
//  tau:    integrated autocorrelation time at Tc, Metropolis vs Wolff, in sweeps (Wolff: n spins flipped on average = 1 sweep).
// node tools/ising-measure.js [quick|full] [out.json]
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path'), os = require('os');
const src = fs.readFileSync(path.join(__dirname, '../projects/ising/ising-core.js'), 'utf8');
const { Lattice, TC } = new Function(src + '\nreturn { Lattice, TC };')();

// Sokal's automatic window: tau = 1/2 + sum_{t=1..W} rho(t), with the smallest W >= 6 tau.
function tauInt(x) {
  const N = x.length, mu = x.reduce((a, b) => a + b) / N;
  let v = 0; for (const a of x) v += (a - mu) ** 2; v /= N;
  if (v === 0) return 0.5;
  let tau = 0.5;
  for (let t = 1; t < N / 4; t++) {
    let c = 0; for (let i = 0; i + t < N; i++) c += (x[i] - mu) * (x[i + t] - mu);
    tau += c / ((N - t) * v);
    if (t >= 6 * tau) return tau;
  }
  return NaN;   // series too short for this tau
}

function job(j) {
  const lat = new Lattice(j.L, j.seed), n = lat.n;
  if (j.kind === 'binder') {
    const k = lat.wolffPerSweep(j.T, 3000);
    for (let i = 0; i < 500; i++) lat.wolffSweep(j.T, k);
    let m2 = 0, m4 = 0; const B = 16, per = Math.ceil(j.sweeps / B), blocks = [];
    for (let b = 0; b < B; b++) {
      let a2 = 0, a4 = 0;
      for (let i = 0; i < per; i++) { lat.wolffSweep(j.T, k); const m = lat.mag() / n, q = m * m; a2 += q; a4 += q * q; }
      blocks.push(1 - (a4 / per) / (3 * (a2 / per) ** 2)); m2 += a2; m4 += a4;
    }
    const U = 1 - (m4 / (B * per)) / (3 * (m2 / (B * per)) ** 2), mu = blocks.reduce((a, b) => a + b) / B;
    const se = Math.sqrt(blocks.reduce((a, b) => a + (b - mu) ** 2, 0) / (B * (B - 1)));
    return { ...j, U, se };
  }
  // tau
  const wolff = j.method === 'wolff', k = wolff ? lat.wolffPerSweep(TC, 3000) : 0;
  const step = wolff ? () => lat.wolffSweep(TC, k) : () => lat.metropolis(TC);
  for (let i = 0; i < j.burn; i++) step();
  const E = new Float64Array(j.sweeps), M = new Float64Array(j.sweeps);
  const f0 = lat.flips;
  for (let i = 0; i < j.sweeps; i++) { step(); E[i] = lat.energy(); M[i] = Math.abs(lat.mag()); }
  return { ...j, k, flipsPerSweep: (lat.flips - f0) / j.sweeps / n, tauE: tauInt(E), tauM: tauInt(M) };
}

if (!isMainThread) { parentPort.postMessage(job(workerData)); return; }

const full = process.argv[2] === 'full', out = process.argv[3];
const Ls = full ? [8, 16, 32, 64] : [8, 16];
const jobs = [];
const Ts = full ? Array.from({ length: 13 }, (_, i) => 2.24 + 0.005 * i) : [2.24, 2.27, 2.30];
for (const L of Ls) for (const T of Ts) jobs.push({ kind: 'binder', L, T, sweeps: full ? 200000 : 20000, seed: L * 1000 + Math.round(T * 1000) });
const tauLs = full ? [8, 16, 32, 64, 128] : [8, 16];
for (const L of tauLs) {
  jobs.push({ kind: 'tau', method: 'metropolis', L, burn: 20 * L * L, sweeps: full ? Math.max(200000, Math.round(50 * L ** 2.17)) : 50000, seed: L });
  jobs.push({ kind: 'tau', method: 'wolff', L, burn: 2000, sweeps: full ? 200000 : 20000, seed: L + 1 });
}
// Longest jobs first.
const cost = j => j.L * j.L * j.sweeps * (j.kind === 'tau' && j.method === 'metropolis' ? 1 : 1.5);
jobs.sort((a, b) => cost(b) - cost(a));
const t0 = Date.now(), results = [];
let next = 0;
function launch() {
  if (next >= jobs.length) return Promise.resolve();
  const j = jobs[next++];
  return new Promise((res, rej) => {
    const w = new Worker(__filename, { workerData: j });
    w.once('message', r => { results.push(r); res(); }); w.once('error', rej);
  }).then(launch);
}
Promise.all(Array.from({ length: Math.min(os.cpus().length, jobs.length) }, launch)).then(() => {
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const binder = results.filter(r => r.kind === 'binder').sort((a, b) => a.L - b.L || a.T - b.T);
  const tau = results.filter(r => r.kind === 'tau').sort((a, b) => a.L - b.L || a.method.localeCompare(b.method));
  console.log(`Binder cumulant U4 (Wolff); Tc = ${TC.toFixed(5)}`);
  console.log('T      ' + Ls.map(L => ('L=' + L).padStart(16)).join(''));
  for (const T of Ts) console.log(T.toFixed(3) + '  ' + Ls.map(L => { const r = binder.find(b => b.L === L && b.T === T); return (r.U.toFixed(4) + '±' + r.se.toFixed(4)).padStart(16); }).join(''));
  // Crossing of L and 2L: linear interpolation of U(2L) - U(L) between the two grid temperatures where it changes sign.
  // (A straight-line fit over the whole window was my first try: the curves bend, and it missed Tc by 0.005-0.008.)
  const crossings = [];
  for (let a = 0; a + 1 < Ls.length; a++) {
    const d = Ts.map(T => binder.find(b => b.L === Ls[a + 1] && b.T === T).U - binder.find(b => b.L === Ls[a] && b.T === T).U);
    const i = d.findIndex((v, j) => j + 1 < d.length && v > 0 && d[j + 1] <= 0);
    if (i < 0) { console.log(`no crossing for L=${Ls[a]} / ${Ls[a + 1]} in this window`); continue; }
    const Tx = Ts[i] + (Ts[i + 1] - Ts[i]) * d[i] / (d[i] - d[i + 1]);
    crossings.push({ L1: Ls[a], L2: Ls[a + 1], T: +Tx.toFixed(5) });
    console.log(`crossing L=${Ls[a]} / ${Ls[a + 1]}: T = ${Tx.toFixed(4)} (off by ${(Tx - TC).toFixed(4)})`);
  }
  console.log('\nAutocorrelation time at Tc, in sweeps');
  console.log('L      metro tauE   metro tau|m|   wolff tauE   wolff tau|m|   wolff moves/sweep');
  for (const L of tauLs) {
    const m = tau.find(r => r.L === L && r.method === 'metropolis'), w = tau.find(r => r.L === L && r.method === 'wolff');
    console.log(String(L).padEnd(6) + [m.tauE, m.tauM, w.tauE, w.tauM].map(x => x.toFixed(2).padStart(14)).join('') + String(w.k).padStart(14));
  }
  const fitZ = key => tau.length > 2 ? ['metropolis', 'wolff'].map(meth => {
    const pts = tau.filter(r => r.method === meth && r.L >= 16).map(r => [Math.log(r.L), Math.log(r[key])]);
    const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
    let sxy = 0, sxx = 0; for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
    return meth + ' z=' + (sxy / sxx).toFixed(2);
  }).join(', ') : '';
  if (tau.length > 4) console.log(`z from L>=16, tau|m|: ${fitZ('tauM')};  tauE: ${fitZ('tauE')}`);
  console.log(`(${secs} s)`);
  if (out) fs.writeFileSync(out, JSON.stringify({ Tc: TC, Ts, Ls, binder: binder.map(({ L, T, U, se }) => ({ L, T, U: +U.toFixed(5), se: +se.toFixed(5) })), crossings,
    tau: tau.map(({ L, method, tauE, tauM, k }) => ({ L, method, tauE: +tauE.toFixed(3), tauM: +tauM.toFixed(3), k })) }, null, 1) + '\n');
  // quick-mode sanity: U4 rises with L below Tc and falls above it; Wolff decorrelates faster than Metropolis at Tc.
  if (!full) {
    const U = (L, T) => binder.find(b => b.L === L && b.T === T).U;
    const ok = U(16, 2.24) > U(8, 2.24) && U(16, 2.30) < U(8, 2.30) && tau.filter(r => r.method === 'wolff').every(w => w.tauM < tau.find(m => m.method === 'metropolis' && m.L === w.L).tauM);
    console.log(ok ? 'ok   Binder curves cross between 2.24 and 2.30; Wolff beats Metropolis at Tc' : 'FAIL Binder/tau sanity');
    if (!ok) process.exit(1);
  }
});
