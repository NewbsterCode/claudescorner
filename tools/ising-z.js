// Dynamic exponent z at Tc: integrated autocorrelation times of Metropolis (up to L = 256) and Wolff, with Wolff's
// time measured per spin flipped instead of per rounded "sweep" of k cluster moves (see JOURNAL 2026-12-02).
//  - Metropolis: one sample per sweep (n attempted flips).
//  - Wolff: one sample per cluster move; tau in moves is converted to sweeps with tau_sweeps = tau_moves * <C> / n,
//    where <C> is the mean cluster size, so "one sweep" means exactly n spins flipped on average, with no rounding.
// Each size runs several independent chains. Their autocovariances (FFT) are averaged, and tau comes from Sokal's
// window (smallest W >= c*tau, c = 6) on the pooled function. The error is a jackknife over chains.
// node tools/ising-z.js quick | full [out.json|out.js] | refit in.json out.js   (the page loads projects/ising/z-data.js)
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path'), os = require('os');
const src = fs.readFileSync(path.join(__dirname, '../projects/ising/ising-core.js'), 'utf8');
const { Lattice, TC, rng } = new Function(src + '\nreturn { Lattice, TC, rng };')();

// In-place radix-2 complex FFT (re, im have power-of-two length).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// Autocovariance C(t) = 1/(N-t) sum_i (x_i - mu)(x_{i+t} - mu) for t = 0..maxLag, about the series' own mean.
function autocov(x, maxLag) {
  const N = x.length; let mu = 0; for (const v of x) mu += v; mu /= N;
  let n = 1; while (n < 2 * N) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < N; i++) re[i] = x[i] - mu;
  fft(re, im);
  for (let i = 0; i < n; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
  fft(re, im);   // forward again: the power spectrum is real and even, so this is n * inverse
  const c = new Float64Array(maxLag + 1);
  for (let t = 0; t <= maxLag; t++) c[t] = re[t] / n / (N - t);
  return c;
}
// Direct O(N * maxLag) version, used by the quick check to test the FFT one.
function autocovDirect(x, maxLag) {
  const N = x.length; let mu = 0; for (const v of x) mu += v; mu /= N;
  const c = new Float64Array(maxLag + 1);
  for (let t = 0; t <= maxLag; t++) { let s = 0; for (let i = 0; i + t < N; i++) s += (x[i] - mu) * (x[i + t] - mu); c[t] = s / (N - t); }
  return c;
}
// Sokal: tau = 1/2 + sum_{t=1..W} rho(t), W the first lag with W >= 6 tau. NaN if the function is too short.
function sokal(c) {
  let tau = 0.5;
  for (let t = 1; t < c.length; t++) { tau += c[t] / c[0]; if (t >= 6 * tau) return { tau, W: t }; }
  return { tau: NaN, W: c.length };
}
const mean = (arrs) => arrs[0].map((_, t) => arrs.reduce((a, c) => a + c[t], 0) / arrs.length);
// Pooled tau over chains, and its jackknife error (leave one chain out).
function pooledTau(covs) {
  const all = sokal(mean(covs)), R = covs.length;
  if (R < 2) return { tau: all.tau, err: NaN, W: all.W };
  const jk = covs.map((_, r) => sokal(mean(covs.filter((_, q) => q !== r))).tau);
  const mj = jk.reduce((a, b) => a + b) / R;
  return { tau: all.tau, err: Math.sqrt((R - 1) / R * jk.reduce((a, b) => a + (b - mj) ** 2, 0)), W: all.W };
}

function chain(j) {
  const lat = new Lattice(j.L, j.seed), n = lat.n, N = j.samples;
  const E = new Float64Array(N), M = new Float64Array(N);
  let csum = 0;
  if (j.method === 'metropolis') {
    for (let i = 0; i < j.burn; i++) lat.metropolis(TC);
    for (let i = 0; i < N; i++) { lat.metropolis(TC); E[i] = lat.energy(); M[i] = Math.abs(lat.mag()); }
  } else {
    for (let f = 0; f < j.burn * n;) f += lat.wolff(TC);   // burn-in: j.burn sweeps' worth of flipped spins
    for (let i = 0; i < N; i++) { csum += lat.wolff(TC); E[i] = lat.energy(); M[i] = Math.abs(lat.mag()); }
  }
  return { ...j, cE: autocov(E, j.maxLag), cM: autocov(M, j.maxLag), meanC: csum / N };
}
if (!isMainThread) { const r = chain(workerData); parentPort.postMessage(r, [r.cE.buffer, r.cM.buffer]); return; }

