// Run a sim page headless: node tools/headless.js projects/tidepool/index.html [ticks] [reportEvery] [query]
// query is the page's URL params, e.g. 'seed=3&world=open' (see the config block in the page).
const fs = require('fs');
const page = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : '';
const m = page.match(/<script>([\s\S]*?)<\/script>/);
let src = m ? m[1] : '';
src = src.replace(/\nloop\(\);\s*$/, '\n');
const el = () => ({ getContext: () => new Proxy({}, { get: () => () => {} }), clientWidth: 1000, clientHeight: 700,
  addEventListener() {}, style: {}, set textContent(v) {}, set onclick(v) {}, set oninput(v) {} });
global.document = { getElementById: el }; global.location = { search: process.argv[5] ? '?' + process.argv[5].replace(/^\?/, '') : '' }; global.addEventListener = () => {}; global.requestAnimationFrame = () => {};
if (!/function step\(/.test(src)) { console.error('Usage: node tools/headless.js <page.html> [ticks] [every]. The page needs an inline <script> defining step().'); process.exit(1); }
const N = +(process.argv[3] || 60000), EVERY = +(process.argv[4] || 10000);
src += `
// own seeded PRNG (when ?seed is set), so 'div' repeats run to run without touching the sim's random stream
const divRnd = Q.has('seed') ? mulberry32(num('seed', 1) * 31337 + 1) : Math.random;
// mean brain-weight distance between creatures in different pools / within the same pool (1 = well mixed)
function divergence(pools) {
  const d = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
  const pick = a => a[(divRnd() * a.length) | 0];
  const live = pools.filter(p => p.length > 1);
  if (live.length < 2) return NaN;
  let wi = 0, bt = 0;
  for (let k = 0; k < 400; k++) {
    const p = pick(live); wi += d(pick(p).g.w, pick(p).g.w);
    const a = pick(live); let b; do b = pick(live); while (b === a); bt += d(pick(a).g.w, pick(b).g.w);
  }
  return bt / wi;
}
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
let occIn = 0, occN = 0; let hIn = 0, hN = 0; const HUNT_R = 80;   // the same small residents, counted only while a hunter is near   // small residents inside kelp / all small residents, summed over samples every 100 ticks
// Chases (kelp runs only): an encounter starts when a hunter (meat-eater, gut < 0.85, too big to enter kelp) comes within
// CH_ON px of a small resident it could eat, with the prey outside kelp. It ends as: 'kill' (that hunter ate it), 'eaten'
// (something else ate it first), 'kelp' (prey got into kelp, where it's safe), 'open' (prey got more than CH_OFF px away
// outside kelp), or 'lost' (prey starved or aged out, the hunter died, or 1000 ticks passed). Counts are per report window.
const CH_ON = 60, CH_OFF = 120, chase = new Map(), CHK = ['kill', 'eaten', 'kelp', 'open', 'lost'];
const chOut = Object.fromEntries(CHK.map(k => [k, 0])), chDur = Object.fromEntries(CHK.map(k => [k, 0]));
let chStart = 0;
function trackChases(t) {
  const alive = c => c.energy > 0 && c.age <= 6000;
  for (const [key, e] of chase) {
    const { h, p } = e; let r = null;
    if (!alive(p)) r = p.eatenBy === h ? 'kill' : p.eatenBy ? 'eaten' : 'lost';
    else if (!alive(h) || t - e.t0 > 1000) r = 'lost';
    else if (p.inKelp) r = 'kelp';
    else { const dx = wrapD(h.x - p.x, W), dy = wrapD(h.y - p.y, H); if (dx * dx + dy * dy > CH_OFF * CH_OFF) r = 'open'; }
    if (r) { chOut[r]++; chDur[r] += t - e.t0; chase.delete(key); }
  }
  const hunters = creatures.filter(c => c.g.gut < 0.85 && tooBigForKelp(c.g));
  if (!hunters.length) return;
  const prey = creatures.filter(c => !c.inKelp && !tooBigForKelp(c.g) && !invaderLineages.has(c.lineage));
  for (const h of hunters) for (const p of prey) {
    if (p.g.size * 1.25 >= h.g.size) continue;   // PREY_RATIO in step(): too big for this hunter to eat
    const dx = wrapD(h.x - p.x, W), dy = wrapD(h.y - p.y, H);
    if (dx * dx + dy * dy >= CH_ON * CH_ON) continue;
    if (!h.chId) h.chId = ++chId; if (!p.chId) p.chId = ++chId;
    const key = h.chId * 1e7 + p.chId;
    if (!chase.has(key)) { chase.set(key, { h, p, t0: t }); chStart++; }
  }
}
let chId = 0;
for (let t = 1; t <= ${N}; t++) { step();
  if (typeof kelp !== 'undefined' && kelp.length) trackChases(t);
  if (t % 100 === 0 && typeof kelp !== 'undefined' && kelp.length)
    { const hunters = creatures.filter(c => c.g.gut < 0.85 && tooBigForKelp(c.g));
      for (const c of creatures) if (!invaderLineages.has(c.lineage) && !tooBigForKelp(c.g)) {
        occN++; if (c.inKelp) occIn++;
        // hunted = a big meat-eater (one that can't follow into kelp) within HUNT_R px
        const near = hunters.some(h => { const dx = wrapD(h.x - c.x, W), dy = wrapD(h.y - c.y, H); return dx * dx + dy * dy < HUNT_R * HUNT_R; });
        if (near) { hN++; if (c.inKelp) hIn++; }
      } }
  if (t % ${EVERY} === 0) {
  const sz = creatures.map(c => c.g.size), gut = creatures.map(c => c.g.gut);
  const carn = creatures.filter(c => c.g.gut < 0.85).length, herb = creatures.filter(c => c.g.gut > 1.15).length;
  console.log(String(t).padStart(6), 'pop', String(creatures.length).padStart(4), 'food', String(food.length).padStart(4),
    'gen', Math.max(...creatures.map(c => c.gen)),
    '| size p10/50/90', q(sz,.1).toFixed(1), q(sz,.5).toFixed(1), q(sz,.9).toFixed(1),
    '| herb/omni/carn', herb, creatures.length - herb - carn, carn,
    '| kills', creatures.reduce((s, c) => s + (c.kills || 0), 0));
  if (typeof zones !== 'undefined' && zones.length > 1) {
    const pools = zones.map((_, i) => creatures.filter(c => zoneOf(c.x) === i));
    console.log('       pools', pools.map((p, i) => {
      if (!p.length) return i + ': empty';
      const m = k => q(p.map(c => c.g[k]), .5);
      return i + ': pop ' + p.length + ' size ' + m('size').toFixed(1) + ' sense ' + m('sense').toFixed(0) + ' gut ' + m('gut').toFixed(2) + ' lin ' + new Set(p.map(c => c.lineage)).size;
    }).join(' | '), '| migrations', migrations, '| div', divergence(pools).toFixed(2));
  }
  if (typeof kelp !== 'undefined' && kelp.length) {
    const res = creatures.filter(c => !invaderLineages.has(c.lineage)), hid = res.filter(c => c.inKelp).length;
    const area = kelp.reduce((s, k) => s + Math.PI * k.r * k.r, 0) / (W * H);
    console.log('       kelp', kelp.length, 'patches (' + (area * 100).toFixed(1) + '% of water) | residents inside', hid + '/' + res.length,
      '| residents small enough to enter', res.filter(c => !tooBigForKelp(c.g)).length,
      ...(() => { const sm = res.filter(c => !tooBigForKelp(c.g)), si = sm.filter(c => c.inKelp).length;   // occupancy: 1 = kelp used only as often as its area predicts
        return sm.length ? ['(' + si + ' inside) | occupancy now', (si / sm.length / area).toFixed(2) + 'x, window mean', occN ? (occIn / occN / area).toFixed(2) + 'x' : '-'] : []; })(),
      '| hunted', hN ? (hIn / hN / area).toFixed(2) + 'x (n ' + hN + ')' : '-',
      '| plants in kelp', (food.length ? food.filter(f => inKelp(f.x, f.y)).length / food.length * 100 : 0).toFixed(1) + '%');
    const chN = CHK.reduce((n, k) => n + chOut[k], 0), md = k => chOut[k] ? (chDur[k] / chOut[k]).toFixed(0) : '-';
    console.log('       chases', chN, '(started ' + chStart + ') |', CHK.map(k => k + ' ' + chOut[k]).join(' '),
      ...(chN ? ['| mean ticks', CHK.slice(0, 4).map(md).join('/')] : []));
    for (const k of CHK) chOut[k] = chDur[k] = 0; chStart = 0;
    occIn = occN = hIn = hN = 0;
  }
  if (typeof invaderLineages !== 'undefined' && invaderLineages.size) {
    const inv = creatures.filter(c => invaderLineages.has(c.lineage));
    console.log('       invaders alive', inv.length, 'max gen', inv.length ? Math.max(...inv.map(c => c.gen)) : '-',
      inv.length ? '| size ' + q(inv.map(c => c.g.size), .5).toFixed(1) + ' gut ' + q(inv.map(c => c.g.gut), .5).toFixed(2) + ' kills ' + inv.reduce((s, c) => s + c.kills, 0) + ' carn ' + inv.filter(c => c.g.gut < 0.85).length : '',
      '| lineages released', invaderLineages.size);
    if (typeof founderLog !== 'undefined' && founderLog.length) {
      const fa = founderLog.map(f => f.age), fk = founderLog.map(f => f.kills);
      console.log('       founders dead', founderLog.length, '| age p50', q(fa, .5), '| kills p50/max', q(fk, .5) + '/' + Math.max(...fk),
        '| kills per 1k ticks alive', (fk.reduce((a, b) => a + b, 0) / fa.reduce((a, b) => a + b, 0) * 1000).toFixed(1));
    }
  }
  if (t === ${N} && typeof PI_ !== 'undefined' && cfg.psense) {
    // brain probe: a hunter at closeness 0.7 on the left, then the right, against a fixed neutral input. Turning away
    // means +turn for a hunter on the left and -turn on the right, so flee = dL - dR (> 0 flees). With ?psense=2 the
    // inputs are always 0 in the sim, so their weights only drift: that's the no-selection baseline.
    const sm = creatures.filter(c => !tooBigForKelp(c.g) && !invaderLineages.has(c.lineage)), o2 = new Float32Array(NO);
    const turn = (g, k) => { const x = new Float32Array(NI); x[0] = x[1] = 0.25; x[2] = 0.2; x[6] = 0.2; x[7] = 0.5; x[8] = 1; if (k >= 0) x[k] = 0.7; think(g.w, x, o2); return o2[0]; };
    let fl = 0, pos = 0;
    for (const c of sm) { const b = turn(c.g, -1), f = (turn(c.g, PI_) - b) - (turn(c.g, PI_ + 1) - b); fl += f; if (f > 0) pos++; }
    console.log('       hunter probe: small residents', sm.length, '| flee index', sm.length ? (fl / sm.length).toFixed(3) : '-', '| fleeing', pos + '/' + sm.length);
  }
  if (t === ${N} && typeof trainLog !== 'undefined' && trainLog)
    console.log('       arena: best kills/trial by generation', trainLog.best.filter((_, i) => i % 5 === 0 || i === trainLog.best.length - 1).join(' '), '| random brain', trainLog.baseline);
}}`;
new Function(src)();
