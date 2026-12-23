"use strict";
/* ==========================================================================
   Sound for the whole site, calculated here: no files, no samples.
   Only the call between pages is a recording: yo and yoHit in portfolio.js.
     yo     a kabuki call, "iyooooo", four voices. Stands in if the recording is missing
     pon    the hand drum and big drum that end it
     don    a big drum          clack   two wooden blocks
     koto   a plucked string, in a Japanese scale: koto(0), koto(1), ...
   Browsers only allow sound after a click or a key, so nothing plays before that.
   ========================================================================== */
window.Sound = (() => {
  const R = 44100, TAU = Math.PI * 2, AC = window.AudioContext || window.webkitAudioContext, mix = (a, b, t) => a + (b - a) * t, clamp = (v) => Math.min(1, Math.max(0, v)), smooth = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  const RING = .12, LEN = 1.36; // how long that call lasts

  /* ------------------------------------------------------------- the voice */
  // the throat gives pulses, the mouth is five resonances that move from "i" to "o"
  const MOUTH = [[290, 470, 70], [2200, 850, 90], [2950, 2650, 80], [3500, 3150, 100], [4300, 4100, 260]];
  const line = (pts, t) => { for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) return mix(pts[i - 1][1], pts[i][1], smooth(pts[i - 1][0], pts[i][0], t)); return pts.at(-1)[1]; };
  const PITCH = [[0, 158], [.1, 186], [.26, 174], [.8, 226], [1.12, 236], [LEN, 214]];
  function singer(out, { tune, late, size, gain, rough }) {
    const n = out.length, st = MOUTH.map(() => [0, 0]), co = MOUTH.map(() => [0, 0, 0]), ring = [[0, 0], [0, 0]]; let ph = Math.abs(rnd()), last = 0, prev = 0, wob = 0, breath = 0;
    for (let i = 0; i < n; i++) {
      const t = i / R - late; if (t < 0) continue; if (t > LEN) break;
      if (i % 32 === 0) { const o = smooth(.05, .19, t), open = 1 + .12 * smooth(.3, 1, t); wob += (rnd() * .012 - wob) * .05; MOUTH.forEach(([a, b, w], k) => { const f = mix(a, b, o) * size * (k === 0 ? open : 1), r = Math.exp(-Math.PI * w / R), c = -r * r, d = 2 * r * Math.cos(TAU * f / R); co[k][0] = 1 - d - c; co[k][1] = d; co[k][2] = c; }); }
      const f0 = line(PITCH, t) * tune * (1 + wob + Math.sin(TAU * 5.4 * t + late * 40) * .016 * smooth(.45, 1, t)); const was = ph; ph += f0 / R; if (ph >= 1) ph -= 1;
      const p = ph, flow = p < .42 ? .5 - .5 * Math.cos(Math.PI * p / .42) : p < .5 ? Math.cos(Math.PI / 2 * (p - .42) / .08) : 0; breath += (rnd() - breath) * .5;
      let x = (flow - last) * 9 * (1 + rough * Math.sin(TAU * f0 * .5 * t)) + breath * .035 * (.3 + flow); last = flow; if (was > p) x += rnd() * .02; const edge = x - prev; prev = x; x += edge * 3.4; // a shout has a hard edge
      let bell = 0; for (let k = 2; k < 4; k++) { const s = ring[k - 2], c = co[k], y = c[0] * x + c[1] * s[0] + c[2] * s[1]; s[1] = s[0]; s[0] = y; bell += y; } // what makes a shout carry
      for (let k = 0; k < 5; k++) { const s = st[k], c = co[k], y = c[0] * x + c[1] * s[0] + c[2] * s[1]; s[1] = s[0]; s[0] = y; x = y; } x += bell * RING;
      const amp = smooth(0, .07, t) * mix(.72, 1, smooth(.2, .9, t)) * (1 - smooth(LEN - .13, LEN, t)); out[i] += x * amp * gain;
    }
  }

  const make = {
    yo() { const o = new Float32Array(Math.ceil((LEN + .1) * R)); [{ tune: 1, late: 0, size: 1, gain: 1, rough: .16 }, { tune: .994, late: .016, size: .95, gain: .5, rough: .1 }, { tune: 1.008, late: .027, size: 1.06, gain: .45, rough: .08 }, { tune: .5, late: .01, size: .92, gain: .2, rough: 0 }].forEach((v) => singer(o, v)); level(o, 1); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * 1.9); return level(o, .8); },
    don(f = 62, len = 1.1) { const o = new Float32Array(R * len | 0); let a = 0, b = 0, low = 0; for (let i = 0; i < o.length; i++) { const t = i / R, bend = 1 + 1.1 * Math.exp(-t * 34); a += f * bend / R; b += f * 1.593 * bend / R; low += (rnd() - low) * .09; o[i] = (Math.sin(TAU * a) * Math.exp(-t * 4.6) + Math.sin(TAU * b) * .42 * Math.exp(-t * 9) + low * 2.6 * Math.exp(-t * 38) + rnd() * .16 * Math.exp(-t * 210)) * smooth(0, .0015, t) * (1 - smooth(len - .1, len, t)); } return level(o, .92); },
    pon() { const o = make.don(58, 1.3), m = [[1, 1, 8.5], [1.52, .5, 14], [2.03, .34, 19], [2.71, .16, 30]], ph = [0, 0, 0, 0]; for (let i = 0; i < o.length; i++) { const t = i / R, up = 292 * (1 + .13 * smooth(0, .11, t)); let s = 0; m.forEach(([r, g, d], k) => { ph[k] += up * r / R; s += Math.sin(TAU * ph[k]) * g * Math.exp(-t * d); }); o[i] = o[i] * .8 + (s * .52 + rnd() * .3 * Math.exp(-t * 240)) * smooth(0, .001, t); } return level(o, .95); },
    clack() { const o = new Float32Array(R * .32 | 0); for (const [at, g, q] of [[0, 1, 1], [.004, .5, 1.07]]) for (let i = at * R | 0; i < o.length; i++) { const t = i / R - at; let s = 0; for (const [f, a, d] of [[1180, 1, 44], [2390, .7, 62], [3420, .42, 85], [5150, .2, 120]]) s += Math.sin(TAU * f * q * t) * a * Math.exp(-t * d); o[i] += (s + rnd() * .5 * Math.exp(-t * 700)) * g; } return level(o, .8); },
    // a blade: air, then steel that keeps ringing
    slash() { const o = new Float32Array(R * .9 | 0); let a = 0, b = 0; for (let i = 0; i < o.length; i++) { const t = i / R, k = mix(.08, .75, smooth(0, .09, t)); a += (rnd() - a) * k; b += (a - b) * .06; let s = 0; for (const [f, g, d] of [[2790, .5, 7], [4310, .42, 9], [6130, .3, 12], [7890, .2, 16]]) s += Math.sin(TAU * f * (1 + .012 * Math.exp(-t * 30)) * t) * g * Math.exp(-t * d); o[i] = (a - b) * 1.5 * smooth(0, .03, t) * Math.exp(-Math.max(0, t - .04) * 26) + s * .34 * smooth(.03, .045, t); } return level(o, .8); },
    // energy that builds up until Goku Black fires, and is let go
    beam() { const o = new Float32Array(R * 2.6 | 0), F = .85; let p = 0, q = 0, n = 0, l = 0; for (let i = 0; i < o.length; i++) { const t = i / R, c = clamp(t / F), f = 60 + 300 * c * c * c; p += f / R; q += f * 1.507 / R; const w = rnd(); n += (w - n) * mix(.03, .4, c); l += (w - l) * (t > F ? mix(.5, .05, clamp((t - F) / 1.1)) : .02); const up = (Math.sin(TAU * p) * .5 + Math.sin(TAU * q) * .3 + n * .8) * (.55 + .45 * Math.sin(TAU * (9 + 26 * c) * t)) * c * c * (t < F ? 1 : Math.exp(-(t - F) * 30)); const s = t - F; o[i] = up * .7 + (s > 0 ? (Math.sin(TAU * (46 * s + 5 * (1 - Math.exp(-s * 12)))) * Math.exp(-s * 2.6) + l * 2.1 * Math.exp(-s * 2.4)) * smooth(0, .006, s) : 0); } return level(o, .9); },
    // the light jumps to a fighter at the entrance: 0 = Isagi, a bright crackle. 1 = Goku Black, a deep one
    aura(i = 0) { const o = new Float32Array(R * .8 | 0); let l = 0, z = 0, a = 0, top = 1e-6; for (let k = 0; k < o.length; k++) { const t = k / R, w = rnd(), e = smooth(0, .09, t) * Math.exp(-Math.max(0, t - .09) * 6); l += (w - l) * (i ? .05 : .16); if (Math.random() < .0016) z = 1; z *= .985; a += (i ? 62 + 70 * t : 250 + 430 * t) / R; o[k] = e * (l * (i ? 2 : .8) + (w - l) * z * .5 + Math.sin(TAU * a) * (i ? .5 : .15) + Math.sin(TAU * a * 1.503) * (i ? .24 : .09)); top = Math.max(top, Math.abs(o[k])); } return o.map((v) => v / top * .8); },
    koto(i) { // a string: a short burst of noise that goes round and round and gets duller
      const S = [0, 1, 5, 7, 8], f = 293.66 * 2 ** ((S[i % 5] + 12 * Math.floor(i / 5)) / 12), o = new Float32Array(R * 1.5 | 0), N = R / f - .5, n = Math.floor(N), fr = N - n, buf = new Float32Array(n + 2), pick = Math.max(2, n * .13 | 0), raw = Array.from({ length: n + 2 }, rnd); for (let k = 0; k < n + 2; k++) buf[k] = raw[k] - (raw[k - pick] ?? 0);
      let p = 0, y1 = 0; for (let k = 0; k < o.length; k++) { const M = n + 2, a = buf[(p + M - n) % M], b = buf[(p + M - n - 1) % M], x = a * (1 - fr) + b * fr, y = (x * .5 + y1 * .5) * .9965; y1 = x; buf[p] = k < n ? buf[p] : y; o[k] = buf[p] * (1 - smooth(1.2, 1.5, k / R)); p = (p + 1) % M; } return level(o, .7);
    },
  };
  function level(o, to) { let m = 1e-6; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < o.length; i++) o[i] *= to / m; return o; }

  /* --------------------------------------------------------------- playing */
  let ctx = null, dry, wet, on = localStorage.getItem("sky-sound") !== "off", calls = []; const ready = {}, lastAt = {};
  const get = (name, arg) => { const k = name + (arg ?? ""); if (!ready[k]) { const d = make[name](arg), b = new AudioBuffer({ length: d.length, sampleRate: R }); b.copyToChannel(d, 0); ready[k] = b; } return ready[k]; };
  function start() {
    if (!AC || !on) return false; if (ctx) { if (ctx.state === "suspended" && !document.hidden) ctx.resume().catch(() => {}); return true; }
    ctx = new AC(); const out = ctx.createDynamicsCompressor(), all = ctx.createGain(); all.gain.value = .55; dry = ctx.createGain(); wet = ctx.createGain(); wet.gain.value = .3; // a wooden theatre around it
    const room = ctx.createConvolver(), rate = ctx.sampleRate, ir = ctx.createBuffer(2, rate * 1.3 | 0, rate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < d.length; i++) { const t = i / rate; l += (rnd() - l) * mix(.55, .12, clamp(t)); d[i] = l * Math.exp(-t * 4.8) * (t < .012 ? 0 : 1); } } room.buffer = ir;
    dry.connect(out); if (!window.FX?.perf()) wet.connect(room).connect(out); out.connect(all).connect(ctx.destination); return true;
  }
  function play(name, { arg, at = 0, gain = 1, rate = 1, gap = 0, skip = 0 } = {}) {
    if (!on || !ctx || document.hidden) return null; const now = performance.now(); if (gap && now - (lastAt[name] || 0) < gap) return null; lastAt[name] = now;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = get(name, arg); s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(dry); g.connect(wet); s.start(ctx.currentTime + at, skip); return { s, g };
  }
  /* The recording: the call, and the hit that ends it. Silence is cut off both ends */
  const own = {}; for (const [name, file] of [["call", window.Portfolio?.yo], ["hit", window.Portfolio?.yoHit], ["blast", window.Portfolio?.blast]]) if (file && AC) fetch(new URL(file, location.origin + "/")).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => new OfflineAudioContext(1, 1, R).decodeAudioData(b)).then((b) => {
    const d = b.getChannelData(0), peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6); let a = 0, z = d.length - 1; while (a < z && Math.abs(d[a]) < peak * .03) a++; while (z > a && Math.abs(d[z]) < peak * .004) z--; own[name] = d.slice(a, z + 1); if (name === "call") for (const len of [.7, 1.29]) get("call", len);
  }).catch((err) => console.warn("Recording not loaded, using the built-in sound:", file, err.message));
  /* Makes the call last exactly as long as its scene. The middle of a "yooo" is one steady note, so that is where a piece
     comes out: the two ends are laid over each other where their waves match, and nothing clicks */
  make.call = (len) => {
    const d = own.call, n = Math.round(len * R); if (n >= d.length) return d; const tail = .3 * R | 0, f = .045 * R | 0, a = n - tail, end = d.length - tail; let b = end, most = -1e9;
    for (let k = -200; k <= 0; k++) { let s = 0; for (let i = 0; i < f; i += 3) s += d[a - f + i] * d[end + k - f + i]; if (s > most) { most = s; b = end + k; } }
    const o = new Float32Array(n); o.set(d.subarray(0, a)); for (let i = 0; i < f; i++) o[a - f + i] = mix(d[a - f + i], d[b - f + i], i / f); o.set(d.subarray(b, b + tail), a); return o;
  };
  make.hit = () => own.hit; make.blast = () => own.blast;
  const FIRE = .85; make.charge = () => { const d = make.beam().slice(0, FIRE * R | 0), n = d.length; for (let i = 1; i < 900; i++) d[n - i] *= i / 900; return d; }; // the build-up before the blast
  const fire = (at, gain, rate) => (own.blast ? [play("charge", { at, gain: gain * .7 }), play("blast", { at: at + FIRE, gain, rate })] : [play("beam", { at, gain: gain * .75, rate })]);
  /* A koto melody under every call: eight notes, four under a short one, the last on the hit. Four lines that follow each other, so going from page to page plays a song */
  const SONG = [[0, 2, 3, 5, 4, 3, 5, 7], [7, 5, 6, 8, 7, 5, 3, 5], [5, 7, 8, 10, 9, 7, 8, 5], [8, 7, 5, 3, 4, 2, 3, 0]], BEAT = [0, 1.5, 2, 3, 4, 5.5, 6, 7];
  function song(len) { let n = 0; try { n = +sessionStorage.getItem("sky-song") || 0; sessionStorage.setItem("sky-song", (n + 1) % SONG.length); } catch {} return SONG[n % SONG.length].map((k, i) => (len < 1 && i % 2 === 0 ? null : play("koto", { arg: k, at: BEAT[i] / 7 * len, gain: i === 7 ? .5 : .34 }))); }
  const strike = (at = 0) => (own.hit ? [play("hit", { at }), play("pon", { at, gain: .5 })] : [play("pon", { at })]);
  function cut() { for (const c of calls) try { c.g.gain.setTargetAtTime(0, ctx.currentTime, .03); c.s.stop(ctx.currentTime + .2); } catch {} calls = []; }
  /* The call. It ends `len` seconds from now and its hit lands right there; hit: false leaves the hit to the next page.
     more = other sounds of the same scene: [name, second, loudness, speed] */
  function call(len = LEN, hit = true, more = []) {
    if (!on || !start()) return false; cut();
    const voice = own.call ? play("call", { arg: len, at: Math.max(0, len - own.call.length / R), gain: .95 }) : play("yo", { at: Math.max(0, len - LEN), gain: .9 });
    calls = [voice, ...(hit ? strike(len) : []), ...song(len), ...more.flatMap(([name, at, gain, rate]) => (name === "fire" ? fire(at, gain, rate) : [play(name, { at, gain, rate })]))].filter(Boolean); return calls.length > 0;
  }
  const safe = (f) => (...a) => { try { return f(...a); } catch (err) { console.warn("Sound:", err.message); return false; } }; // a sound that fails never holds up the page
  const api = { call: safe(call), cut: safe(cut), start: safe(start), hit: safe((landing) => { if (!start()) return; strike(); if (landing && own.blast) play("blast", { gain: .5, skip: .7 }); }), play: safe(play), make, get on() { return on; }, get running() { return ctx?.state === "running"; }, koto: (i, gain = .22) => play("koto", { arg: i, gain, gap: 60 }), clack: (gain = .3) => play("clack", { gain, rate: .97 + Math.random() * .06, gap: 40 }), don: (gain = .6, rate = 1) => play("don", { gain, rate, gap: 90 }),
    set(v) { on = v; localStorage.setItem("sky-sound", v ? "on" : "off"); if (v) { start(); api.clack(.5); } else if (ctx) { ctx.close(); ctx = null; calls = []; } } };
  for (const t of ["pointerdown", "keydown"]) addEventListener(t, start, true); document.addEventListener("visibilitychange", () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
  const early = () => { // one at a time, whenever the page has nothing else to do
    const list = [["clack"], ...Array.from({ length: 11 }, (_, i) => ["koto", i]), ["don"], ["pon"], ["slash"], ["charge"], ["aura", 0], ["aura", 1], ...(window.Portfolio?.yo ? [] : [["yo"]])], idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2000 }) : (f) => setTimeout(f, 40);
    const next = () => { const one = on && AC && list.shift(); if (!one) return; get(...one); idle(next); }; idle(next);
  }; addEventListener("load", () => setTimeout(early, 900));
  /* a string for everything you can point at. The note follows its place in the row, so moving along plays a tune */
  const HOVER = "a, button, summary, label, .strip, .game-media, .screen, [role=button], [role=tab], [data-koto]"; let last = null;
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return; const b = e.target.closest?.(HOVER); if (b === last) return; last = b; if (!b || b.disabled) return;
    let row = b.parentElement; while (row && row !== document.body && row.querySelectorAll(HOVER).length < 3) row = row.parentElement; api.koto(Math.max(0, [...(row || document).querySelectorAll(HOVER)].indexOf(b)) % 10);
  });
  // every Sound on / off button on the page
  const ears = [...document.querySelectorAll(".sound-toggle")], hear = () => ears.forEach((b) => { b.textContent = on ? "Sound on" : "Sound off"; b.setAttribute("aria-pressed", String(on)); }); hear(); ears.forEach((b) => b.addEventListener("click", () => { api.set(!on); hear(); }));
  return api;
})();