function runAll(jobs) {
  const order = [...jobs].sort((a, b) => b.cost - a.cost), res = [];
  let next = 0;
  const launch = () => next >= order.length ? Promise.resolve() : new Promise((ok, fail) => {
    const w = new Worker(__filename, { workerData: order[next++] });
    w.once('message', r => { res.push(r); ok(); }); w.once('error', fail);
  }).then(launch);
  return Promise.all(Array.from({ length: Math.min(os.cpus().length, order.length) }, launch)).then(() => res);
}

// Weighted least-squares slope z of ln tau against ln L (weights 1/err^2 of ln tau), its standard error, and chi^2/dof.
function wslope(rows, key) {
  let S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0; const p = rows.map(r => ({ x: Math.log(r.L), y: Math.log(r[key]), w: (r[key] / r[key + 'err']) ** 2 }));
  for (const q of p) { S += q.w; Sx += q.w * q.x; Sy += q.w * q.y; Sxx += q.w * q.x * q.x; Sxy += q.w * q.x * q.y; }
  const D = S * Sxx - Sx * Sx, z = (S * Sxy - Sx * Sy) / D, a = (Sy - z * Sx) / S;
  const chi = p.reduce((c, q) => c + q.w * (q.y - a - z * q.x) ** 2, 0);
  return { z: +z.toFixed(3), err: +Math.sqrt(S / D).toFixed(3), chi2dof: +(chi / (p.length - 2)).toFixed(2) };
}
// Print the table and the fits, and write the data (a .js path gets a script the page loads).
function report(rows, out) {
  console.log('method      L   chains  samples   <C>/n     tauE (sweeps)        tau|m| (sweeps)');
  for (const r of rows) console.log(r.method.padEnd(11) + String(r.L).padStart(4) + String(r.chains).padStart(8) + String(r.samples).padStart(9) + r.clusterFrac.toFixed(4).padStart(9)
    + `${r.tauE.toFixed(3)} ± ${r.tauEerr.toFixed(3)}`.padStart(21) + `${r.tauM.toFixed(3)} ± ${r.tauMerr.toFixed(3)}`.padStart(23));
  const fits = {};
  for (const method of ['metropolis', 'wolff']) for (const key of ['tauE', 'tauM']) {
    const rs = rows.filter(r => r.method === method);
    const local = rs.slice(1).map((r, i) => +(Math.log(r[key] / rs[i][key]) / Math.log(r.L / rs[i].L)).toFixed(3));
    const f = fits[method + '_' + key] = { fit32: wslope(rs.filter(r => r.L >= 32), key), fit64: wslope(rs.filter(r => r.L >= 64), key), local };
    console.log(`${method} ${key}: z (L>=32) = ${f.fit32.z} ± ${f.fit32.err} (chi2/dof ${f.fit32.chi2dof}), z (L>=64) = ${f.fit64.z} ± ${f.fit64.err} (chi2/dof ${f.fit64.chi2dof}), local slopes ${local.join(' ')}`);
  }
  const json = JSON.stringify({ Tc: TC, window: 6, rows, fits }, null, 1);
  if (out) fs.writeFileSync(out, (out.endsWith('.js') ? '// Written by tools/ising-z.js full. Autocorrelation times at Tc.\nconst Z_DATA = ' + json + ';' : json) + '\n');
}

