// Ising core (no DOM). The page loads it, and tools/ising-test.js and tools/ising-measure.js load it in Node.
// 2D Ising model, J = 1, periodic L x L lattice. Energy E = -sum over bonds of s_i s_j - h sum_i s_i. K = 1/T.
// The field h is optional and only Metropolis supports it (Wolff's cluster rule assumes h = 0). energy() is the bond part.
"use strict";

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const TC = 2 / Math.log(1 + Math.SQRT2);   // Onsager's critical temperature, 2.269185...

function Lattice(L, seed = 1, hot = true) {
  this.L = L; this.n = L * L;
  this.s = new Int8Array(this.n);
  this.rand = rng(seed);
  for (let i = 0; i < this.n; i++) this.s[i] = hot ? (this.rand() < 0.5 ? -1 : 1) : 1;
  this.stack = new Int32Array(this.n);
  this.inC = new Uint8Array(this.n);   // 1 = in the most recent Wolff cluster (the page draws it)
  this.flips = 0;                      // total single-spin flips, for "work done" comparisons
}
// Neighbours on the torus.
Lattice.prototype.nb = function (i) {
  const L = this.L, x = i % L, y = (i - x) / L;
  return [y * L + (x + 1) % L, y * L + (x + L - 1) % L, ((y + 1) % L) * L + x, ((y + L - 1) % L) * L + x];
};
Lattice.prototype.energy = function () {   // total E
  const { L, s } = this; let e = 0;
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const i = y * L + x;
    e -= s[i] * (s[y * L + (x + 1) % L] + s[((y + 1) % L) * L + x]);
  }
  return e;
};
Lattice.prototype.mag = function () { let m = 0; for (let i = 0; i < this.n; i++) m += this.s[i]; return m; };

// One Metropolis sweep: visit every site in order, flip with probability min(1, e^(-dE/T)).
// With a field h, dE = 2 s_i (sum of neighbours + h). h = 0 takes the original path, so old seeded runs are unchanged.
Lattice.prototype.metropolis = function (T, h = 0) {
  if (h) return this.metropolisField(T, h);
  const { L, s, rand } = this, p4 = Math.exp(-4 / T), p8 = Math.exp(-8 / T);
  let f = 0;
  for (let y = 0; y < L; y++) {
    const up = ((y + L - 1) % L) * L, dn = ((y + 1) % L) * L, row = y * L;
    for (let x = 0; x < L; x++) {
      const i = row + x;
      const h = s[row + (x + 1) % L] + s[row + (x + L - 1) % L] + s[up + x] + s[dn + x];
      const dE = 2 * s[i] * h;   // -8, -4, 0, 4 or 8
      if (dE <= 0 || rand() < (dE === 4 ? p4 : p8)) { s[i] = -s[i]; f++; }
    }
  }
  this.flips += f; return f;
};

Lattice.prototype.metropolisField = function (T, h) {
  const { L, s, rand } = this, acc = new Float64Array(10);   // acc[(s>0)*5 + (nb+4)/2] = min(1, e^(-dE/T))
  for (let up = 0; up < 2; up++) for (let k = 0; k < 5; k++) acc[up * 5 + k] = Math.min(1, Math.exp(-2 * (up ? 1 : -1) * (2 * k - 4 + h) / T));
  let f = 0;
  for (let y = 0; y < L; y++) {
    const up = ((y + L - 1) % L) * L, dn = ((y + 1) % L) * L, row = y * L;
    for (let x = 0; x < L; x++) {
      const i = row + x;
      const nb = s[row + (x + 1) % L] + s[row + (x + L - 1) % L] + s[up + x] + s[dn + x];
      const a = acc[(s[i] > 0 ? 5 : 0) + ((nb + 4) >> 1)];
      if (a >= 1 || rand() < a) { s[i] = -s[i]; f++; }
    }
  }
  this.flips += f; return f;
};

