"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
require("../src/terrain.js");
require("../src/geometry.js");
const timeline = require("../src/timeline.js");
const story = require("../src/story.js");
const project = require("../src/project.js");

function scene(...events) {
  const p = project.create(0, true);
  p.format = "Midgard-5";
  p.story = { ...story.demo(), branch: "supernatural", delay: 49 };
  p.story.scenes.find[1] = { visual: "island", seconds: 6, caption: "Past the shoal" };
  p.story.radio.supernatural = "Who's still out on deck?";
  p.mission = events.reduce((state, event) => story.next(state, p.story, event), story.initial());
  p.keys = timeline.demo();
  p.heights[128] = 19;
  return p;
}

const roundTrip = p => project.parse(project.stringify(p));
const rig = ["pickup", "surface", "finish"];
const waiting = [...rig, "place", "skip"];

test("story projects preserve shots, map, chosen reveal and elapsed game hours independently", () => {
  const a = scene(...waiting, "day", "day");
  const b = scene(...waiting, "wait", "sleep", "finish");
  b.story.branch = "invasion";
  assert.deepEqual(roundTrip(a), a);
  assert.deepEqual(roundTrip(b), b);
  const loaded = roundTrip(a);
  assert.throws(() => story.next(loaded.mission, loaded.story, "sleep"));
  assert.deepEqual(story.next(loaded.mission, loaded.story, "hour"),
    { phase: "waiting", hours: 49, due: 49 });
  const plain = roundTrip(project.create(0, true));
  assert.equal(plain.format, "Midgard-4");
  assert.ok(!("story" in plain || "mission" in plain));
});

test("undo snapshots keep story data, mission progress and camera keys isolated", () => {
  const p = scene(...waiting);
  const before = project.snapshot(p);
  p.story.scenes.find[1].caption = "Changed";
  p.story.scenes.case.pop();
  p.story.radio.invasion = "";
  p.story.objectives.supernatural = "Go outside.";
  p.mission.hours++;
  p.keys[0].angle = 0;
  assert.deepEqual(before, scene(...waiting));
});

test("loading mid-scene restores the interaction before it, including a late wake-up", () => {
  for (const [events, action, phase] of [
    [["pickup"], "surface", "submerged"],
    [rig, "place", "rig"],
    [[...waiting, "day", "day", "day"], "sleep", "waiting"]
  ]) {
    const active = scene(...events, action);
    const restored = roundTrip(active);
    assert.equal(restored.mission.phase, phase);
    assert.deepEqual(restored, scene(...events));
    assert.deepEqual(story.next(restored.mission, restored.story, action), active.mission);
  }
});

test("loading a story project requires a valid story and matching mission checkpoint", () => {
  const p = scene(...waiting, "day");
  for (const bad of [
    { story: undefined }, { mission: undefined }, { story: null }, { mission: null },
    { story: { ...p.story, delay: 48 } }, { story: { ...p.story, scenes: {} } },
    { mission: { ...p.mission, phase: "wake" } }, { mission: { ...p.mission, due: null } }
  ]) assert.throws(() => roundTrip({ ...p, ...bad }));
});
