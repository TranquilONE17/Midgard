'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const terrain = require('../src/terrain.js');
const geometry = require('../src/geometry.js');
const timeline = require('../src/timeline.js');
const project = require('../src/project.js');

const plateau = () => project.create(0, true);
const roundTrip = p => project.parse(project.stringify(p));
const mesh = (id = 'sail') => ({
  id, name: 'Sail', vertices: [[0, 0, 0], [1, 0, 0], [0, 0, 2]], faces: [[0, 1, 2]]
});

function scene() {
  const p = plateau();
  p.name = 'North quay';
  p.assets.push(mesh());
  p.objects.push(project.make('mesh', 32, -44, 'boat', { asset: 'sail', yaw: 50, offset: 2 }));
  p.keys = timeline.demo();
  return p;
}

test('Kestrel, seeded island and blank plateau create distinct editable projects', () => {
  const kestrel = project.create(), variant = project.create(11), blank = plateau();
  assert.equal(kestrel.format, 'Midgard-4');
  assert.equal(kestrel.name, 'Kestrel Cay');
  assert.deepEqual(kestrel.objects.map(o => o.kind).sort(), ['airstrip', 'lighthouse', 'marina', 'outpost']);
  assert.deepEqual(kestrel.keys, timeline.demo());
  assert.deepEqual(roundTrip(kestrel), kestrel);
  assert.notDeepEqual(variant.heights, kestrel.heights);
  assert.deepEqual(variant.objects, []);
  assert.deepEqual(blank.keys, []);
  assert.deepEqual(terrain.stats(blank.heights), { land: 16, peak: 8, min: 8 });
});

test('project round trip preserves mesh links, transforms, shots and sculpted elevations', () => {
  const p = scene();
  p.objects.push(project.make('building', -2000, 2000, 'hut', { length: 0.05, height: 6000 }));
  p.heights[1] = -150;
  p.heights[2] = 750;
  const loaded = roundTrip(p);
  assert.ok(loaded.heights instanceof Float32Array);
  assert.deepEqual(loaded, p);
  assert.deepEqual(geometry.layout(loaded).objects[0].position, [32, -44, 10]);
  assert.equal(timeline.duration(loaded.keys), timeline.duration(p.keys));
});

test('undo snapshots isolate mutable data and reuse immutable meshes', () => {
  const p = scene(), before = project.snapshot(p);
  assert.notEqual(p.assets, before.assets);
  assert.equal(p.assets[0], before.assets[0]);
  p.assets.push(mesh('new'));
  p.objects[0].yaw = -70;
  p.keys[0].caption = 'Moved';
  p.name = 'Changed';
  terrain.brush(p.heights, 0, 0, 'raise', 50, 20);
  assert.deepEqual(before, scene());
});

test('old site coordinates migrate to metres with +Y north', () => {
  const legacy = { format: 'Midgard-1', spacing: 15.625, heights: Array.from(plateau().heights) };
  const load = changes => project.parse(JSON.stringify({ ...legacy, ...changes }));
  assert.deepEqual(load({}).objects, []);
  const sites = [{ key: 'site:marina', x: 0, y: 0 }, { key: 'site:lighthouse', x: 256, y: 129 }];
  const p = load({ format: 'Midgard-2', sites });
  assert.equal(p.format, 'Midgard-4');
  assert.deepEqual(p.objects.map(o => [o.kind, o.x, o.y]),
    [['marina', -2000, 2000], ['lighthouse', 2000, -15.625]]);
  assert.deepEqual(roundTrip(p), p);
  assert.throws(() => load({ objects: [] }));
  assert.throws(() => load({ sites: [{ ...sites[0], x: 257 }] }));
  assert.throws(() => load({ sites: [{ ...sites[0], y: 11.5 }] }));
  assert.throws(() => load({ sites: Array(5001).fill(sites[0]) }), /marker list/);
  assert.throws(() => load({ sites: [{ ...sites[0], key: 'site:unknown' }] }));
});

test('invalid headers, dimensions and elevation values are rejected', () => {
  assert.throws(() => project.parse('{'));
  for (const patch of [{ format: 'Midgard-3' }, { name: 'x'.repeat(81) }, { spacing: 20 }, { heights: [1] }]) {
    assert.throws(() => roundTrip({ ...plateau(), ...patch }));
  }
  for (const z of [-151, 751, NaN, Infinity]) {
    const p = plateau();
    p.heights[100] = z;
    assert.throws(() => roundTrip(p));
  }
});