// A hysteresis loop: hold T fixed and ramp h from 0 up to +hmax, down to -hmax, and back up to +hmax in steps of dh,
// doing `per` Metropolis sweeps at each step. Returns the (h, m) trace (m per spin, after each step's sweeps), and
// for each branch the coercive field (where m crosses 0, linearly interpolated) and the loop area (closed integral of m dh).
// The field schedule: n = hmax/dh steps up (hs[n-1] = +hmax), 2n down (hs[3n-1] = -hmax), 2n back up (hs[5n-1] = +hmax).
function hysteresisPath(hmax, dh) {
  const n = Math.round(hmax / dh), hs = [];
  for (let i = 1; i <= n; i++) hs.push(i * dh);
  for (let i = n - 1; i >= -n; i--) hs.push(i * dh);
  for (let i = -n + 1; i <= n; i++) hs.push(i * dh);
  return hs;
}
function hysteresisLoop(lat, T, hmax = 1.5, dh = 0.02, per = 5) {
  const hs = hysteresisPath(hmax, dh), m = [];
  for (const h of hs) { for (let k = 0; k < per; k++) lat.metropolis(T, h); m.push(lat.mag() / lat.n); }
  return { hs, m, ...loopStats(hs, m, hmax, dh) };
}
function loopStats(hs, m, hmax, dh) {
  const n = Math.round(hmax / dh), down = [n - 1, 3 * n - 1], upr = [3 * n - 1, 5 * n - 1];
  const cross = ([a, b]) => { for (let i = a; i < b; i++) if (Math.sign(m[i]) !== Math.sign(m[i + 1]) && m[i] !== m[i + 1]) return hs[i] + (hs[i + 1] - hs[i]) * m[i] / (m[i] - m[i + 1]); return NaN; };
  let area = 0;   // integral over the closed loop (down branch then up branch) of m dh: positive for a counter-clockwise loop
  for (let i = n - 1; i < 5 * n - 1 && i + 1 < m.length; i++) area += (m[i] + m[i + 1]) / 2 * (hs[i + 1] - hs[i]);
  return { hcDown: cross(down), hcUp: cross(upr), area: -area };
}

// One Wolff cluster flip: grow a cluster from a random site, adding aligned neighbours with p = 1 - e^(-2/T), flip it.
Lattice.prototype.wolff = function (T) {
  const { L, s, stack, inC, rand } = this, padd = 1 - Math.exp(-2 / T);
  inC.fill(0);
  const seed = (rand() * this.n) | 0, s0 = s[seed];
  let sp = 0, size = 1; stack[sp++] = seed; inC[seed] = 1;
  while (sp) {
    const i = stack[--sp], x = i % L, row = i - x;
    const nbs = [row + (x + 1) % L, row + (x + L - 1) % L, (row + L) % this.n + x, (row - L + this.n) % this.n + x];
    for (let k = 0; k < 4; k++) {
      const j = nbs[k];
      if (!inC[j] && s[j] === s0 && rand() < padd) { inC[j] = 1; stack[sp++] = j; size++; }
    }
  }
  for (let i = 0; i < this.n; i++) if (inC[i]) s[i] = -s0;
  this.flips += size; return size;
};
// A fixed number k of Wolff moves. Don't stop "once n spins have flipped": that stopping rule depends on the cluster
// sizes, so measuring right after it is biased (the test caught this: u was off by 0.1 on a 4x4 lattice).
Lattice.prototype.wolffSweep = function (T, k) { let f = 0; for (let i = 0; i < k; i++) f += this.wolff(T); return f; };
// Calibrate k so k moves flip about n spins on average. Equilibrate first (moves until 20n spins have flipped):
// clusters in a random start are tiny, and calibrating there gave k = 1859 on a 128x128 grid at Tc, not ~2.
Lattice.prototype.wolffPerSweep = function (T, moves = 2000) {
  for (let f = 0, i = 0; f < 20 * this.n && i < 200 * this.n; i++) f += this.wolff(T);
  let f = 0; for (let i = 0; i < moves; i++) f += this.wolff(T);
  return Math.max(1, Math.round(this.n / (f / moves)));
};

// ---------- Exact results ----------

