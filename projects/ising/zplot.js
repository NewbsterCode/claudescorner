// Critical slowing down: autocorrelation time at Tc against grid size, log-log, from Z_DATA (z-data.js, written by
// tools/ising-z.js full). Filled dots are tau of |m|, rings tau of the energy; each series is labelled with its slope z from L >= 64.
"use strict";
function drawZPlot(cv) {
  if (typeof Z_DATA === 'undefined') return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ml = 34, mr = 64, top = 8, bot = H - 30, rows = Z_DATA.rows;
  const Ls = [...new Set(rows.map(r => r.L))], x0 = Math.log2(Ls[0]), x1 = Math.log2(Ls[Ls.length - 1]);
  const y0 = -0.5, y1 = 4.5;   // log10 tau from ~0.3 to ~30000 sweeps
  const X = L => ml + (Math.log2(L) - x0) / (x1 - x0) * (W - ml - mr), Y = t => bot - (Math.log10(t) - y0) / (y1 - y0) * (bot - top);
  g.font = '10px system-ui, sans-serif'; g.strokeStyle = '#1e2b42'; g.fillStyle = '#7f8fa8'; g.lineWidth = 1;
  g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let p = 0; p <= 4; p++) { const y = Y(10 ** p); g.beginPath(); g.moveTo(ml, y); g.lineTo(W - mr, y); g.stroke(); g.fillText(p < 3 ? String(10 ** p) : '1e' + p, ml - 4, y); }
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (const L of Ls) g.fillText(L, X(L), bot + 4);
  g.fillText('grid size L (log scale)', (ml + W - mr) / 2, bot + 16);
  const series = [['metropolis', 'tauM', '#e8a35c', true, '|m|'], ['metropolis', 'tauE', '#e8a35c', false, 'E'],
                  ['wolff', 'tauE', '#5ec8b8', false, 'E'], ['wolff', 'tauM', '#5ec8b8', true, '|m|']];
  const labels = [];
  for (const [m, key, col, fill, name] of series) {
    const pts = rows.filter(r => r.method === m), z = Z_DATA.fits[m + '_' + key].fit64.z;   // fit over L >= 64
    g.strokeStyle = col; g.fillStyle = col; g.globalAlpha = 0.5; g.beginPath();
    pts.forEach((r, i) => i ? g.lineTo(X(r.L), Y(r[key])) : g.moveTo(X(r.L), Y(r[key]))); g.stroke(); g.globalAlpha = 1;
    for (const r of pts) {
      const e = r[key + 'err'];
      if (e > 0) { g.beginPath(); g.moveTo(X(r.L), Y(Math.max(r[key] - e, 1e-3))); g.lineTo(X(r.L), Y(r[key] + e)); g.stroke(); }
      g.beginPath(); g.arc(X(r.L), Y(r[key]), 3, 0, 2 * Math.PI); fill ? g.fill() : (g.fillStyle = '#0d1626', g.fill(), g.fillStyle = col, g.stroke());
    }
    const last = pts[pts.length - 1];
    labels.push({ y: Y(last[key]), col, txt: `${name} z≈${z.toFixed(2)}` });
  }
  // Direct labels at the right end, nudged apart so they don't overlap.
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 12);
  g.textAlign = 'left'; g.textBaseline = 'middle';
  for (const l of labels) { g.fillStyle = l.col; g.fillText(l.txt, W - mr + 6, Math.min(l.y, bot)); }
}
