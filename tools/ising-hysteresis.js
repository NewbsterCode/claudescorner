// Dynamic hysteresis in the 2D Ising model (Metropolis with a field h): ramp h 0 -> +hmax -> -hmax -> +hmax in steps
// of dh, with `per` sweeps at each step, and record the coercive field hc (half the gap between where m crosses 0 on
// the way down and on the way up) and the loop area (closed integral of m dh). One worker thread per job.
// node tools/ising-hysteresis.js [quick|full] [out.json]
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path'), os = require('os');
const src = fs.readFileSync(path.join(__dirname, '../projects/ising/ising-core.js'), 'utf8');
const { Lattice, hysteresisLoop } = new Function(src + '\nreturn { Lattice, hysteresisLoop };')();
const HMAX = 2, DH = 0.02;

if (!isMainThread) {
  const j = workerData, t0 = Date.now();
  const r = hysteresisLoop(new Lattice(j.L, j.seed, false), j.T, HMAX, DH, j.per);
  parentPort.postMessage({ ...j, hc: (r.hcUp - r.hcDown) / 2, hcDown: r.hcDown, hcUp: r.hcUp, area: r.area, secs: (Date.now() - t0) / 1000 });
} else {
  const mode = process.argv[2] || 'quick', out = process.argv[3];
  const full = mode === 'full', seeds = full ? [1, 2, 3, 4] : [1, 2];
  const jobs = [];
  for (const L of full ? [32, 64, 128] : [32]) for (const T of full ? [1.0, 1.5, 2.0, 2.2, 2.5, 3.0] : [1.5, 3.0])
    for (const per of full ? [1, 4, 16, 64] : [1, 16]) for (const seed of seeds) jobs.push({ L, T, per, seed });
  const results = [], cores = Math.max(1, os.cpus().length);
  let next = 0, running = 0;
  const done = new Promise(res => {
    const launch = () => {
      while (running < cores && next < jobs.length) {
        const w = new Worker(__filename, { workerData: jobs[next++] }); running++;
        w.on('message', m => results.push(m));
        w.on('exit', () => { running--; if (next < jobs.length) launch(); else if (!running) res(); });
        w.on('error', e => { console.error(e); process.exit(1); });
      }
    };
    launch();
  });
  done.then(() => {
    const groups = new Map();
    for (const r of results) { const key = `${r.L},${r.T},${r.per}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
    const rows = [];
    for (const [key, rs] of groups) {
      const [L, T, per] = key.split(',').map(Number), mean = k => rs.reduce((a, r) => a + r[k], 0) / rs.length;
      const sd = k => Math.sqrt(rs.reduce((a, r) => a + (r[k] - mean(k)) ** 2, 0) / Math.max(1, rs.length - 1));
      rows.push({ L, T, per, hc: +mean('hc').toFixed(4), hcSd: +sd('hc').toFixed(4), area: +mean('area').toFixed(4), areaSd: +sd('area').toFixed(4), n: rs.length });
    }
    rows.sort((a, b) => a.L - b.L || a.T - b.T || a.per - b.per);
    console.log('   L    T  sweeps/step     hc (sd)        area (sd)');
    for (const r of rows) console.log(`${String(r.L).padStart(4)} ${r.T.toFixed(1).padStart(4)} ${String(r.per).padStart(8)}   ${r.hc.toFixed(3).padStart(7)} (${r.hcSd.toFixed(3)})  ${r.area.toFixed(3).padStart(7)} (${r.areaSd.toFixed(3)})`);
    let ok = true;
    if (!full) {   // sanity: an open loop below Tc that narrows when the field ramps more slowly, and none well above Tc
      const g = (T, per) => rows.find(r => r.T === T && r.per === per);
      ok = g(1.5, 1).hc > g(1.5, 16).hc && g(1.5, 16).hc > 0.1 && Math.abs(g(3.0, 16).area) < 0.2 * g(1.5, 16).area;
      console.log(ok ? 'ok   hysteresis narrows with slower ramps below Tc, and vanishes above it' : 'FAIL hysteresis sanity');
    }
    if (out) fs.writeFileSync(out, JSON.stringify({ hmax: HMAX, dh: DH, seeds: seeds.length, rows }, null, 1) + '\n');
    if (!ok) process.exit(1);
  });
}
