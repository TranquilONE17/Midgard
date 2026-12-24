'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const terrain = require('../src/terrain.js');
const N = 257, step = 15.625;
const blank = () => new Float32Array(N * N);
const at = (east, north) => (128 - north) * N + 128 + east;

function border(H) {
  const samples = [];
  for (let i = 0; i < N; i++) {
    samples.push(H[i], H[H.length - 1 - i], H[i * N], H[(i + 1) * N - 1]);
  }
  return samples;
}

test('terrain works as a classic browser script and as a CommonJS module', () => {
  const scope = {};
  runInNewContext(readFileSync(require.resolve('../src/terrain.js'), 'utf8'), scope);
  for (const name of ['generate', 'brush', 'level', 'stats']) {
    assert.equal(typeof scope.MidTerrain[name], 'function');
    assert.equal(typeof terrain[name], 'function');
  }
});

test('default island matches all 66,049 Kestrel Cay v0.2 OBJ vertex lines', () => {
  const H = terrain.generate();
  assert.ok(H instanceof Float32Array);
  assert.equal(H.length, N * N);
  // SHA-256 of just the original "v " lines joined with LF and no trailing LF.
  const vertices = Array.from(H, (z, k) => 'v ' + (k % N - 128) * step + ' ' +
    (128 - Math.floor(k / N)) * step + ' ' + z.toFixed(4));
  assert.equal(createHash('sha256').update(vertices.join('\n')).digest('hex'),
    'b21cd04a54fd68326652f7ba5695fb801c8535a61994dab4cd022132bd10c2b1');
  assert.deepEqual(H, terrain.generate(0));
  assert.deepEqual(terrain.stats(H), {
    land: 4.69009371830005, peak: 311.44818115234375, min: -111.9243392944336
  });
});

test('seeds are reproducible and the outer ocean stays below sea level', () => {
  const other = terrain.generate(8);
  assert.deepEqual(other, terrain.generate(8));
  assert.notDeepEqual(other, terrain.generate(9));
  for (const H of [terrain.generate(0), other, terrain.generate(8742)]) {
    assert.ok(border(H).every(h => h < 0));
    assert.ok(H.every(z => z >= -150 && z <= 750));
    assert.ok(terrain.stats(H).land > 0);
  }
  assert.throws(() => terrain.generate(1.1), RangeError);
});

test('stats treat sea level as water and work with entirely wet or dry fields', () => {
  const H = blank();
  assert.deepEqual(terrain.stats(H), { land: 0, peak: 0, min: 0 });
  assert.deepEqual(terrain.stats(H.fill(42)), { land: 16, peak: 42, min: 42 });
  assert.deepEqual(terrain.stats(H.fill(-8)), { land: 0, peak: -8, min: -8 });
});

test('brush uses world metres, north-positive Y, radial weights and bounded heights', () => {
  const H = blank(), k = at(12, 17);
  const paint = (mode, power, flat) => terrain.brush(H, 12 * step, 17 * step, mode, 2 * step, power, flat);
  paint('raise', 16);
  assert.equal(H[k], 16);
  assert.equal(H[k - 1], 9);
  assert.equal(H[k + N], 9);
  assert.equal(H[k + 2], 0);
  assert.equal(H[at(12, -17)], 0);
  paint('lower', 4);
  assert.equal(H[k], 12);
  paint('flatten', 5, 42);
  assert.equal(H[k], 22);
  paint('flatten', 15, 42);
  assert.equal(H[k], 42);
  H[k] = 740;
  paint('raise', 35);
  assert.equal(H[k], 750);
  H[k] = -140;
  paint('lower', 35);
  assert.equal(H[k], -150);
});

test('smoothing reads an immutable neighbourhood for the entire stamp', () => {
  const H = blank(), k = at(0, 0);
  H[k] = 64;
  terrain.brush(H, 0, 0, 'smooth', step * 2, 15);
  assert.equal(H[k], 0);
  for (const n of [k - 1, k + 1, k - N, k + N]) assert.equal(H[n], 9);
});

test('levelling follows the CCW footprint and feathers the edges', () => {
  const H = blank();
  H[at(0, 0)] = 80;
  terrain.level(H, { x: 0, y: 0, length: 320, width: 50, yaw: 45 });
  assert.equal(H[at(6, 6)], 80);
  assert.equal(H[at(-6, -6)], 80);
  assert.equal(H[at(6, -6)], 0);
  assert.ok(H[at(2, -2)] > 0 && H[at(2, -2)] < 80);
  assert.equal(H[at(10, 10)], 0);
});

test('a small off-grid foundation uses the bilinear centre height', () => {
  const H = blank();
  H[at(1, 0)] = 40;
  H[at(0, 1)] = 80;
  H[at(1, 1)] = 120;
  terrain.level(H, { x: step / 4, y: step / 2, yaw: 30, length: 9, width: 5 });
  for (const k of [at(0, 0), at(1, 0), at(0, 1), at(1, 1)]) assert.equal(H[k], 50);
});

test('edits at the map boundary preserve the rim and never wrap into another row', () => {
  const H = blank().fill(-10), rim = border(H);
  for (const mode of ['raise', 'lower', 'flatten', 'smooth']) {
    terrain.brush(H, -2000, 2000, mode, 100, 15, 27);
  }
  terrain.level(H, { x: -1980, y: 1980, yaw: 10, length: 400, width: 140 });
  assert.deepEqual(border(H), rim);
  assert.equal(H[2 * N - 2], -10);
  assert.ok(H[N + 1] > 0);
  const before = H.slice();
  terrain.brush(H, 0, 0, 'flatten', 20, 12, NaN);
  terrain.brush(H, 0, 0, 'raise', 0, 12);
  terrain.level(H, { x: 0, y: 0, length: 20, width: Infinity });
  assert.deepEqual(H, before);
});
