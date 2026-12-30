// The transplantation panel: cut a mode of drum A into its 7 triangles, fly a signed sum of three of them into
// each triangle of drum B, and compare what gets built with B's own mode. Needs drum-core.js and transplant.js.
"use strict";
function TransplantView(opts) {
  const { canvas, info, matrix, drums, color } = opts, n = () => drums[0].mesh.n;
  const pair = [drums[0].tiles, drums[1].tiles], pairPerms = opts.perms;
  let T = null, rimSign = [-1, -1], src = null, dirty = true, lastW = 0, built = new Set(), queue = [], cur = null, mode = 0, stats = null;

  // Local grid (i, j), i + j ≤ n, in the order tileVertices() uses; and the small triangles on it.
  function localGrid(n) {
    const ij = [], idx = (i, j) => j * (n + 1) - (j * (j - 1)) / 2 + i, tris = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i + j <= n; i++) ij.push([i / n, j / n]);
    for (let j = 0; j < n; j++) for (let i = 0; i + j < n; i++) {
      tris.push([idx(i, j), idx(i + 1, j), idx(i, j + 1)]);
      if (i + j < n - 1) tris.push([idx(i + 1, j + 1), idx(i, j + 1), idx(i + 1, j)]);
    }
    return { ij, tris };
  }
  // Point of tile Tl at local (s, t), in tile units.
  const at = (Tl, [s, t]) => [Tl[0][0] + s * (Tl[1][0] - Tl[0][0]) + t * (Tl[2][0] - Tl[0][0]), Tl[0][1] + s * (Tl[1][1] - Tl[0][1]) + t * (Tl[2][1] - Tl[0][1])];

  function update(k) {   // new mesh or new mode: recompute A's tile values and the transplanted B values
    mode = k;
    const [dA, dB] = drums, uA = dA.modes[k].u;
    if (!T) T = recipe({ perms: pairPerms[0] }, { perms: pairPerms[1] }, ...rimSign).T;
    const r = transplant(T, dA.mesh, dA.tiles, dB.mesh, dB.tiles, uA);
    const va = tileVertices(dA.mesh, dA.tiles), vb = tileVertices(dB.mesh, dB.tiles);
    const vA = v => (dA.mesh.dof[v] < 0 ? 0 : uA[dA.mesh.dof[v]]), vB = v => (dB.mesh.dof[v] < 0 ? 0 : r.u[dB.mesh.dof[v]]);
    src = { grid: localGrid(n()), a: va.map(t => t.map(vA)), b: vb.map(t => t.map(vB)) };
    let sc = 0; for (const t of src.a.concat(src.b)) for (const v of t) sc = Math.max(sc, Math.abs(v));
    src.scale = sc || 1;
    // How well the built vibration matches: residual on B, and the angle to the solver's own mode k of B.
    const uB = dB.modes[k].u, M = dB.mesh.mass; let ip = 0, nn = 0, nb = 0;
    for (let i = 0; i < dB.mesh.N; i++) { ip += M[i] * r.u[i] * uB[i]; nn += M[i] * r.u[i] ** 2; nb += M[i] * uB[i] ** 2; }
    stats = { res: residual(dB.mesh, { lambda: dA.modes[k].lambda, u: r.u }), cos: Math.abs(ip) / Math.sqrt(nn * nb), gain: nn / nb, mismatch: r.mismatch };
    built = new Set(); queue = []; cur = null; dirty = true;
    showMatrix(); showInfo();
  }

  function showMatrix() {
    const y = cur ? cur.y : -1;
    matrix.innerHTML = '<tr><th></th>' + [1, 2, 3, 4, 5, 6, 7].map(i => `<th>A${i}</th>`).join('') + '</tr>' + T.map((row, r) =>
      `<tr class="${r === y ? 'sel' : ''}"><th>B${r + 1}</th>${row.map(v => `<td>${v > 0 ? '+' : v < 0 ? '−' : '·'}</td>`).join('')}</tr>`).join('');
  }
  function showInfo() {
    const s = stats, done = built.size === 7;
    info.innerHTML = done
      ? `Built all 7 triangles. Is it a vibration of B? Residual ‖Ku − λMu‖/‖λMu‖ = <b>${s.res.toExponential(1)}</b>, and it lines up with the solver's own mode ${mode + 1} of B to cos = <b>${s.cos.toFixed(12)}</b>. It comes out ${Math.sqrt(s.gain).toFixed(4)}× as strong as A's. Where triangles meet, the pieces agree ${s.mismatch === 0 ? 'exactly' : 'to ' + s.mismatch.toExponential(0)}.`
      : `${built.size} of 7 triangles of B built. Tap a triangle of B to build it, or build them all.`;
  }

  // Canvas placement: A on the left half, B on the right, same scale.
  function frame(W, H) {
    const box = tiles => { const p = tiles.flat(); return [Math.min(...p.map(q => q[0])), Math.max(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[1]))]; };
    const bA = box(pair[0]), bB = box(pair[1]), pad = 18, hw = W / 2;
    const sc = Math.min((hw - 2 * pad) / Math.max(bA[1] - bA[0], bB[1] - bB[0]), (H - 2 * pad - 14) / Math.max(bA[3] - bA[2], bB[3] - bB[2]));
    const place = (b, x0) => ([x, y]) => [x0 + hw / 2 + (x - (b[0] + b[1]) / 2) * sc, H / 2 + 7 - (y - (b[2] + b[3]) / 2) * sc];
    return [place(bA, 0), place(bB, hw)];
  }
  function patch(g, Tl, vals, sign, map, alpha) {
    g.globalAlpha = alpha;
    for (const [p, q, r] of src.grid.tris) {
      const P = map(at(Tl, src.grid.ij[p])), Q = map(at(Tl, src.grid.ij[q])), R = map(at(Tl, src.grid.ij[r]));
      g.beginPath(); g.moveTo(...P); g.lineTo(...Q); g.lineTo(...R); g.closePath();
      g.fillStyle = g.strokeStyle = color(sign * (vals[p] + vals[q] + vals[r]) / 3 / src.scale); g.fill(); g.lineWidth = 0.6; g.stroke();
    }
    g.globalAlpha = 1;
  }
  function outline(g, Tl, map, style, label) {
    const P = Tl.map(map);
    g.strokeStyle = style; g.lineWidth = style === '#fff' ? 2 : 1;
    g.beginPath(); g.moveTo(...P[0]); g.lineTo(...P[1]); g.lineTo(...P[2]); g.closePath(); g.stroke();
    if (label) { g.fillStyle = '#7f8fa8'; g.fillText(label, (P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3 + 4); }
  }
  const DUR = 2600, ease = t => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  function draw(now) {
    requestAnimationFrame(draw);
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (!dirty && !cur && !queue.length && W === lastW) return;   // idle: nothing moves, skip the redraw
    dirty = false; lastW = W;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (src) {
      if (!cur && queue.length) { cur = { y: queue.shift(), t0: now }; showMatrix(); }
      const [mA, mB] = frame(W, H), t = cur ? (now - cur.t0) / DUR : 0, row = cur ? T[cur.y] : [];
      g.font = '12px system-ui'; g.textAlign = 'center'; g.fillStyle = '#7f8fa8';
      g.fillText(`drum A, mode ${mode + 1}`, W / 4, 14); g.fillText('drum B, built from A\'s pieces', 3 * W / 4, 14);
      pair[0].forEach((Tl, x) => { patch(g, Tl, src.a[x], 1, mA, 1); outline(g, Tl, mA, row[x] ? '#fff' : 'rgba(216,226,240,0.35)', 'A' + (x + 1)); });
      pair[1].forEach((Tl, y) => { if (built.has(y)) patch(g, Tl, src.b[y], 1, mB, 1); outline(g, Tl, mB, cur && cur.y === y ? '#fff' : 'rgba(216,226,240,0.35)', 'B' + (y + 1)); });
      if (cur) {
        const y = cur.y, dest = pair[1][y], parts = row.map((v, x) => [v, x]).filter(([v]) => v);
        parts.forEach(([v, x], i) => {   // each piece flies along its own slightly delayed path, flipping colour if v < 0
          const f = ease((t - 0.12 - 0.08 * i) / 0.5), Tl = pair[0][x];
          const map = p => { const a = mA(p), b = mB(at(dest, toLocal(Tl, p))); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - Math.sin(Math.PI * f) * 30 * (i - 1)]; };
          const sign = f > 0.5 ? v : 1;
          if (t < 0.85) patch(g, Tl, src.a[x], sign, map, t > 0.7 ? 1 - (t - 0.7) / 0.15 : 0.9);
          const c = map(at(Tl, [1 / 3, 1 / 3]));
          if (t > 0.1 && t < 0.85) { g.fillStyle = '#fff'; g.font = 'bold 15px system-ui'; g.fillText(v > 0 ? '+' : '−', c[0], c[1] + 5); g.font = '12px system-ui'; }
        });
        if (t > 0.7) patch(g, dest, src.b[y], 1, mB, Math.min(1, (t - 0.7) / 0.15));
        if (t >= 1) { built.add(y); cur = null; dirty = true; showMatrix(); showInfo(); }
      }
    }
  }
  // Local coordinates (s, t) of a point inside tile Tl (inverse of at()).
  function toLocal(Tl, p) {
    const u = [Tl[1][0] - Tl[0][0], Tl[1][1] - Tl[0][1]], w = [Tl[2][0] - Tl[0][0], Tl[2][1] - Tl[0][1]], d = u[0] * w[1] - u[1] * w[0];
    const x = p[0] - Tl[0][0], y = p[1] - Tl[0][1];
    return [(x * w[1] - y * w[0]) / d, (u[0] * y - u[1] * x) / d];
  }
  canvas.addEventListener('click', ev => {   // tap a triangle of B to build it
    if (!src) return;
    const r = canvas.getBoundingClientRect(), p = [ev.clientX - r.left, ev.clientY - r.top], [, mB] = frame(canvas.clientWidth, canvas.clientHeight);
    pair[1].forEach((Tl, y) => {
      const [P, Q, R] = Tl.map(mB), s = (A, B, C) => (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      const d1 = s(P, Q, p), d2 = s(Q, R, p), d3 = s(R, P, p);
      if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) if (!queue.includes(y) && !(cur && cur.y === y)) queue.push(y);
    });
  });
  requestAnimationFrame(draw);
  return {
    update,
    // −1 clamped, +1 free, or a per-edge rule each. Stops any build in progress (its recipe is gone) until the next update.
    setRim(signA, signB = signA) { rimSign = [signA, signB]; T = null; src = null; built = new Set(); queue = []; cur = null; dirty = true; },
    all() { for (let y = 0; y < 7; y++) if (!built.has(y) && !queue.includes(y) && !(cur && cur.y === y)) queue.push(y); },
    clear() { built = new Set(); queue = []; cur = null; dirty = true; showMatrix(); showInfo(); },
  };
}
