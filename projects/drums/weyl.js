// Weyl's law for the drums (no DOM; loaded after drum-core.js by the page and by tools/drums-weyl.js).
// N(λ), the number of modes with eigenvalue ≤ λ, grows like
//   N(λ) ≈ Aλ/4π ∓ P√λ/4π + Σ (π² − θ²)/(24πθ)
// with A the area, P the perimeter (minus for a clamped rim, plus for a free one), and one term per corner of
// interior angle θ. The corner term is the same for both rims. A straight "corner" (θ = π) adds nothing.
"use strict";

// The rim as a closed polygon, counter-clockwise, with each vertex's interior angle.
function rimCorners(tiles) {
  const cnt = new Map(), key = P => P.join(',');
  for (const T of tiles) for (const e of 'abc') {
    const [i, j] = EDGE[e], k = [key(T[i]), key(T[j])].sort().join('|');
    cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  const next = new Map();   // rim vertex -> its two rim neighbours
  for (const [k, c] of cnt) if (c === 1) {
    const [p, q] = k.split('|');
    for (const [a, b] of [[p, q], [q, p]]) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }
  }
  const start = next.keys().next().value, poly = [];
  let prev = null, cur = start;
  do { poly.push(cur.split(',').map(Number)); const [a, b] = next.get(cur); [prev, cur] = [cur, a === prev ? b : a]; } while (cur !== start);
  let area2 = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; area2 += p[0] * q[1] - q[0] * p[1]; });
  if (area2 < 0) poly.reverse();
  return poly.map((p, i) => {
    const a = poly[(i + poly.length - 1) % poly.length], c = poly[(i + 1) % poly.length];
    const u = [c[0] - p[0], c[1] - p[1]], v = [a[0] - p[0], a[1] - p[1]];
    let th = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);   // turn from the next edge to the previous one
    if (th <= 0) th += 2 * Math.PI;
    return { p, angle: th };
  });
}
const cornerTerm = tiles => rimCorners(tiles).reduce((s, { angle: t }) => s + (Math.PI ** 2 - t * t) / (24 * Math.PI * t), 0);

// The smooth Weyl count for a drum of area A, perimeter P, corner term C. rim = −1 clamped, +1 free.
const weylCount = (lambda, A, P, C, rim) => A * lambda / (4 * Math.PI) + rim * P * Math.sqrt(lambda) / (4 * Math.PI) + C;

// Mean of N(λ) − (Aλ/4π ∓ P√λ/4π) for λ from 0 to the last eigenvalue given. It should come out near C.
function meanRemainder(evs, A, P, rim, samples = 4000) {
  const e = evs.slice().sort((x, y) => x - y), L = e[e.length - 1];
  let s = 0, k = 0;
  for (let i = 0; i < samples; i++) {
    const l = (i + 0.5) / samples * L;
    while (k < e.length && e[k] <= l) k++;
    s += k - weylCount(l, A, P, 0, rim);
  }
  return s / samples;
}
