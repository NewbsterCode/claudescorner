// Weyl's law panel: the mode count N(λ) for a clamped and a free rim (left), and what is left after the area and
// perimeter terms are taken off (right), which should hover around the corner term C = 5/12.
// Needs drum-core.js, weyl.js and weyl-data.js (eigenvalues computed offline by tools/drums-weyl.js).
"use strict";
function WeylView(opts) {
  const { count, rem, info, tiles } = opts, data = WEYL_DATA, Ar = data.area, P = data.perimeter, C = cornerTerm(tiles);
  const S = [{ name: 'clamped', ev: data.dirichlet, rim: -1, col: '#e8a35c' }, { name: 'free', ev: data.neumann, rim: 1, col: '#5ec8b8' }];
  const L = Math.min(S[0].ev[S[0].ev.length - 1], S[1].ev[S[1].ev.length - 1]);   // both lists are complete up to here
  const N = (s, l) => { let k = 0; while (k < s.ev.length && s.ev[k] <= l) k++; return k; };
  let hover = null;

  function setup(cv) {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    g.font = '11px system-ui'; g.lineJoin = 'round';
    return { g, W, H, x0: 34, x1: W - 10, y0: H - 22, y1: 20 };
  }
  function axes(f, ymin, ymax, title, yticks) {
    const { g, x0, x1, y0, y1 } = f, X = l => x0 + (x1 - x0) * l / L, Y = v => y0 - (y0 - y1) * (v - ymin) / (ymax - ymin);
    g.strokeStyle = '#1e2b42'; g.lineWidth = 1; g.fillStyle = '#7f8fa8'; g.textAlign = 'right';
    for (const v of yticks) { g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); g.fillText(String(v), x0 - 4, Y(v) + 4); }
    g.textAlign = 'center';
    for (let l = 0; l <= L; l += 20) g.fillText(String(l), X(l), y0 + 14);
    g.textAlign = 'left'; g.fillText(title, x0, 12);
    return { X, Y };
  }
  function stairs(g, X, Y, s, val, faint) {   // step plot of val(λ) for one series, sampled densely so jumps are vertical
    g.strokeStyle = s.col; g.lineWidth = faint ? 1 : 2; g.globalAlpha = faint ? 0.4 : 1; g.beginPath();
    const pts = [0, ...s.ev.filter(l => l < L), L];
    pts.forEach((l, i) => {
      if (i === 0) { g.moveTo(X(0), Y(val(0, 0))); return; }
      const prev = pts[i - 1], steps = Math.max(2, Math.ceil((X(l) - X(prev)) / 3));
      for (let j = 1; j <= steps; j++) { const t = prev + (l - prev) * j / steps; g.lineTo(X(t), Y(val(t, N(s, prev)))); }
      if (i < pts.length - 1) g.lineTo(X(l), Y(val(l, N(s, l))));
    });
    g.stroke(); g.globalAlpha = 1;
  }
  function runningMean(g, X, Y, s) {   // mean of the remainder from 0 up to λ: this is what should settle on C
    let sum = 0; const M = 400;
    g.strokeStyle = s.col; g.lineWidth = 2.5; g.beginPath();
    for (let i = 1; i <= M; i++) {
      const l = L * (i - 0.5) / M; sum += N(s, l) - weylCount(l, Ar, P, 0, s.rim);
      const x = X(L * i / M), y = Y(sum / i);
      if (i > 8) i === 9 ? g.moveTo(x, y) : g.lineTo(x, y);   // skip the first few, which are just noise
    }
    g.stroke();
  }
  function draw() {
    // Left: N(λ) with the full three-term Weyl curves dashed, and Aλ/4π alone in grey.
    let f = setup(count), top = Math.ceil(N(S[1], L) / 20) * 20;
    let { X, Y } = axes(f, 0, top, 'N(λ): how many notes lie below λ', [0, 20, 40, 60, 80, 100].filter(v => v <= top));
    const g = f.g, curve = (fn, col, dash) => { g.strokeStyle = col; g.setLineDash(dash); g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 200; i++) { const l = L * i / 200; i ? g.lineTo(X(l), Y(fn(l))) : g.moveTo(X(l), Y(fn(l))); } g.stroke(); g.setLineDash([]); };
    curve(l => Ar * l / (4 * Math.PI), '#7f8fa8', [2, 3]);
    for (const s of S) { curve(l => weylCount(l, Ar, P, C, s.rim), s.col, [5, 4]); stairs(g, X, Y, s, (l, k) => k); }
    g.textAlign = 'right'; g.fillStyle = '#d8e2f0';
    for (const s of S) g.fillText(s.name, X(L) - 4, Y(N(s, L)) + (s.rim < 0 ? 14 : -6));
    g.fillStyle = '#7f8fa8'; g.fillText('Aλ/4π', X(L) - 4, Y(Ar * L / (4 * Math.PI)) + 4);
    crosshair(f, X, Y, (s, l) => N(s, l), 0);
    // Right: N(λ) − (Aλ/4π ∓ P√λ/4π), its running mean, and the corner prediction C.
    f = setup(rem);
    ({ X, Y } = axes(f, -4, 5, 'N(λ) minus the area and rim terms', [-4, -2, 0, 2, 4]));
    const h = f.g, Cy = Y(C);
    for (const s of S) stairs(h, X, Y, s, (l, k) => k - weylCount(l, Ar, P, 0, s.rim), true);
    for (const s of S) runningMean(h, X, Y, s);
    h.strokeStyle = '#d8e2f0'; h.setLineDash([5, 4]); h.lineWidth = 1.5; h.beginPath(); h.moveTo(X(0), Cy); h.lineTo(X(L), Cy); h.stroke(); h.setLineDash([]);
    h.textAlign = 'right'; h.fillStyle = 'rgba(13,22,38,0.85)'; h.fillRect(X(L) - 214, Y(-2.9), 212, 30);
    h.fillStyle = '#d8e2f0'; h.fillText('dashed: corner prediction C = 5/12', X(L) - 6, Y(-2.9) + 12);
    h.fillText('thick: running mean, thin: raw', X(L) - 6, Y(-2.9) + 26);
    crosshair(f, X, Y, (s, l) => N(s, l) - weylCount(l, Ar, P, 0, s.rim), 2);
    info.innerHTML = S.map(s => `${s.name}: mean ${meanRemainder(s.ev.filter(l => l <= L), Ar, P, s.rim).toFixed(3)}`).join(', ') + ` (prediction ${C.toFixed(3)}).`;
  }
  function crosshair(f, X, Y, val, dec) {
    if (hover === null) return;
    const { g, y0, y1 } = f, x = X(hover);
    g.strokeStyle = 'rgba(216,226,240,0.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
    const lines = [`λ = ${hover.toFixed(1)}`, ...S.map(s => `${s.name}: ${val(s, hover).toFixed(dec)}`)];
    const w = 120, bx = x + w + 12 > f.x1 ? x - w - 8 : x + 8;
    g.fillStyle = 'rgba(18,28,46,0.92)'; g.fillRect(bx, y1 + 4, w, 50);
    g.textAlign = 'left';
    lines.forEach((t, i) => {
      if (i) { g.fillStyle = S[i - 1].col; g.fillRect(bx + 6, y1 + 8 + i * 14, 8, 8); }
      g.fillStyle = '#d8e2f0'; g.fillText(t, bx + (i ? 18 : 6), y1 + 16 + i * 14);
    });
  }
  for (const cv of [count, rem]) {
    cv.addEventListener('pointermove', ev => { const r = cv.getBoundingClientRect(), x = ev.clientX - r.left; hover = Math.max(0, Math.min(L, (x - 34) / (r.width - 44) * L)); draw(); });
    cv.addEventListener('pointerleave', () => { hover = null; draw(); });
  }
  window.addEventListener('resize', draw);
  draw();
  return { draw };
}
