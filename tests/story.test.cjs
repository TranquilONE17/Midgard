"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const story = require("../src/story.js");
const { demo, validate, duration, sample, initial, validateState, next } = story;

test("the browser script and CommonJS expose the same independent story model", () => {
  const browser = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../src/story.js"), "utf8"), browser);
  assert.equal(globalThis.MidStory, story);
  assert.deepEqual(Object.keys(browser.MidStory).sort(), Object.keys(story).sort());
  assert.deepEqual(JSON.parse(JSON.stringify(browser.MidStory.demo())), demo());
  assert.deepEqual(validate(demo()), demo());
  assert.deepEqual(["find", "case", "wake"].map(id => duration(demo(), id)), [9, 12, 16]);
});

test("validation copies the editable fields, trims dialogue and strips unrelated data", () => {
  const s = demo();
  s.scenes.case[0].visual = "island";
  s.scenes.case[0].extra = 5;
  s.radio.invasion = "  Don't answer…  ";
  s.radio.supernatural = " ";
  s.objectives.invasion = "  Turn the lights off!  ";
  s.objectives.third = "Not an option";
  s.extra = {};
  const clean = validate(s);
  assert.deepEqual(clean.radio, { invasion: "Don't answer…", supernatural: "" });
  assert.equal(clean.objectives.invasion, "Turn the lights off!");
  assert.equal(clean.scenes.case[0].visual, "island");
  assert.ok(!("extra" in clean || "extra" in clean.scenes.case[0] || "third" in clean.objectives));
  clean.scenes.case[0].visual = "ring";
  assert.equal(s.scenes.case[0].visual, "island");
  assert.equal(s.radio.invasion, "  Don't answer…  ");
  assert.equal(demo().scenes.case[0].visual, "cabin");
});

test("invalid input, unsupported branches, missing fields and broken tracks are rejected", () => {
  for (const value of [null, 0, true, [], {}, "Midgard-Story-1"]) assert.throws(() => validate(value));
  for (const bad of [
    { format: "Midgard-Story-2" }, { title: " " }, { title: "x".repeat(81) },
    { branch: "__proto__" }, { delay: -1 }, { delay: 721 }, { delay: 2.5 }, { delay: "48" },
    { scenes: {} }, { scenes: [] }, { objectives: null }, { radio: "Talk" }
  ]) assert.throws(() => validate({ ...demo(), ...bad }));
  for (const field of ["objectives", "radio"]) {
    for (const value of [3, null, undefined, "x".repeat(field === "radio" ? 161 : 121)]) {
      const s = demo();
      s[field].supernatural = value;
      assert.throws(() => validate(s));
    }
  }
  for (const shots of [[], Array(2), Array(25).fill(demo().scenes.find[0]), {}, [null]]) {
    const s = demo();
    s.scenes.find = shots;
    assert.throws(() => validate(s));
  }
  for (const bad of [
    { visual: "other" }, { caption: {} }, { caption: "x".repeat(161) },
    { seconds: "3" }, { seconds: 0.24 }, { seconds: 60.01 }, { seconds: Infinity }, { seconds: NaN }
  ]) {
    const s = demo();
    Object.assign(s.scenes.wake[1], bad);
    assert.throws(() => validate(s), /wake shot 2/);
  }
});

test("shot count, shot lengths and two-minute recording budget are inclusive", () => {
  const s = demo();
  s.scenes.wake = Array(24).fill({ visual: "case", seconds: 0.25, caption: "" });
  s.scenes.find = Array(2).fill({ visual: "island", seconds: 60, caption: "x".repeat(160) });
  s.scenes.case.length = 1;
  assert.equal(duration(validate(s), "find"), 120);
  assert.equal(sample(s, "find", 90).progress, 0.5);
  s.scenes.find.push(s.scenes.case[0]);
  assert.throws(() => validate(s), /two minutes/);
});

test("scrubbing is deterministic before, across and after a cut", () => {
  const s = demo();
  assert.deepEqual(sample(s, "find", -1), {
    visual: "ring", caption: "", branch: "invasion", time: 0, index: 0, progress: 0, done: false
  });
  assert.equal(sample(s, "find", 1.999).index, 0);
  assert.equal(sample(s, "find", 2).index, 1);
  assert.equal(sample(s, "find", 4).progress, 0.5);
  assert.deepEqual(sample(s, "find", 50), {
    visual: "signal", caption: "You see that out there?", branch: "invasion", time: 9,
    index: 2, progress: 1, done: true
  });
  assert.equal(sample(s, "find", 2).progress, 0);
  s.scenes.find[0].seconds = 0.4;
  s.scenes.find[1].seconds = 0.8;
  assert.equal(sample(s, "find", 1.2).index, 2);
  assert.equal(sample(s, "find", 1.2).progress, 0);
  assert.throws(() => sample(s, "case", NaN));
  assert.throws(() => sample(s, "unknown", 1));
  assert.throws(() => duration(s, "__proto__"));
});

