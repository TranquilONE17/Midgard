/* Shared world geometry for the editor, layout export and Wavefront exporter.
   Metres, Z up, north +Y. Grid rows run north to south. */
(function () {
  'use strict';
  const N = 257, HALF = 2000, STEP = 4000 / (N - 1);
  const PINS = new Set(['marina', 'outpost', 'airstrip', 'lighthouse']);
  const LIMITS = Object.freeze({ bytes: 4 * 1024 * 1024, vertices: 20000, faces: 30000, polygon: 64, coordinate: 1e7 });

  // Bilinear height at a world position, holding boundary values past the map edge.
  function sample(H, x, y) {
    const u = Math.min(N - 1, Math.max(0, (HALF + x) / STEP));
    const v = Math.min(N - 1, Math.max(0, (HALF - y) / STEP));
    const i = Math.min(N - 2, Math.floor(u)), j = Math.min(N - 2, Math.floor(v));
    const p = j * N + i, a = u - i, b = v - j;
    return ((1 - a) * H[p] + a * H[p + 1]) * (1 - b)
         + ((1 - a) * H[p + N] + a * H[p + N + 1]) * b;
  }

  function bounds(vertices) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of vertices) {
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], p[i]);
        max[i] = Math.max(max[i], p[i]);
      }
    }
    return { min, max };
  }

  // Conservative budget before expanding the mesh, including road edge cuts.
  function cost(o, assets = []) {
    if (PINS.has(o.kind)) return 0;
    if (o.kind === 'building') return 12;
    if (o.kind === 'tree') return 56;
    if (o.kind === 'road') {
      const l = o.length / STEP, w = o.width / STEP;
      // Interior lattice points fit within the rectangle padded by half a cell
      // diagonal on each side. Each edge crosses at most three grid families.
      const interior = (l + Math.SQRT2) * (w + Math.SQRT2);
      const boundary = 4 * Math.SQRT2 * (l + w) + 16;
      // Four triangles per top vertex cover both surfaces and the rim. Reserve
      // another half of that cost for clipping and vertex-index bookkeeping.
      return Math.ceil(4 * (interior + boundary) * 1.5);
    }
    if (o.kind === 'mesh') {
      const asset = assets.find(a => a.id === o.asset);
      if (!asset) throw Error('Missing mesh asset.');
      return Math.max(asset.vertices.length, asset.faces.length);
    }
    throw Error('Unknown placement kind.');
  }

  // Clip the pavement footprint directly against the same southwest-to-northeast
  // triangles that are drawn and exported. No hills can poke through a long span.
  function pavement(o, H, corners) {
    const vertices = [], faces = [], ids = new Map(), rim = new Map();
    const eps = 1e-9;
    function clip(poly, distance) {
      const out = [];
      if (!poly.length) return out;
      let a = poly[poly.length - 1], da = distance(a);
      for (const b of poly) {
        const db = distance(b);
        if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
          const t = da / (da - db);
          out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
        if (db >= -eps) out.push(b);
        a = b;
        da = db;
      }
      return out;
    }
    // Sweep narrow strips first to avoid visiting empty cells on diagonals.
    function strips(poly, axis, visit) {
      if (poly.length < 3) return;
      const coords = poly.map(p => p[axis]);
      const start = Math.floor(Math.min(...coords)), end = Math.ceil(Math.max(...coords));
      for (let i = start; i < end; i++) {
        const strip = clip(clip(poly, p => p[axis] - i), p => i + 1 - p[axis]);
        if (strip.length > 2) visit(strip, i);
      }
    }
    function vertex([u, v]) {
      const key = Math.round(u * 1e8) + ',' + Math.round(v * 1e8);
      if (ids.has(key)) return ids.get(key);
      const x = u * STEP, y = v * STEP;
      const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
      const sw = sample(H, a * STEP, b * STEP);
      const ne = sample(H, (a + 1) * STEP, (b + 1) * STEP);
      const other = s > t ? sample(H, (a + 1) * STEP, b * STEP) : sample(H, a * STEP, (b + 1) * STEP);
      const z = sw * (1 - Math.max(s, t)) + ne * Math.min(s, t) + other * Math.abs(s - t);
      const id = vertices.push([x, y, z + (o.offset ?? 0) + o.height]) - 1;
      ids.set(key, id);
      return id;
    }
    function add(poly) {
      if (poly.length < 3) return;
      const indexes = Array.from(new Set(poly.map(vertex)));
      if (indexes.length < 3) return;
      for (let i = 1; i < indexes.length - 1; i++) faces.push([indexes[0], indexes[i], indexes[i + 1]]);
      if (!o.height) return;
      for (let i = 0; i < indexes.length; i++) {
        const a = indexes[i], b = indexes[(i + 1) % indexes.length];
        if (!rim.delete(b + '/' + a)) rim.set(a + '/' + b, [a, b]);
      }
    }
    strips(corners, 1, (row, j) => strips(row, 0, (cell, i) => {
      const d = j - i;
      add(clip(cell, p => p[1] - p[0] - d));
      add(clip(cell, p => d - p[1] + p[0]));
    }));
    if (o.height) {
      const n = vertices.length, m = faces.length;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = vertices[i];
        vertices.push([x, y, z - o.height]);
      }
      for (let i = 0; i < m; i++) {
        const [a, b, c] = faces[i];
        faces.push([a + n, c + n, b + n]);
      }
      for (const [a, b] of rim.values()) faces.push([a + n, b + n, b], [a + n, b, a]);
    }
    return { vertices, faces };
  }

  // World-space vertices and zero-based triangles. Markers are layout-only.
  function shape(o, H, assets = []) {
    const vertices = [], faces = [], result = { vertices, faces };
    if (PINS.has(o.kind)) return result;
    const { x, y, length: l, width: w, height: h, offset = 0, yaw = 0 } = o;
    if (![x, y, l, w, h, yaw, offset].every(Number.isFinite) || l <= 0 || w <= 0 || h < 0 ||
        Math.max(Math.abs(x), Math.abs(y)) > HALF || Math.max(l, w, h) > 6000) {
      throw Error('Invalid placement dimensions or transform.');
    }
    const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const base = sample(H, x, y) + offset;
    function point(a, b, z) {
      return vertices.push([x + c * a - s * b, y + s * a + c * b, base + z]) - 1;
    }
    function quad(a, b, c, d) {
      faces.push([a, b, c], [a, c, d]);
    }
    if (o.kind === 'road') {
      const corners = [[-l,-w],[l,-w],[l,w],[-l,w]].map(([a,b]) =>
        [(x + (c * a - s * b) / 2) / STEP, (y + (s * a + c * b) / 2) / STEP]);
      return pavement(o, H, corners);
    } else if (o.kind === 'building') {
      for (const z of [h, 0]) {
        point(-l/2, -w/2, z); point(l/2, -w/2, z);
        point(l/2, w/2, z); point(-l/2, w/2, z);
      }
      quad(0, 1, 2, 3);
      quad(4, 7, 6, 5);
      for (let a = 0; a < 4; a++) {
        const b = (a + 1) % 4;
        quad(a + 4, b + 4, b, a);
      }
    } else if (o.kind === 'tree') {
      // Faceted trunk and two overlapping crowns. All three parts are capped.
      function ring(radius, z) {
        return Array.from({ length: 8 }, (_, i) => {
          const a = i * Math.PI / 4;
          return point(l * radius * Math.cos(a), w * radius * Math.sin(a), z * h);
        });
      }
      function cap(ring, up) {
        for (let i = 1; i < 7; i++) {
          const f = [ring[0], ring[i], ring[i + 1]];
          faces.push(up ? f : f.reverse());
        }
      }
      const foot = ring(.067, 0), trunk = ring(.05, .38);
      cap(foot, false);
      cap(trunk, true);
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        quad(foot[i], foot[j], trunk[j], trunk[i]);
      }
      for (const [radius, z, tip] of [[.5, .22, .79], [.365, .51, 1]]) {
        const rim = ring(radius, z), apex = point(0, 0, h * tip);
        cap(rim, false);
        for (let i = 0; i < 8; i++) faces.push([rim[i], rim[(i + 1) % 8], apex]);
      }
    } else if (o.kind === 'mesh') {
      const mesh = assets.find(a => a.id === o.asset);
      if (!mesh) throw Error('Missing mesh asset.');
      const { min, max } = bounds(mesh.vertices);
      function unit(p, k) {
        if (max[k] === min[k]) return k === 2 ? 0 : .5;
        return (p[k] - min[k]) / (max[k] - min[k]);
      }
      for (const v of mesh.vertices) {
        point((unit(v, 0) - .5) * l, (unit(v, 1) - .5) * w, unit(v, 2) * h);
      }
      for (const f of mesh.faces) faces.push(f.slice());
    } else {
      throw Error('Unknown placement kind.');
    }
    return result;
  }

  // Compact placement manifest. Only reference IDs leave the asset library.
  function layout(project) {
    return {
      schema: 'midgard-layout-1', name: project.name, units: 'meters', up: 'Z', north: '+Y',
      origin: 'map center', rotation: 'degrees CCW from +X', spacing: STEP, size: [4000, 4000],
      objects: project.objects.map(o => ({
        id: o.id, kind: o.kind,
        asset: PINS.has(o.kind) ? 'site:' + o.kind : (o.asset || o.kind),
        position: [o.x, o.y, sample(project.heights, o.x, o.y) + (o.offset ?? 0)],
        offset: o.offset ?? 0, yaw: o.yaw ?? 0, heading: o.yaw ?? 0,
        length: o.length ?? 0, width: o.width ?? 0, height: o.height ?? 0
      }))
    };
  }

  const safeLabel = value => String(value).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
  // Wavefront OBJ uses one-based vertex indices across every group.
  function obj(project) {
    const H = project.heights;
    if (!H || H.length !== N * N || !H.every(Number.isFinite)) throw Error('Invalid terrain.');
    const lines = ['# Midgard | meters | Z up | north +Y', 'o Terrain', 'g Terrain'];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        lines.push('v ' + (i * STEP - HALF) + ' ' + (HALF - j * STEP) + ' ' + H[j * N + i].toFixed(5));
      }
    }
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i + 1, b = a + N;
        lines.push('f ' + a + ' ' + b + ' ' + (a + 1), 'f ' + (a + 1) + ' ' + b + ' ' + (b + 1));
      }
    }
    let start = H.length + 1;
    project.objects.forEach((o, i) => {
      const mesh = shape(o, H, project.assets);
      if (!mesh.vertices.length) return;
      const label = o.kind + '_' + (i + 1) + '_' + safeLabel(o.id);
      lines.push('o ' + label, 'g ' + label);
      for (const v of mesh.vertices) lines.push('v ' + v.map(x => x.toFixed(6)).join(' '));
      for (const [a, b, c] of mesh.faces) lines.push('f ' + (start + a) + ' ' + (start + b) + ' ' + (start + c));
      start += mesh.vertices.length;
    });
    return lines.join('\n') + '\n';
  }

  // Ear clipping on the most stable coordinate plane preserves concave outlines.
  function triangulate(vertices, ids, fail) {
    const points = ids.map(i => vertices[i]);
    const normal = [0, 0, 0];
    for (let i = 0; i < ids.length; i++) {
      const p = points[i], q = points[(i + 1) % ids.length];
      for (let k = 0; k < 3; k++) normal[k] += (p[k] - q[k]) * (p[(k + 1) % 3] + q[(k + 1) % 3]);
    }
    const axis = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
    if (!normal[axis]) fail('Degenerate face');
    if (ids.length === 3) return [ids];
    const winding = Math.sign(normal[axis]), Y = (axis + 1) % 3;
    const poly = points.map((v, i) => ({ id: ids[i], x: v[axis], y: v[Y] }));
    function turn(a, b, c) {
      return winding * ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    }
    const triangles = [];
    while (poly.length > 3) {
      let found = false;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[(i + poly.length - 1) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length];
        if (turn(a, b, c) <= 0) continue;
        if (poly.some(p => p !== a && p !== b && p !== c &&
            turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0)) continue;
        triangles.push([a.id, b.id, c.id]);
        poly.splice(i, 1);
        found = true;
        break;
      }
      if (!found) fail('Invalid polygon');
    }
    if (turn(...poly) <= 0) fail('Invalid polygon');
    triangles.push(poly.map(p => p.id));
    return triangles;
  }

  // Read geometry only. Never follow material references, includes, or paths.
  function parseOBJ(text, id, name) {
    if (typeof text !== 'string' || text.length > LIMITS.bytes || new TextEncoder().encode(text).length > LIMITS.bytes) {
      throw Error('OBJ exceeds 4 MiB.');
    }
    const vertices = [], faces = [];
    let line = 0;
    function fail(reason) { throw Error('OBJ line ' + line + ': ' + reason + '.'); }
    for (let row of text.split(/\r\n?|\n/)) {
      line++;
      row = row.split('#', 1)[0].trim();
      if (!/^(v|f)(?:\s|$)/.test(row)) continue;
      if (row.length > 8192) fail('Line too long');
      const parts = row.split(/\s+/), command = parts.shift();
      if (command === 'v') {
        if (vertices.length >= LIMITS.vertices) fail('Maximum 20,000 vertices');
        const xyz = parts.slice(0, 3);
        if (xyz.length !== 3 || xyz.some(n => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(n) ||
            !Number.isFinite(+n) || Math.abs(+n) > LIMITS.coordinate)) fail('Invalid coordinate');
        vertices.push(xyz.map(Number));
      } else {
        if (parts.length < 3 || parts.length > LIMITS.polygon) fail('Expected 3–64 corners per polygon');
        if (faces.length + parts.length - 2 > LIMITS.faces) fail('Maximum 30,000 triangles');
        const ids = parts.map(token => {
          if (!/^[+-]?\d+(?:\/(?:[+-]?\d+|(?:[+-]?\d+)?\/[+-]?\d+))?$/.test(token)) fail('Invalid face token');
          const n = Number(token.split('/', 1)[0]);
          const i = n < 0 ? vertices.length + n : n - 1;
          if (i < 0 || i >= vertices.length) fail('Vertex index out of range');
          return i;
        });
        if (new Set(ids).size !== ids.length) fail('Repeated face vertex');
        faces.push(...triangulate(vertices, ids, fail));
      }
    }
    if (!faces.length) throw Error('OBJ contains no usable faces.');
    return { id, name, vertices, faces };
  }

  const api = Object.freeze({ sample, shape, obj, layout, parseOBJ, bounds, cost, LIMITS });
  globalThis.MidGeometry = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