// Brute force over all 2^(W*H) states (W*H <= 20). Per-spin u, c, <|m|>, and with a field h also the signed <m>.
// u and c include the field term (E = bonds - h M).
function bruteForce(W, H, T, h = 0) {
  const n = W * H, K = 1 / T, counts = new Map();
  for (let c = 0; c < (1 << n); c++) {
    let e = 0, m = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, si = (c >> i & 1) ? 1 : -1;
      const r = y * W + (x + 1) % W, d = ((y + 1) % H) * W + x;
      e -= si * (((c >> r & 1) ? 1 : -1) + ((c >> d & 1) ? 1 : -1));
      m += si;
    }
    const key = e + ',' + m; counts.set(key, (counts.get(key) || 0) + 1);
  }
  let Z = 0, E = 0, E2 = 0, M = 0, Ms = 0, e0 = Infinity;
  for (const key of counts.keys()) { const [e, m] = key.split(',').map(Number); e0 = Math.min(e0, e - h * m); }
  for (const [key, g] of counts) {
    const [eb, m] = key.split(',').map(Number), e = eb - h * m, w = g * Math.exp(-K * (e - e0));
    Z += w; E += w * e; E2 += w * e * e; M += w * Math.abs(m); Ms += w * m;
  }
  E /= Z; E2 /= Z; M /= Z; Ms /= Z;
  return { u: E / n, c: K * K * (E2 - E * E) / n, m: M / n, ms: Ms / n };
}

// log(2 cosh x) and log|2 sinh x|, stable for large |x|.
const lncosh2 = x => Math.abs(x) + Math.log1p(Math.exp(-2 * Math.abs(x)));
const lnsinh2 = x => Math.abs(x) + Math.log(-Math.expm1(-2 * Math.abs(x)));
// Sum of signed terms given as [sign, log|value|]; returns log of the (positive) total.
function logSumSigned(terms) {
  const mx = Math.max(...terms.filter(t => t[0]).map(t => t[1]));
  let s = 0; for (const [sg, l] of terms) if (sg) s += sg * Math.exp(l - mx);
  return mx + Math.log(s);
}
// Kaufman (1949): exact ln Z of the periodic M-row x N-column lattice at coupling K = 1/T.
// cosh(g_l) = cosh(2K) coth(2K) - cos(pi l / N) for l >= 1, and g_0 = 2K + ln tanh K (negative above Tc).
function kaufmanLnZ(M, N, K) {
  const g = l => l === 0 ? 2 * K + Math.log(Math.tanh(K)) : Math.acosh(Math.cosh(2 * K) / Math.tanh(2 * K) - Math.cos(Math.PI * l / N));
  const prod = (odd, useSinh) => {
    let sign = 1, lg = 0;
    for (let r = 0; r < N; r++) {
      const x = M * g(2 * r + odd) / 2;
      if (useSinh) { if (x === 0) return [0, 0]; if (x < 0) sign = -sign; lg += lnsinh2(x); } else lg += lncosh2(x);
    }
    return [sign, lg];
  };
  const pre = (M * N / 2) * Math.log(2 * Math.sinh(2 * K)) - Math.LN2;
  return pre + logSumSigned([prod(1, false), prod(1, true), prod(0, false), prod(0, true)]);
}
// Per-spin energy and specific heat of the finite periodic lattice, from derivatives of ln Z (central differences in K).
function kaufman(M, N, T, h = 1e-4) {
  const K = 1 / T, n = M * N;
  const f0 = kaufmanLnZ(M, N, K), fp = kaufmanLnZ(M, N, K + h), fm = kaufmanLnZ(M, N, K - h);
  return { u: -(fp - fm) / (2 * h) / n, c: K * K * (fp - 2 * f0 + fm) / (h * h) / n, lnZ: f0 };
}

// Infinite lattice (Onsager 1944, Yang 1952).
function ellipticK(k) { let a = 1, b = Math.sqrt(1 - k * k); for (let i = 0; i < 40 && Math.abs(a - b) > 1e-15 * a; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]; return Math.PI / (2 * a); }
function onsagerU(T) {
  const K = 1 / T, t = Math.tanh(2 * K), k = 2 * Math.sinh(2 * K) / Math.cosh(2 * K) ** 2;
  if (Math.abs(T - TC) < 1e-9) return -Math.SQRT2;
  return -(1 / t) * (1 + (2 / Math.PI) * (2 * t * t - 1) * ellipticK(Math.min(k, 1 - 1e-16)));
}
function yangM(T) { return T >= TC ? 0 : Math.pow(1 - Math.pow(Math.sinh(2 / T), -4), 1 / 8); }
