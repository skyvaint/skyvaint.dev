"use strict";
/* ==========================================================================
   Ink: the strokes from skyvaint's Discord banner, drawn by code.
   Solid white, thick where they bend, with hairlines beside them, twigs, rings
   and specks. They are redrawn 14 times a second like a cartoon, and each one
   leaves a grey ghost that thins out. assets/mesh.js puts them into the dark
   between two pages.
   Places are in half screen heights from the middle, y up.
   ========================================================================== */
window.Strokes = (() => {
  const FPS = 14, STEP = .025, TAU = Math.PI * 2; let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, between = (a, b) => a + (b - a) * rnd(), flip = () => (rnd() < .5 ? -1 : 1), clamp = (v) => Math.min(1, Math.max(0, v)), hash = (i, f) => { const v = Math.sin(i * 127.1 + f * 311.7) * 43758.5453; return v - Math.floor(v); };

  /* one stroke: where it goes, and how thick it is to its left and to its right */
  function stroke(x, y, angle, length, width, wild = 1, twigs = 0) {
    const n = Math.max(3, Math.round(length / STEP)), bellies = between(.7, 2.3), lean = between(0, 3), skew = between(.65, 1.5), path = []; let a = angle, turn = 0, jolt = 0, left = 0, swell = 0, notch = 0, side = 1;
    for (let i = 0; i <= n; i++) {
      const k = i / n; turn = turn * .9 + (rnd() - .5) * wild * 1.7; if (!left && rnd() < .03 * wild) { left = 3; jolt = flip() * between(.15, .42); }
      const bend = (turn + (angle - a) * 1.1) * STEP + (left ? jolt : 0); if (left) { left--; swell += Math.abs(jolt) * 1.3; } swell *= .86; if (notch) notch--; else if (rnd() < .045) { notch = 2 + rnd() * 5 | 0; side = flip(); } // torn edges
      const thick = width * .5 * Math.max(0, Math.sin(Math.PI * k ** skew)) ** .7 * (.2 + .8 * Math.abs(Math.sin(k * bellies * Math.PI + lean)) ** 1.8) * (1 + swell);
      path.push({ x, y, a, l: thick * (notch && side > 0 ? .55 : 1), r: thick * (notch && side < 0 ? .55 : 1) }); a += bend; x += Math.cos(a) * STEP; y += Math.sin(a) * STEP;
    }
    return { path, arms: Array.from({ length: twigs }, () => { const p = path[Math.round(between(.15, .85) * n)]; return stroke(p.x, p.y, p.a + flip() * between(.35, 1.2), length * between(.12, .38), width * between(.12, .3), 1.6); }) };
  }
  function ring(x, y, r, width) {
    const n = 72, from = between(0, TAU), heavy = between(0, TAU), way = flip();
    return { whole: true, arms: [], path: Array.from({ length: n + 1 }, (_, i) => { const th = from + way * i / n * TAU, w = width * (.07 + .93 * (.5 + .5 * Math.cos(th - heavy)) ** 3) * .5; return { x: x + Math.cos(th) * r, y: y + Math.sin(th) * r, a: th + way * Math.PI / 2, l: w, r: w * .4 }; }) };
  }

  /* its life, drawing by drawing: from, to, thickness in white, thickness in grey, gaps */
  const LIFE = [[0, .55, 1, 0, 0], [0, 1, 1, 0, 0], [.08, 1, .8, 0, 0], [.2, 1, .34, .9, 0], [.35, 1, .05, .62, .2], [.6, 1, .02, .4, .5], [0, 1, 0, .2, 0], [0, 1, 0, .08, .15], [0, 1, 0, .03, .55]], SPECK = [[0, 1, 1, 0, 0], [.2, 1, .8, 0, 0], [.5, 1, .4, .6, 0], [0, 1, 0, .4, 0]];
  // corners for the graphics card: x, y, distance from the middle and half the width (in pixels), white, grey
  function strip(out, s, unit, f, from, to, thick, white, grey, gaps, beside = 0) {
    const p = s.path, n = p.length - 1, a = Math.floor(from * n), b = Math.ceil(to * n), hair = .8 / unit; let last = null;
    for (let i = a; i <= b; i++) {
      const q = p[i], end = s.whole ? 1 : Math.sqrt(clamp(Math.min(i - a, b - i) / 5)), l = Math.max(hair, q.l * thick * end), r = Math.max(hair, q.r * thick * end), half = (l + r) / 2, nx = -Math.sin(q.a), ny = Math.cos(q.a), mid = (l - r) / 2 + (beside && beside * (q.l * 1.5 + .012)) + Math.sin(i * .9 + f * 7) * .002, e = half + 1.2 / unit, w = half * unit, x = q.x + nx * mid, y = q.y + ny * mid, now = [x + nx * e, y + ny * e, x - nx * e, y - ny * e, w];
      if (last && !(gaps && hash(i >> 2, f) < gaps)) { const [ax, ay, bx, by, w0] = last, [cx, cy, dx, dy] = now, s0 = w0 + 1.2, s1 = w + 1.2; out.push(ax, ay, s0, w0, white, grey, bx, by, -s0, w0, white, grey, cx, cy, s1, w, white, grey, bx, by, -s0, w0, white, grey, cx, cy, s1, w, white, grey, dx, dy, -s1, w, white, grey); }
      last = now;
    }
  }

  /* everything that happens in one switch: the cuts, and what flies off them. V = the second in which the call ends */
  function scene(V, asp) {
    seed = 1 + Math.floor(Math.random() * 2e9); const all = [], cuts = [], n = V > 1.1 ? 5 : 3, first = V < .9 ? .15 : .3, last = V < .9 ? V - .27 : V - .42, size = Math.min(1, .42 + asp * .36), far = Math.hypot(asp, 1), add = (s, at, life = LIFE) => all.push({ s, at: Math.round(at * FPS), life }); let way = between(0, TAU);
    for (let i = 0; i < n; i++) {
      const at = first + (last - first) * i / (n - 1), length = between(1.1, 1.5) * far, off = between(-.4, .4), c = Math.cos(way), s = Math.sin(way), big = stroke(-c * length / 2 - s * off, -s * length / 2 + c * off, way, length, between(.1, .17) * size, 1, 3), m = big.path[big.path.length >> 1];
      add(big, at); cuts.push({ at, x: m.x, y: m.y, c, s });
      add(stroke(between(-.9, .9) * asp, between(-.8, .8), between(0, TAU), between(.6, 1.3), between(.035, .07) * size, 1.5, 2), at + .07);
      if (i % 2) add(ring(between(-.75, .75) * asp, between(-.55, .55), between(.16, .46) * size, between(.05, .1) * size), at + .04);
      for (let k = 0; k < 9; k++) { const p = big.path[Math.floor(rnd() * big.path.length)], a = p.a + flip() * between(.6, 1.7), d = between(.05, .3); add(stroke(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, a, between(.03, .13), between(.01, .026), .6), at + between(0, .12), SPECK); }
      way += between(1.9, 2.7);
    }
    let shown = -1, data = null;
    return { cuts, draw(sec, unit) { // null while nothing has changed
      const f = Math.floor(sec * FPS); if (f === shown) return null; shown = f; data = [];
      const put = (s, f0, [from, to, white, grey, gaps]) => { if (grey) strip(data, s, unit, f0, 0, 1, grey, 0, .2, white ? 0 : gaps); if (white) strip(data, s, unit, f0, from, to, white, 1, 0, gaps); };
      for (const { s, at, life } of all) { const age = f - at; if (age < 0 || age >= life.length) continue; put(s, f, life[age]); for (const arm of s.arms) put(arm, f, life[Math.min(life.length - 1, age)]); if (life === LIFE && !s.whole && age > 0 && age < 4) strip(data, s, unit, f, life[age][0], 1, 0, 1, 0, .1 * age, age & 1 ? 1 : -1); }
      return new Float32Array(data);
    } };
  }
  return { scene };
})();