test("only an exact radio cue resolves, using the configured reveal", () => {
  const s = demo();
  for (const branch of ["invasion", "supernatural"]) {
    s.branch = branch;
    assert.equal(sample(s, "wake", 6).caption, s.radio[branch]);
    assert.equal(sample(s, "wake", 6).branch, branch);
    assert.equal(sample(s, "wake", 13).caption, "");
    assert.equal(s.scenes.wake[2].caption, "{radio}");
  }
  s.scenes.wake[2].caption = "Keep {radio} literal";
  assert.equal(sample(s, "wake", 9).caption, "Keep {radio} literal");
});

const run = (s, ...events) => events.reduce((state, event) => next(state, s, event), initial());
const rig = ["pickup", "surface", "finish"];
const waiting = [...rig, "place", "finish"];

test("pickup is unique, surface is mandatory and cancelling any scene restores its checkpoint", () => {
  const s = demo();
  assert.deepEqual(initial(), { phase: "wreck", hours: 0, due: null });
  const underwater = run(s, "pickup");
  assert.equal(underwater.phase, "submerged");
  assert.throws(() => next(underwater, s, "pickup"));
  assert.throws(() => next(underwater, s, "skip"));
  for (const [events, action, phase] of [
    [["pickup"], "surface", "find"], [rig, "place", "case"], [[...waiting, "wait"], "sleep", "wake"]
  ]) {
    const checkpoint = Object.freeze(run(s, ...events));
    const active = next(checkpoint, s, action);
    assert.equal(active.phase, phase);
    assert.deepEqual(next(active, s, "cancel"), checkpoint);
    assert.deepEqual(next(active, s, "finish"), next(active, s, "skip"));
  }
});

test("elapsed hours never trigger wake automatically or rewrite an existing deadline", () => {
  const s = demo();
  const state = run(s, ...waiting, "day", "hour");
  assert.deepEqual(state, { phase: "waiting", hours: 25, due: 48 });
  for (const event of ["sleep", "place", "skip", "finish", "pickup", "cancel", "invalid"])
    assert.throws(() => next(state, s, event));
  const late = next(state, s, "day");
  assert.deepEqual(late, { phase: "waiting", hours: 49, due: 48 });
  assert.deepEqual(next(late, s, "wait"), late);
  assert.equal(next(late, s, "sleep").phase, "wake");
  for (const delay of [0, 1, 720]) {
    const edited = validate({ ...s, delay });
    assert.deepEqual(run(edited, ...waiting, "wait"), { phase: "waiting", hours: delay, due: delay });
    assert.equal(run(edited, ...waiting, "wait", "sleep").phase, "wake");
  }
});

test("both reveal paths survive a save cycle and finish exactly once", () => {
  for (const branch of ["invasion", "supernatural"]) {
    const s = { ...demo(), branch };
    const saved = JSON.parse(JSON.stringify({ story: s, state: run(s, ...waiting, "day") }));
    const restored = validate(saved.story);
    const state = validateState(saved.state, restored);
    const wake = next(next(state, restored, "day"), restored, "sleep");
    const result = next(wake, restored, "finish");
    assert.equal(restored.branch, branch);
    assert.deepEqual(result, { phase: "complete", hours: 48, due: 48 });
    assert.deepEqual(result, run(s, "pickup", "surface", "skip", "place", "skip", "wait", "sleep", "skip"));
    for (const event of ["finish", "skip", "sleep", "day", "pickup", "cancel"])
      assert.throws(() => next(result, restored, event));
  }
});

test("invalid saved clocks and checkpoints fail before a mission can advance", () => {
  const s = demo();
  const w = run(s, ...waiting);
  assert.deepEqual(validateState({ ...w, ignored: [] }, s), w);
  for (const bad of [
    null, {}, { ...w, phase: "constructor" }, { ...w, hours: -1 }, { ...w, hours: NaN },
    { ...w, hours: "48" }, { ...w, hours: 2.2 }, { ...w, due: 47 }, { ...w, due: null },
    { ...w, phase: "wake" }, { ...w, phase: "complete" }, { ...w, phase: "case" },
    { ...initial(), hours: 1 }
  ]) assert.throws(() => validateState(bad, s));
  assert.throws(() => next({ ...w, hours: Number.MAX_SAFE_INTEGER }, s, "hour"));
});