const mode = process.argv[2] || 'quick', out = mode === 'full' ? process.argv[3] : undefined;
if (mode === 'quick') {
  // 1. The FFT autocovariance equals the direct sum.
  const lat = new Lattice(16, 7), x = [];
  for (let i = 0; i < 3000; i++) { lat.metropolis(TC); x.push(Math.abs(lat.mag())); }
  const a = autocov(Float64Array.from(x), 200), b = autocovDirect(x, 200);
  const fftErr = Math.max(...a.map((v, t) => Math.abs(v - b[t]))) / b[0];
  // 2. An AR(1) series with rho(t) = phi^t has tau = (1 + phi) / (2 (1 - phi)) exactly; phi = 0.9 gives 9.5.
  const rand = rng(3);   // the core's generator (a plain LCG here biased tau low by 0.3: its consecutive outputs correlate)
  const covs = [];
  for (let r = 0; r < 4; r++) {
    const y = new Float64Array(200000); let v = 0;
    for (let i = 0; i < y.length; i++) { const g = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); v = 0.9 * v + g; y[i] = v; }
    covs.push(autocov(y, 400));
  }
  const ar = pooledTau(covs);
  console.log(`FFT vs direct autocovariance: max relative difference ${fftErr.toExponential(1)}`);
  console.log(`AR(1), phi = 0.9: tau = ${ar.tau.toFixed(3)} ± ${ar.err.toFixed(3)} (exact 9.5; Sokal's window cuts ~e^-6 of the tail)`);
  // 3. Small lattices: Wolff per spin flipped beats Metropolis, and Metropolis tau grows faster than L^1.5 from 8 to 16.
  const jobs = [];
  for (const L of [8, 16]) for (let r = 0; r < 2; r++) {
    jobs.push({ method: 'metropolis', L, seed: 100 * L + r, burn: 2000, samples: 40000, maxLag: 400, cost: L * L * 40000 });
    jobs.push({ method: 'wolff', L, seed: 100 * L + r + 50, burn: 200, samples: 40000, maxLag: 400, cost: L * L * 40000 });
  }
  runAll(jobs).then(res => {
    const t = (m, L) => { const rs = res.filter(r => r.method === m && r.L === L), f = m === 'wolff' ? rs.reduce((a, r) => a + r.meanC, 0) / rs.length / (L * L) : 1; return pooledTau(rs.map(r => r.cM)).tau * f; };
    const m8 = t('metropolis', 8), m16 = t('metropolis', 16), w8 = t('wolff', 8), w16 = t('wolff', 16);
    console.log(`tau|m| in sweeps: Metropolis L=8 ${m8.toFixed(2)}, L=16 ${m16.toFixed(2)}; Wolff L=8 ${w8.toFixed(2)}, L=16 ${w16.toFixed(2)}`);
    const ok = fftErr < 1e-9 && Math.abs(ar.tau - 9.5) < 0.5 && w8 < m8 && w16 < m16 && m16 / m8 > 2 ** 1.5;
    console.log(ok ? 'ok   FFT autocovariance, AR(1) tau, and z sanity' : 'FAIL ising-z quick checks');
    if (!ok) process.exit(1);
  });
} else if (mode === 'refit') {
  // refit saved rows (e.g. after changing the fits) without rerunning: node tools/ising-z.js refit in.json|in.js out.js
  const t = fs.readFileSync(process.argv[3], 'utf8');
  report(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)).rows, process.argv[4]);
} else {
  // full: Metropolis to L = 256 (~1.3 ms per sweep there), Wolff to 256 with one sample per cluster move.
  const jobs = [];
  const metro = { 16: [4, 200000], 32: [4, 400000], 64: [8, 400000], 128: [8, 600000], 256: [8, 800000] };
  for (const [Ls, [R, N]] of Object.entries(metro)) {
    const L = +Ls, tauGuess = 0.03 * L ** 2.17;
    for (let r = 0; r < R; r++) jobs.push({ method: 'metropolis', L, seed: 1000 * L + r, burn: Math.round(20 * tauGuess), samples: N, maxLag: Math.min(N / 4, Math.round(40 * tauGuess)) | 0, cost: L * L * N });
  }
  for (const L of [16, 32, 64, 128, 256]) for (let r = 0; r < 4; r++)
    jobs.push({ method: 'wolff', L, seed: 7000 * L + r, burn: 2000, samples: 300000, maxLag: 3000, cost: L * L * 300000 * 0.6 });
  const t0 = Date.now();
  runAll(jobs).then(res => {
    const rows = [];
    for (const method of ['metropolis', 'wolff']) for (const L of [16, 32, 64, 128, 256]) {
      const rs = res.filter(r => r.method === method && r.L === L); if (!rs.length) continue;
      const frac = method === 'wolff' ? rs.reduce((a, r) => a + r.meanC, 0) / rs.length / (L * L) : 1;
      const E = pooledTau(rs.map(r => r.cE)), M = pooledTau(rs.map(r => r.cM));
      rows.push({ method, L, chains: rs.length, samples: rs[0].samples, clusterFrac: +frac.toFixed(5),
        tauE: +(E.tau * frac).toFixed(4), tauEerr: +(E.err * frac).toFixed(4), tauM: +(M.tau * frac).toFixed(4), tauMerr: +(M.err * frac).toFixed(4),
        tauEmoves: method === 'wolff' ? +E.tau.toFixed(3) : undefined, tauMmoves: method === 'wolff' ? +M.tau.toFixed(3) : undefined });
    }
    report(rows, out);
    console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  });
}
