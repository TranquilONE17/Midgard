// A story is authored data. Sampling a shot never advances a mission checkpoint.
(function () {
  "use strict";

  const format = "Midgard-Story-1";
  const branches = ["invasion", "supernatural"];
  const scenes = ["find", "case", "wake"];
  const visuals = ["ring", "horizon", "signal", "cabin", "case", "pulse", "dark", "reveal", "aftermath", "island"];

  function demo() {
    const shot = (visual, seconds, caption = "") => ({ visual, seconds, caption });
    return {
      format, title: "The Abyssal Signal", branch: "invasion", delay: 48,
      scenes: {
        find: [shot("ring", 2), shot("horizon", 4), shot("signal", 3, "You see that out there?")],
        case: [shot("cabin", 3), shot("case", 2), shot("pulse", 4), shot("cabin", 3)],
        wake: [shot("dark", 3), shot("cabin", 3), shot("reveal", 7, "{radio}"), shot("aftermath", 3)]
      },
      radio: {
        invasion: "Kill the deck lights. They’re following us.",
        supernatural: "I’ve got the whole crew here. Who’s outside your room?"
      },
      objectives: { invasion: "Reach the breaker panel.", supernatural: "Check the corridor camera." }
    };
  }

  function check(condition, message) {
    if (!condition) throw new Error(message);
  }

  function record(value, name) {
    check(value && typeof value === "object" && !Array.isArray(value), name + " must be an object.");
  }

  function text(value, limit, name, required = false) {
    check(typeof value === "string" && value.length <= limit && (!required || value.trim()),
      name + " must contain " + (required ? "1 to " : "at most ") + limit + " characters.");
    return value;
  }

  function validate(story) {
    record(story, "Story");
    check(story.format === format, "Expected a " + format + " story.");
    check(branches.includes(story.branch), "Select an invasion or supernatural reveal.");
    check(Number.isInteger(story.delay) && story.delay >= 0 && story.delay <= 720,
      "Delay must be a whole number of hours from 0 to 720.");
    record(story.scenes, "Scenes");
    record(story.radio, "Radio lines");
    record(story.objectives, "Objectives");
    const clean = {
      format, title: text(story.title, 80, "Story title", true), branch: story.branch,
      delay: story.delay, scenes: {}, radio: {}, objectives: {}
    };
    for (const branch of branches) {
      clean.radio[branch] = text(story.radio[branch], 160, branch + " radio line").trim();
      clean.objectives[branch] = text(story.objectives[branch], 120, branch + " objective", true).trim();
    }
    for (const scene of scenes) {
      const shots = story.scenes[scene];
      check(Array.isArray(shots) && shots.length >= 1 && shots.length <= 24,
        "Scene " + scene + " needs 1 to 24 shots.");
      clean.scenes[scene] = Array.from(shots, (shot, index) => {
        const where = scene + " shot " + (index + 1);
        record(shot, where);
        const { visual, seconds, caption } = shot;
        check(visuals.includes(visual), "Unknown visual in " + where + ".");
        check(Number.isFinite(seconds) && seconds >= 0.25 && seconds <= 60,
          where + " must last 0.25 to 60 seconds.");
        return { visual, seconds, caption: text(caption, 160, where + " caption") };
      });
      check(duration(clean, scene) <= 120, "Scene " + scene + " exceeds two minutes.");
    }
    return clean;
  }

  function track(story, scene) {
    check(scenes.includes(scene), "Unknown story scene.");
    return story.scenes[scene];
  }

  function duration(story, scene) {
    return track(story, scene).reduce((sum, shot) => sum + shot.seconds, 0);
  }

  // Both playback and recording use absolute scene time and local shot progress.
  function sample(story, scene, seconds) {
    check(Number.isFinite(seconds), "Playback time must be finite.");
    const shots = track(story, scene);
    const time = Math.max(0, Math.min(seconds, duration(story, scene)));
    let start = 0;
    for (let index = 0; index < shots.length; index++) {
      const shot = shots[index];
      const end = start + shot.seconds;
      // Match the camera timeline's handling of decimal cuts (e.g. 0.4 + 0.8).
      const done = end - time <= Number.EPSILON * end;
      if (done && index + 1 < shots.length) {
        start = end;
        continue;
      }
      const { branch } = story;
      const caption = shot.caption === "{radio}" ? story.radio[branch] : shot.caption;
      const progress = done ? 1 : Math.max(0, (time - start) / shot.seconds);
      return { visual: shot.visual, caption, branch, progress, time, index, done };
    }
  }

  function initial() {
    return { phase: "wreck", hours: 0, due: null };
  }

  function validateState(state, story) {
    record(state, "Mission state");
    const { phase, hours, due } = state;
    check(Number.isSafeInteger(hours) && hours >= 0, "Invalid elapsed game hours.");
    if (["wreck", "submerged", "find", "rig", "case"].includes(phase)) {
      check(hours === 0 && due === null, "The case has not been completed yet.");
    } else {
      check(["waiting", "wake", "complete"].includes(phase), "Unknown mission checkpoint.");
      check(Number.isInteger(due) && due >= 0 && due <= 720 && due === story.delay,
        "The saved deadline does not match this story.");
      check(phase === "waiting" || hours >= due, "The wake-up cannot precede its deadline.");
    }
    return { phase, hours, due };
  }

  // The deadline starts when the case is committed. Only deliberate sleep starts
  // the reveal. Cancel restores the last interaction without undoing a pickup.
  function next(state, story, event) {
    const out = validateState(state, story);
    const { phase, hours, due } = out;
    if (phase === "wreck" && event === "pickup") out.phase = "submerged";
    else if (phase === "submerged" && event === "surface") out.phase = "find";
    else if (phase === "rig" && event === "place") out.phase = "case";
    else if (scenes.includes(phase) && event === "cancel") {
      out.phase = { find: "submerged", case: "rig", wake: "waiting" }[phase];
    } else if (scenes.includes(phase) && (event === "finish" || event === "skip")) {
      out.phase = { find: "rig", case: "waiting", wake: "complete" }[phase];
      if (phase === "case") out.due = hours + story.delay;
    } else if (phase === "waiting" && (event === "hour" || event === "day")) {
      out.hours += event === "hour" ? 1 : 24;
    } else if (phase === "waiting" && event === "wait") {
      out.hours = Math.max(hours, due);
    } else if (phase === "waiting" && event === "sleep") {
      check(hours >= due, "Wait until the delay has elapsed before sleeping at the rig.");
      out.phase = "wake";
    } else {
      throw new Error("That action is unavailable at this checkpoint.");
    }
    return validateState(out, story);
  }

  const api = Object.freeze({ demo, validate, duration, sample, initial, validateState, next });
  globalThis.MidStory = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
