"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const timeline = require("../src/timeline.js");
const { sample, validate, duration, demo } = timeline;

function pair(ease = "linear") {
  return [
    { id: "a", label: "Wide", caption: "First", angle: 0, tilt: 0.25,
      zoom: 1, dx: -40, dy: 20, seconds: 4, ease },
    { id: "b", label: "Detail", caption: "Second", angle: 1, tilt: 0.75,
      zoom: 3, dx: 40, dy: -60, seconds: 1, ease: "linear" }
  ];
}

test("classic script and CommonJS expose the same four methods", () => {
  const browser = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../src/timeline.js"), "utf8"), browser);
  assert.equal(globalThis.MidTimeline, timeline);
  assert.deepEqual(Object.keys(browser.MidTimeline).sort(), ["demo", "duration", "sample", "validate"]);
  assert.equal(browser.MidTimeline.duration(browser.MidTimeline.demo()), 12);
});

test("validation returns independent keys with only supported fields", () => {
  const keys = pair();
  Object.assign(keys[0], { id: " a ", extra: {}, tilt: 0.15, zoom: 0.4, dx: -20000, dy: 20000, seconds: 0.25 });
  Object.assign(keys[1], { tilt: 1, zoom: 12, dx: 20000, dy: -20000, seconds: 60 });
  const copy = validate(keys);
  assert.equal(copy[0].id, "a");
  assert.equal(keys[0].id, " a ");
  assert.ok(!("extra" in copy[0]));
  copy[1].angle = 55;
  assert.equal(keys[1].angle, 1);
  assert.equal(duration(copy), 60.25);
});

test("malformed values and duplicate ids fail validation", () => {
  for (const bad of [null, "keys", {}, [null], Array(1)]) assert.throws(() => validate(bad));
  const duplicates = pair();
  duplicates[1].id = " a ";
  assert.throws(() => validate(duplicates), /Camera key 2 has a duplicate id/);
  for (const bad of [
    { id: " " }, { id: 5 }, { label: null }, { caption: {} },
    { angle: Infinity }, { angle: NaN }, { angle: "3" }, { ease: "bounce" },
    { tilt: 0.149 }, { tilt: 1.01 }, { zoom: 0.39 }, { zoom: 12.1 },
    { dx: -20001 }, { dy: 20001 }, { dx: null }, { dy: undefined },
    { seconds: 0.249 }, { seconds: 60.1 }, { seconds: "5" }
  ]) {
    const keys = pair();
    Object.assign(keys[0], bad);
    assert.throws(() => validate(keys), /Camera key 1/);
  }
});

test("linear interpolation keeps the current caption until the next key", () => {
  const keys = pair();
  assert.deepEqual(sample(keys, 1), {
    angle: 0.25, tilt: 0.375, zoom: 1.5, dx: -20, dy: 0,
    index: 0, label: "Wide", caption: "First", done: false
  });
  assert.equal(sample(keys, 3.999).index, 0);
  assert.equal(sample(keys, 4).caption, "Second");
  assert.deepEqual(keys, pair());
});

test("smoothstep eases in and out, hold cuts at the boundary", () => {
  assert.equal(sample(pair("smooth"), 1).angle, 0.15625);
  assert.equal(sample(pair("smooth"), 3).angle, 0.84375);
  assert.deepEqual(sample(pair("hold"), 3.999), sample(pair("hold"), 0));
  assert.equal(sample(pair("hold"), 4).angle, 1);
});

test("rotation uses the short path across both angular seams", () => {
  for (const [a, b, expected] of [[350, 10, 0], [10, 350, 0], [170, -170, 180], [-170, 170, -180]]) {
    const keys = pair();
    keys[0].angle = a * Math.PI / 180;
    keys[1].angle = b * Math.PI / 180;
    const delta = sample(keys, 2).angle - expected * Math.PI / 180;
    assert.ok(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < 1e-12);
    assert.equal(sample(keys, 4).angle, keys[1].angle);
  }
  const keys = pair();
  keys[0].angle = -Number.MAX_VALUE;
  keys[1].angle = Number.MAX_VALUE;
  assert.ok(Number.isFinite(sample(keys, 2).angle));
});

test("empty and single-key tracks, pre-roll, final hold and scrubbing", () => {
  assert.equal(duration(validate([])), 0);
  assert.equal(sample([], 0), null);
  const keys = pair();
  assert.throws(() => sample(keys, NaN));
  assert.deepEqual(sample(keys, -10), sample(keys, 0));
  assert.deepEqual(sample(keys, 4), sample(keys, 4.99));
  assert.deepEqual(sample(keys, 200), { ...sample(keys, 4), done: true });
  assert.equal(sample(keys, duration(keys)).done, true);
  assert.equal(sample(keys, 0).done, false);
  assert.deepEqual(sample([keys[0]], 3), sample(keys, 0));
  assert.equal(sample([keys[0]], 4).done, true);
  keys[0].seconds = 0.4;
  keys[1].seconds = 0.8;
  assert.equal(sample(keys, 1.2).done, true);
});

test("demo starts at the map default and keeps the summit in frame", () => {
  const keys = validate(demo());
  assert.equal(keys.length, 4);
  assert.equal(duration(keys), 12);
  assert.deepEqual([keys[0].angle, keys[0].tilt, keys[0].zoom, keys[0].dx, keys[0].dy], [0.55, 0.59, 1, 0, 0]);
  // Kestrel Cay's highest grid point on the default seed, in metres.
  const [east, north, elevation] = [-578.125, 78.125, 311.448];
  for (let frame = 0; frame <= 360; frame++) {
    const { angle, tilt, zoom, dx, dy, done } = sample(keys, frame / 30);
    const s = Math.sin(angle), c = Math.cos(angle), scale = 2.75 * zoom / 15.625;
    const x = 512 + dx + scale * (east * c + north * s);
    const y = 530 + dy + scale * ((east * s - north * c) * tilt - elevation * Math.sqrt(1 - tilt * tilt));
    assert.ok(x > 200 && x < 824 && y > 200 && y < 824);
    assert.equal(done, frame === 360);
  }
  keys[0].angle = 10;
  assert.equal(demo()[0].angle, 0.55);
});
