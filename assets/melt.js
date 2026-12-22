"use strict";
/* ==========================================================================
   Melt: clips never hard-cut. The picture breaks into a mesh of triangles,
   each one bends and turns over into the next clip, and the front of the wave
   is edged in purple, cyan, blue and pink. Both videos keep playing meanwhile.

   const p = Melt.player(box)
   p.to(element, {x, y})        melt from what is showing to a new <video>/<img>
   p.cut(video, seconds)        melt across a jump inside one video
   p.watch(video, [seconds])    melt over the cuts already baked into a video
   ========================================================================== */
window.Melt = (() => {
  const G = window.InkGL, gpu = document.createElement("canvas"), MS = 1050; let gl = null, prog, draw, tried = false; const active = new Set();
  const FS = "precision highp float;varying vec2 v;" + (G ? G.TRI : "") + `
  uniform sampler2D A,B; uniform vec2 box,fa,fb,at; uniform float p,t,cell;
  vec3 ta(vec2 u){return texture2D(A,(clamp(u,.001,.999)-.5)*fa+.5).rgb;} vec3 tb(vec2 u){return texture2D(B,(clamp(u,.001,.999)-.5)*fb+.5).rgb;}
  vec3 hue(float h){ h=fract(h)*4.; vec3 a=vec3(.545,.24,1.),b=vec3(.12,.84,1.),c=vec3(.17,.35,1.),d=vec3(1.,.247,.643); return h<1.?mix(a,b,h):h<2.?mix(b,c,h-1.):h<3.?mix(c,d,h-2.):mix(d,a,h-3.); }
  void main(){
    vec2 u=vec2(v.x,1.-v.y), P=u*box; float swell=sin(3.14159*p); vec2 asp=vec2(box.x/box.y,1.);
    P+=vec2(sin(u.y*9.+t*2.4),cos(u.x*8.-t*2.))*swell*14.; vec4 T=tri(P/cell); T.xy*=cell; vec2 C=T.xy/box; float d=length((C-at)*asp)/length(asp);
    float l=clamp(p*2.3-d*1.05-T.z*.25,0.,1.), m=sin(3.14159*l), f=grown(l,T.w); float an=T.z*40.; vec2 off=vec2(cos(an),sin(an))*m*.075+(u-C)*m*-.55+(u-at)*m*.05;
    vec3 a=vec3(ta(u+off*1.25).r,ta(u+off).g,ta(u+off*.75).b), b=vec3(tb(u-off*1.25*(1.-l)).r,tb(u-off*(1.-l)).g,tb(u-off*.75*(1.-l)).b); vec3 c=mix(a,b,f);
    float rim=smoothstep(.17,0.,abs(T.w-1.+l))*step(.001,l)*step(l,.999), wire=smoothstep(.07,0.,T.w)*m; vec3 h=hue(d*1.1+T.z*.2+t*.15); c=mix(c,h*1.15,min(1.,rim+wire*.8)); c+=h*m*.1; gl_FragColor=vec4(c,1.);
  }`;
  function begin() { if (tried) return; tried = true; gl = G && G.context(gpu, { alpha: false, preserveDrawingBuffer: true }); if (gl) { prog = G.program(gl, G.QUAD, FS); draw = G.quad(gl); } }
  function setup() { begin(); if (!gl) return false; try { prog.u; } catch (err) { console.warn("Clips will swap without melting:", err.message); gl = null; } return !!gl; }
  addEventListener("load", () => setTimeout(() => { if (!FX.motionOff()) begin(); }, 2200)); // compiled long before the first clip changes
  const size = (s) => [s.videoWidth || s.naturalWidth || s.width, s.videoHeight || s.naturalHeight || s.height], usable = (s) => !!s && (s.tagName === "VIDEO" ? s.readyState >= 2 : s.tagName === "IMG" ? s.complete && s.naturalWidth > 0 : s.width > 0);

  function player(box) {
    const c = document.createElement("canvas"), cx = c.getContext("2d"), snap = document.createElement("canvas"), sx = snap.getContext("2d"); c.className = "melt"; c.hidden = true; c.setAttribute("aria-hidden", "true"); box.append(c);
    let now = null, job = null, texA, texB, turn = 0, marks = null, film = null, armed = -1;
    const load = (t, s) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, s); };
    const fit = (s, w, h) => { const [a, b] = size(s), r = (w / h) / (a / b); return r < 1 ? [r, 1] : [1, 1 / r]; };
    function paint(a, b, p, at) {
      const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; const q = Math.min(1.5, devicePixelRatio || 1, 1500 / w), X = Math.round(w * q), Y = Math.round(h * q); if (gpu.width < X || gpu.height < Y) { gpu.width = Math.max(gpu.width, X); gpu.height = Math.max(gpu.height, Y); } if (!texA) { texA = G.texture(gl); texB = G.texture(gl); }
      load(texA, a); load(texB, b); gl.viewport(0, gpu.height - Y, X, Y); gl.useProgram(prog.p); const u = prog.u; G.bind(gl, 0, texA, u.A); G.bind(gl, 1, texB, u.B); gl.uniform2f(u.box, w, h); gl.uniform2fv(u.fa, fit(a, w, h)); gl.uniform2fv(u.fb, fit(b, w, h)); gl.uniform2f(u.at, ...at); gl.uniform1f(u.p, p); gl.uniform1f(u.t, performance.now() / 1000); gl.uniform1f(u.cell, Math.max(46, w / 11)); draw();
      if (c.width !== X || c.height !== Y) { c.width = X; c.height = Y; } cx.drawImage(gpu, 0, 0, X, Y, 0, 0, X, Y); if (c.hidden) c.hidden = false;
    }
    const still = (v) => { const [w, h] = size(v); if (snap.width !== w) { snap.width = w; snap.height = h; } sx.drawImage(v, 0, 0, w, h); return snap; };
    const finish = () => { if (!job) return; const j = job; job = null; active.delete(tick); c.hidden = true; j.done(); };
    function tick(t) {
      if (!job) { active.delete(tick); return; } const j = job; if (!j.t0) j.t0 = t; const e = Math.min(1, (t - j.t0) / MS), p = e < .5 ? 2 * e * e : 1 - (2 - 2 * e) ** 2 / 2;
      try { if (usable(j.a) && usable(j.b)) paint(j.a, j.b, p, j.at); } catch { finish(); return; } if (e >= 1) finish();
    }
    const run = (a, b, at, done) => { finish(); job = { a, b, at, done, t0: 0 }; active.add(tick); wake(); };
    const can = () => !FX.motionOff() && !document.hidden && setup();
    const ready = (s, ms = 2600) => new Promise((ok) => { if (usable(s)) return ok(true); const on = () => ok(usable(s)); for (const e of ["loadeddata", "load", "canplay", "error"]) s.addEventListener(e, on, { once: true }); setTimeout(on, ms); });

    /* cuts inside a film: hold the last frame before the cut, then melt out of it */
    function scan() {
      if (!film || !marks || film.paused || FX.motionOff()) { if (!job && armed >= 0) { armed = -1; c.hidden = true; } return; } const t = film.currentTime, end = film.duration || 1e9;
      if (armed >= 0) { const m = marks[armed] ?? end, past = armed >= marks.length ? t < end - 1 : t >= m + .02; if (past) { const s = snap; armed = -1; run(s, film, [.5, .5], () => {}); } else if (t < m - .4 && armed < marks.length) { armed = -1; c.hidden = true; } else { if (t < m - .05) still(film); try { paint(snap, snap, 0, [.5, .5]); } catch { marks = null; c.hidden = true; } } return; }
      if (job || film.seeking || !setup()) return; const next = marks.findIndex((m) => m > .1 && t > m - .22 && t < m - .06), wrap = t > end - .22 && t < end - .06; if (next >= 0 || wrap) { armed = next >= 0 ? next : marks.length; still(film); try { paint(snap, snap, 0, [.5, .5]); } catch { armed = -1; } }
    }

    return {
      get showing() { return now; },
      adopt(el) { now = el; },
      async to(el, at = {}) {
        const mine = ++turn; finish(); const old = now, spot = [at.x ?? .5, at.y ?? .5]; if (el === old) return; box.insertBefore(el, box.firstChild); if (!old) { now = el; return; }
        const ok = can() && await ready(el); if (mine !== turn) { if (now !== el) el.remove(); return; } const swap = () => { now = el; old.remove(); };
        if (ok && usable(old) && can()) { now = el; run(old, el, spot, () => old.remove()); } else swap();
      },
      cut(v, seconds, at = {}) {
        finish(); armed = -1; const go = () => { v.currentTime = seconds; }; if (!usable(v) || !can()) { v.readyState ? go() : v.addEventListener("loadedmetadata", go, { once: true }); return; }
        const s = still(v), spot = [at.x ?? .5, at.y ?? .5]; try { paint(s, s, 0, spot); } catch { go(); return; } let started = false; const start = () => { if (started) return; started = true; run(s, v, spot, () => {}); }; v.addEventListener("seeked", start, { once: true }); setTimeout(start, 900); go();
      },
      watch(v, list) { film = v; marks = list; active.add(scan); v.addEventListener("play", () => { active.add(scan); wake(); }); wake(); },
    };
  }

  let going = false; const loop = (t) => { for (const f of [...active]) f(t); if (active.size && !document.hidden) requestAnimationFrame(loop); else going = false; }, wake = () => { if (!going && active.size) { going = true; requestAnimationFrame(loop); } };
  document.addEventListener("visibilitychange", wake);
  return { player };
})();
