// Midgard height fields are row-major, starting at the north-west corner.
// World coordinates are metres, east +X, north +Y, elevation +Z.
(function () {
  'use strict';

  const N = 257;
  const LAST = N - 1;
  const HALF = 2000;
  const STEP = 2 * HALF / LAST;
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const elevation = value => clamp(value, -150, 750);
  const column = x => (HALF + x) / STEP;
  const row = y => (HALF - y) / STEP;

  function noise(x, y, salt) {
    const a = Math.floor(x), b = Math.floor(y);
    let u = x - a, v = y - b;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    function lattice(i, j) {
      const q = Math.sin(i * 127.1 + j * 311.7 + salt) * 43758.545;
      return q - Math.floor(q) - 0.5;
    }
    return (1 - v) * ((1 - u) * lattice(a, b) + u * lattice(a + 1, b)) +
      v * ((1 - u) * lattice(a, b + 1) + u * lattice(a + 1, b + 1));
  }

  function generate(seed = 0) {
    if (!Number.isSafeInteger(seed) || seed < 0) throw new RangeError('Expected a nonnegative integer seed');
    // Seed zero preserves the original Midgard 0.2 Kestrel Cay field.
    // Successive seeds turn the ridges by the golden angle and resample the noise.
    const angle = seed * Math.PI * (3 - Math.sqrt(5));
    const c = Math.cos(angle), s = Math.sin(angle), salt = 37 + seed;
    const H = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      const v = (j - LAST / 2) / (LAST / 2);
      for (let i = 0; i < N; i++) {
        const u = (i - LAST / 2) / (LAST / 2);
        const x = c * u - s * v, y = s * u + c * v;
        const hill = (a, b, w, h) => Math.exp(-(((x - a) / w) ** 2 + ((y - b) / h) ** 2));
        let n = 0;
        for (let f = 3; f < 150; f *= 2) n += noise(x * f, y * f, salt) * 100 / f ** 0.78;
        const h = -66 + 123 * hill(-0.22, 0, 0.55, 0.68) + 98 * hill(0.26, -0.32, 0.42, 0.32)
          + 93 * hill(0.21, 0.45, 0.39, 0.21) - 104 * hill(0.31, 0.09, 0.36, 0.235)
          + 88 * hill(0.69, 0.27, 0.12, 0.1) + 84 * hill(-0.71, -0.54, 0.13, 0.15) + n;
        const ridges = 205 * hill(-0.26, -0.15, 0.2, 0.31) + 116 * hill(0.09, -0.34, 0.26, 0.13) + n * 1.7;
        // Keep the ocean rim aligned with the map, independently of island rotation.
        const rim = 600 * (0.94 - Math.max(Math.abs(u), Math.abs(v)));
        H[j * N + i] = elevation(Math.min(h + clamp(h / 55, 0, 1) * ridges, rim));
      }
    }
    return H;
  }

  function stats(H) {
    let dry = 0, min = Infinity, peak = -Infinity;
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (h > 0) dry++;
      if (h > peak) peak = h;
      if (h < min) min = h;
    }
    // Same land-area estimate as Midgard 0.2, in square kilometres.
    return { land: dry * 16 / H.length, peak, min };
  }

  function sample(H, x, y) {
    const u = clamp(column(x), 0, LAST), v = clamp(row(y), 0, LAST);
    const i = Math.min(Math.floor(u), LAST - 1), j = Math.min(Math.floor(v), LAST - 1);
    const k = j * N + i, a = u - i, b = v - j;
    const top = (1 - a) * H[k] + a * H[k + 1];
    const bottom = (1 - a) * H[k + N] + a * H[k + N + 1];
    return (1 - b) * top + b * bottom;
  }

  // Leave the outermost samples untouched, including when editing along a coast.
  function visit(x, y, rx, ry, edit) {
    const left = Math.max(1, Math.ceil(column(x - rx)));
    const right = Math.min(LAST - 1, Math.floor(column(x + rx)));
    const top = Math.max(1, Math.ceil(row(y + ry)));
    const bottom = Math.min(LAST - 1, Math.floor(row(y - ry)));
    for (let j = top; j <= bottom; j++) {
      const dy = HALF - j * STEP - y;
      for (let i = left; i <= right; i++) edit(j * N + i, i * STEP - HALF - x, dy);
    }
  }

  function brush(H, x, y, mode, radius, power, flat) {
    if (![x, y, radius, power].every(Number.isFinite) || radius <= 0) return;
    if (mode === 'flatten' && !Number.isFinite(flat)) return;
    const strength = clamp(power, 1, 35), blend = Math.min(1, strength / 15);
    // A smoothing pass must see the same neighbours regardless of traversal order.
    const source = mode === 'smooth' ? H.slice() : H;
    visit(x, y, radius, radius, (k, dx, dy) => {
      const w = 1 - (dx * dx + dy * dy) / (radius * radius);
      if (w <= 0) return;
      const h = source[k];
      let delta;
      switch (mode) {
        case 'raise': delta = strength; break;
        case 'lower': delta = -strength; break;
        case 'flatten': delta = (flat - h) * blend; break;
        case 'smooth': {
          const mean = (source[k - 1] + source[k + 1] + source[k - N] + source[k + N]) / 4;
          delta = (mean - h) * blend;
          break;
        }
        default: return;
      }
      H[k] = elevation(h + w * w * delta);
    });
  }

  function level(H, { x, y, yaw = 0, length, width }) {
    if (![x, y, yaw, length, width].every(Number.isFinite) ||
        Math.abs(x) > HALF || Math.abs(y) > HALF || length <= 0 || width <= 0) return;
    const target = elevation(sample(H, x, y));
    const angle = yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const ac = Math.abs(c), as = Math.abs(s);
    // Ensure even a sub-cell footprint can rest on the four samples around its centre.
    const support = STEP * (ac + as);
    const a = Math.max(length / 2, support), b = Math.max(width / 2, support);
    const skirt = 3 * STEP;
    visit(x, y, ac * a + as * b + skirt, as * a + ac * b + skirt, (k, dx, dy) => {
      // Inverse rotation puts the point in the building's local frame.
      const u = Math.max(0, Math.abs(dx * c + dy * s) - a);
      const v = Math.max(0, Math.abs(-dx * s + dy * c) - b);
      const t = Math.hypot(u, v) / skirt;
      if (t >= 1) return;
      const blend = t * t * (3 - 2 * t);
      H[k] = elevation(target + blend * (H[k] - target));
    });
    return target;
  }

  const terrain = { generate, stats, brush, level, sample };
  globalThis.MidTerrain = terrain;
  if (typeof module !== 'undefined' && module.exports) module.exports = terrain;
})();
