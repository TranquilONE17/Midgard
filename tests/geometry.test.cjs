'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/geometry.js');
const N = 257, STEP = 15.625;
const flat = new Float32Array(N * N).fill(7);
const hill = Float32Array.from(flat, (_, i) => (i % N) + 2 * Math.floor(i / N) - 384);
const make = (kind, overrides = {}) => ({
  id: kind + '001', kind, x: 0, y: 0, yaw: 0, length: 40, width: 12, height: 8, offset: 1, ...overrides
});
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' differs from ' + expected);

function doubleArea([a, b, c]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

// Every edge in a consistently oriented closed shell has exactly one reverse.
function checkClosed({ vertices, faces }) {
  const edges = new Set();
  for (const face of faces) {
    assert.equal(face.length, 3);
    assert.equal(new Set(face).size, 3);
    for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i + 1) % 3];
      assert.ok(vertices[a].every(Number.isFinite));
      const edge = a + '/' + b;
      assert.ok(!edges.has(edge));
      edges.add(edge);
    }
  }
  for (const edge of edges) assert.ok(edges.has(edge.split('/').reverse().join('/')));
}

test('sample uses north-first rows, bilinear interpolation and fixed outer edges', () => {
  assert.equal(G.sample(hill, -2000, 2000), -384);
  assert.equal(G.sample(hill, 2010, -2010), 384);
  assert.equal(G.sample(hill, STEP / 2, -STEP / 8), .75);
  const H = new Float32Array(N * N);
  H[128 * N + 128] = 100;
  assert.equal(G.sample(H, STEP / 2, STEP / 2), 25);
});

test('rotated buildings and tree proxies are closed, with bases on the terrain plus offset', () => {
  for (const kind of ['building', 'tree']) {
    const mesh = G.shape(make(kind, { yaw: 90, x: -100, y: 360 }), flat);
    checkClosed(mesh);
    const bounds = G.bounds(mesh.vertices);
    bounds.min.forEach((x, i) => close(x, [-106, 340, 8][i]));
    bounds.max.forEach((x, i) => close(x, [-94, 380, 16][i]));
    if (kind === 'building') {
      assert.equal(mesh.faces.length, 12);
      for (const f of mesh.faces.slice(0, 2)) assert.ok(doubleArea(f.map(i => mesh.vertices[i])) > 0);
    }
  }
});

test('rotated pavement follows local terrain across and along the road', () => {
  const road = make('road', { length: 100, width: 23, height: .35, yaw: 35 });
  const mesh = G.shape(road, hill);
  checkClosed(mesh);
  assert.ok(mesh.vertices.length > 20);
  mesh.vertices.forEach(([x, y, z], i) => {
    const thickness = i < mesh.vertices.length / 2 ? .35 : 0;
    close(z, x / STEP - 2 * y / STEP + road.offset + thickness);
  });
  const surface = G.shape({ ...road, height: 0 }, flat);
  for (const f of surface.faces) assert.ok(doubleArea(f.map(i => surface.vertices[i])) > 0);
});

test('pavement respects every terrain diagonal on a sharply folded hill', () => {
  const H = new Float32Array(N * N);
  H[128 * N + 128] = 80;
  for (const yaw of [0, 45, 90, 115.47, 180, 270]) {
    const road = make('road', { length: STEP * 8, width: STEP * 2, height: .65, yaw });
    const mesh = G.shape(road, H);
    checkClosed(mesh);
    let area = 0;
    for (const f of mesh.faces) {
      if (!f.every(i => i < mesh.vertices.length / 2)) continue;
      const triangle = f.map(i => mesh.vertices[i]);
      const a = doubleArea(triangle) / 2;
      assert.ok(a > 0);
      area += a;
      const [x, y, z] = [0, 1, 2].map(axis => triangle.reduce((sum, v) => sum + v[axis], 0) / 3);
      const u = x / STEP, v = y / STEP;
      // The six faces around the single elevated vertex form a hexagonal tent.
      const height = 80 * Math.max(0, 1 - Math.max(Math.abs(u), Math.abs(v), Math.abs(u - v)));
      close(z, height + road.offset + road.height);
    }
    close(area, road.length * road.width);
  }
});

test('project cost guards both vertex-heavy assets and long, wide roads before allocation', () => {
  const asset = G.parseOBJ('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3', 'tri', 'Triangle');
  for (const o of [
    make('building'), make('tree'), make('lighthouse'), make('mesh', { asset: 'tri' }),
    make('road', { length: 4, width: 2, height: 0 }), make('road', { length: 720, width: 250 })
  ]) {
    const { vertices, faces } = G.shape(o, flat, [asset]);
    assert.ok(G.cost(o, [asset]) >= Math.max(vertices.length, faces.length));
  }
  assert.throws(() => G.cost(make('mesh')), /Missing/);
});