test('bad transforms, unknown references and duplicate IDs cannot enter the editor', () => {
  for (const patch of [{ x: -2001 }, { y: 2001 }, { yaw: 3601 }, { offset: -1001 }, { width: 0 },
    { length: 6001 }, { height: '5' }, { id: 'bad id' }, { kind: 'toString' }, { asset: 'missing' }]) {
    const p = scene();
    Object.assign(p.objects[0], patch);
    assert.throws(() => roundTrip(p), JSON.stringify(patch));
  }
  for (const field of ['keys', 'objects', 'assets']) {
    const p = scene();
    p[field].push(p[field][0]);
    assert.throws(() => roundTrip(p), field);
  }
});

test('mesh topology, shot properties and text lengths are checked when importing', () => {
  for (const patch of [{ vertices: [[0, 1, 2]] }, { faces: [] }, { faces: [[0, 1, 3]] },
    { faces: [[0, 1, 1]] }, { vertices: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] },
    { vertices: [[0, 0, 0], [1, 1, 0], [0, 0, geometry.LIMITS.coordinate + 1]] },
    { faces: [[0, 1, 1.5]] }, { faces: [[0, 1]] }, { name: 'a'.repeat(121) }]) {
    const p = scene();
    Object.assign(p.assets[0], patch);
    assert.throws(() => roundTrip(p));
  }
  for (const patch of [{ seconds: 0 }, { label: 'a'.repeat(61) }, { caption: 'a'.repeat(161) }, { ease: 'none' }]) {
    const p = scene();
    Object.assign(p.keys[0], patch);
    assert.throws(() => roundTrip(p));
  }
});

test('object, asset and shot limits are inclusive', () => {
  const p = plateau(), shot = timeline.demo()[0];
  p.objects = Array.from({ length: 5000 }, (_, i) => project.make('marina', 0, 0, 'm' + i));
  p.assets = Array.from({ length: 30 }, (_, i) => mesh('a' + i));
  p.keys = Array.from({ length: 120 }, (_, i) => ({ ...shot, id: 'k' + i }));
  assert.deepEqual(roundTrip(p), p);
  for (const field of ['objects', 'assets', 'keys']) {
    const extra = { ...p[field][0], id: 'extra' };
    assert.throws(() => roundTrip({ ...p, [field]: [...p[field], extra] }), field);
  }
});

test('large files and over-budget mesh copies are refused', () => {
  assert.throws(() => project.parse(' '.repeat(16000001)), /16 MB/);
  const large = '水'.repeat(5400000);
  assert.throws(() => project.parse(JSON.stringify({ name: large })), /16 MB/);
  assert.throws(() => project.stringify({ ...plateau(), name: large }), /16 MB/);
  const p = scene();
  p.assets[0].faces = Array(30000).fill([0, 1, 2]);
  p.objects = Array.from({ length: 11 }, (_, i) => ({ ...p.objects[0], id: 'copy' + i }));
  assert.throws(() => roundTrip(p), /geometry/i);
  p.objects.pop();
  assert.equal(roundTrip(p).objects.length, 10);
  p.objects = [];
  p.assets[0].faces.push([0, 1, 2]);
  assert.throws(() => roundTrip(p));
});

test('budget charges full road subdivisions and sparse mesh vertices per instance', () => {
  const road = project.make('road', 0, 0, 'road', { length: 6000, width: 250 });
  assert.doesNotThrow(() => project.budget(Array(5).fill(road), []));
  assert.throws(() => project.budget(Array(6).fill(road), []), /geometry/i);
  const p = scene();
  const vertices = p.assets[0].vertices;
  while (vertices.length < 20000) vertices.push([vertices.length, 0, 0]);
  p.objects = Array.from({ length: 15 }, (_, i) => ({ ...p.objects[0], id: 'sparse' + i }));
  assert.equal(roundTrip(p).objects.length, 15);
  p.objects.push({ ...p.objects[0], id: 'too-many' });
  assert.throws(() => roundTrip(p), /geometry/i);
  p.objects = [];
  vertices.push([20001, 0, 0]);
  assert.throws(() => roundTrip(p), /vertices/i);
});

test('placement checks count submerged and uneven objects and rotated overhangs, ignoring pins', () => {
  const p = plateau();
  p.objects.push(project.make('tree', 0, 0, 'wet', { offset: -12 }));
  p.objects.push(project.make('building', 0, 1965, 'over', { length: 100, width: 10, yaw: 90 }));
  p.objects.push(project.make('marina', -2000, -2000, 'pin', { offset: -100 }));
  p.objects.push(project.make('building', 0, 0, 'tilted', { length: 125, width: 125 }));
  terrain.brush(p.heights, 62.5, 62.5, 'raise', 30, 10);
  assert.deepEqual(project.report(p), { stats: terrain.stats(p.heights), submerged: 1, overhang: 1, uneven: 1 });
  terrain.level(p.heights, p.objects[3]);
  assert.equal(project.report(p).uneven, 0);
});
