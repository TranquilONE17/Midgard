// Each key owns the time and transition to its successor. The last key holds.
(function () {
  "use strict";

  const limits = {
    tilt: [0.15, 1],
    zoom: [0.4, 12],
    dx: [-20000, 20000],
    dy: [-20000, 20000],
    seconds: [0.25, 60]
  };

  function validate(keys) {
    if (!Array.isArray(keys)) throw new TypeError("Expected a camera key array.");
    const ids = new Set();
    return Array.from(keys, (key, index) => {
      const where = "Camera key " + (index + 1);
      if (!key || typeof key !== "object" || Array.isArray(key)) {
        throw new TypeError(where + " must be an object.");
      }
      if (typeof key.id !== "string" || !key.id.trim()) throw new TypeError(where + " needs an id.");
      const id = key.id.trim();
      if (ids.has(id)) throw new Error(where + " has a duplicate id.");
      ids.add(id);
      if (typeof key.label !== "string" || typeof key.caption !== "string") {
        throw new TypeError(where + " needs a text label and caption.");
      }
      if (!Number.isFinite(key.angle)) throw new TypeError(where + " needs a finite angle.");
      if (!["linear", "smooth", "hold"].includes(key.ease)) {
        throw new TypeError(where + " easing must be linear, smooth or hold.");
      }
      const clean = { id, label: key.label, caption: key.caption, angle: key.angle, ease: key.ease };
      for (const field of Object.keys(limits)) {
        const value = key[field];
        const [min, max] = limits[field];
        if (!Number.isFinite(value) || value < min || value > max) {
          throw new RangeError(where + " " + field + " must be between " + min + " and " + max + ".");
        }
        clean[field] = value;
      }
      return clean;
    });
  }

  function duration(keys) {
    return keys.reduce((total, key) => total + key.seconds, 0);
  }

  function rotate(a, b, f) {
    if (Math.abs(b - a) <= Math.PI) return a + (b - a) * f;
    // Reduce separately for wraparound, including angles too large to subtract.
    const start = Math.atan2(Math.sin(a), Math.cos(a));
    let turn = Math.atan2(Math.sin(b), Math.cos(b)) - start;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    return start + turn * f;
  }

  // Validate once at import/edit time. Playback and scrubbing use the same clock.
  function sample(keys, seconds) {
    if (!keys.length) return null;
    if (!Number.isFinite(seconds)) throw new TypeError("Playback time must be finite.");
    const time = Math.max(0, seconds);
    let start = 0;
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index];
      const end = start + key.seconds;
      // Treat a one-ulp rounding error in summed decimal durations as a cut.
      const ended = end - time <= Number.EPSILON * end;
      const next = keys[index + 1];
      if (ended && next) {
        start = end;
        continue;
      }
      let f = 0;
      if (next && key.ease !== "hold") {
        f = Math.max(0, Math.min(1, (time - start) / key.seconds));
        if (key.ease === "smooth") f = f * f * (3 - 2 * f);
      }
      const mix = field => f ? key[field] + (next[field] - key[field]) * f : key[field];
      return {
        angle: f ? rotate(key.angle, next.angle, f) : key.angle,
        tilt: mix("tilt"), zoom: mix("zoom"), dx: mix("dx"), dy: mix("dy"),
        index, label: key.label, caption: key.caption, done: ended
      };
    }
  }

  function demo() {
    return [
      { id: "cay", label: "Kestrel Cay", angle: 0.55, tilt: 0.59, zoom: 1,
        dx: 0, dy: 0, seconds: 3, ease: "smooth", caption: "Kestrel Cay" },
      { id: "approach", label: "Approach", angle: 0.08, tilt: 0.64, zoom: 2.2,
        dx: 125, dy: 120, seconds: 4, ease: "smooth", caption: "" },
      { id: "summit", label: "Summit", angle: -0.76, tilt: 0.47, zoom: 3.25,
        dx: 332, dy: 55, seconds: 3, ease: "smooth", caption: "" },
      { id: "coast", label: "Coastline", angle: -1.4, tilt: 0.68, zoom: 1.36,
        dx: 40, dy: 0, seconds: 2, ease: "hold", caption: "" }
    ];
  }

  const api = Object.freeze({ validate, duration, sample, demo });
  globalThis.MidTimeline = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