test('all four site types are exported as placements without mesh geometry', () => {
  const pins = ['marina', 'lighthouse', 'outpost', 'airstrip'].map(k => make(k, { x: STEP, yaw: 37 }));
  for (const pin of pins) assert.deepEqual(G.shape(pin, hill), { vertices: [], faces: [] });
  const out = G.layout({ name: 'Example', heights: hill, objects: pins });
  assert.equal(out.schema, 'midgard-layout-1');
  assert.equal(out.north, '+Y');
  assert.equal(out.up, 'Z');
  assert.equal(out.objects.length, 4);
  out.objects.forEach((o, i) => {
    assert.equal(o.asset, 'site:' + pins[i].kind);
    assert.equal(o.heading, 37);
    assert.deepEqual(o.position, [STEP, 0, 2]);
  });
});

test('OBJ import clips concave faces, handles relative indices, slash tokens and winding', () => {
  const vertices = ['v 0 0 0', 'v 2 0 0', 'v 2 2 0', 'v 1 1 0', 'v 0 2e0 0'];
  for (const reverse of [false, true]) {
    const tokens = ['-5', '-4/1', '3//1', '4/2/1', '5'];
    if (reverse) tokens.reverse();
    const mesh = G.parseOBJ(['mtllib ignored.mtl', ...vertices, 'f ' + tokens.join(' ') + ' # outline'].join('\r\n'), 'm', 'Shape');
    assert.equal(mesh.faces.length, 3);
    const areas = mesh.faces.map(f => doubleArea(f.map(i => mesh.vertices[i])));
    assert.ok(areas.every(a => Math.sign(a) === (reverse ? -1 : 1)));
    assert.equal(Math.abs(areas.reduce((a, b) => a + b)), 6);
  }
});

test('imported mesh is fitted to local dimensions and grounded without changing its source', () => {
  const mesh = G.parseOBJ('v 10 -5 2\nv 10 -1 2\nv 10 -1 3\nv 10 -5 3\nf 1 2 3 4', 'pane', 'Pane');
  const source = JSON.stringify(mesh);
  const placement = make('mesh', { asset: 'pane', x: 10, y: 12, yaw: 90 });
  const placed = G.shape(placement, flat, [mesh]);
  assert.equal(placed.faces.length, 2);
  placed.vertices.forEach(([x, y, z], i) => {
    close(x, [16, 4, 4, 16][i]);
    close(y, 12);
    close(z, i < 2 ? 8 : 16);
  });
  assert.equal(JSON.stringify(mesh), source);
  assert.throws(() => G.shape(placement, flat, []), /Missing mesh/);
});

test('malformed and oversized OBJ inputs fail early', () => {
  const v = 'v 0 0 0\nv 1 0 0\nv 0 1 0\n';
  for (const bad of ['0 1 2', '1 2 4', '1 2 -4', '1 2 2', '1 2', '1 2 3oops', '1 2 3/', '1 2 3//']) {
    assert.throws(() => G.parseOBJ(v + 'f ' + bad), /OBJ/);
  }
  for (const bad of ['v NaN 0 0', 'v 0 0 Infinity', 'v 1e500 2 3', 'v 5 6']) {
    assert.throws(() => G.parseOBJ(v + bad + '\nf 1 2 3'), /coordinate/);
  }
  assert.throws(() => G.parseOBJ(v), /no usable faces/);
  assert.throws(() => G.parseOBJ(v + 'v 2 0 0\nf 1 2 4'), /Degenerate/);
  assert.throws(() => G.parseOBJ('x'.repeat(G.LIMITS.bytes + 1)), /4 MiB/);
  assert.throws(() => G.parseOBJ('v 0 0 0\n'.repeat(G.LIMITS.vertices + 1)), /vertices/);
});

test('combined OBJ uses upward terrain triangles, valid global indices and safe group names', () => {
  const objects = [make('building', { id: 'box\nmtllib injected.mtl' }), make('marina'), make('tree')];
  const out = G.obj({ name: 'Demo', heights: flat, objects });
  const vertices = [], groups = [];
  let triangles = 0;
  for (const line of out.split('\n')) {
    if (line.startsWith('g ')) groups.push(line);
    if (line.startsWith('v ')) vertices.push(line.slice(2).split(' ').map(Number));
    if (!line.startsWith('f ')) continue;
    const points = line.slice(2).split(' ').map(i => vertices[Number(i) - 1]);
    if (points.length !== 3 || points.some(v => !v)) assert.fail('Invalid index');
    if (groups.length === 1 && !(doubleArea(points) > 0)) assert.fail('Terrain winding');
    triangles++;
  }
  assert.equal(groups.length, 3);
  assert.equal(vertices.length, 66049 + 8 + 34);
  assert.equal(triangles, 131072 + 12 + 56);
  assert.deepEqual(vertices[0], [-2000, 2000, 7]);
  assert.deepEqual(vertices[66048], [2000, -2000, 7]);
  assert.doesNotMatch(out, /^mtllib|marina/m);
});
