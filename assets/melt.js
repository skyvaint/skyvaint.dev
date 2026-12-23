"use strict";
/* ==========================================================================
   Melt: clips never hard-cut. The picture burns away into the next clip from
   where you clicked, and the fire is purple, cyan, blue and pink. Both videos
   keep playing meanwhile. In performance mode they simply fade.

   const p = Melt.player(box)
   p.to(element, {x, y})        melt from what is showing to a new <video>/<img>
   p.cut(video, seconds)        melt across a jump inside one video
   p.watch(video, [seconds])    melt over the cuts already baked into a video
   ========================================================================== */
window.Melt = (() => {
  const G = window.InkGL, MS = 1050; let gpu = document.createElement("canvas"), gl = null, prog, draw, tried = false, age = 0; const active = new Set();
  const FS = "precision highp float;varying vec2 v;" + `
  uniform sampler2D A,B; uniform vec2 box,fa,fb,at; uniform float p,t,cell;
  vec3 ta(vec2 u){return texture2D(A,(clamp(u,.001,.999)-.5)*fa+.5).rgb;} vec3 tb(vec2 u){return texture2D(B,(clamp(u,.001,.999)-.5)*fb+.5).rgb;}
  vec3 hue(float h){ h=fract(h)*4.; vec3 a=vec3(.545,.24,1.),b=vec3(.12,.84,1.),c=vec3(.17,.35,1.),d=vec3(1.,.247,.643); return h<1.?mix(a,b,h):h<2.?mix(b,c,h-1.):h<3.?mix(c,d,h-2.):mix(d,a,h-3.); }
  float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  float sn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+1.),f.x),f.y); }
  void main(){
    vec2 u=vec2(v.x,1.-v.y), P=u*box/cell, asp=vec2(box.x/box.y,1.); vec2 k=vec2(sn(P*.7+t*.8),sn(P*.7+40.-t*.7))-.5; float n=sn(P*1.1+k*2.+vec2(0.,t))*.56+sn(P*2.9+k*3.+vec2(0.,t*2.))*.29+sn(P*7.5+vec2(0.,t*4.))*.15, d=length((u-at)*asp)/length(asp);
    float l=p*1.6-d*1.02-(1.-n)*.46, f=smoothstep(-.006,.006,l)*step(.0001,p), near=exp(-abs(l)*9.), m=sin(3.14159*p); vec2 off=k*.16*near*m+(u-at)*near*m*.05;
    vec3 a=vec3(ta(u+off*1.3).r,ta(u+off).g,ta(u+off*.7).b), b=vec3(tb(u-off*1.3).r,tb(u-off).g,tb(u-off*.7).b), c=mix(a,b,f); vec3 h=hue(d*1.1+n*.5+t*.15); float fire=exp(-abs(l)*55.)*step(.0001,p)*smoothstep(1.,.93,p);
    c=mix(c,mix(h*1.2,vec3(1.),fire*fire*.7),min(1.,fire))+h*exp(-abs(l)*14.)*.3*m; gl_FragColor=vec4(c,1.);
  }`;
  function begin() { if (tried) return; tried = true; gl = G && G.context(gpu, { alpha: false, preserveDrawingBuffer: true }); if (gl) { prog = G.program(gl, G.QUAD, FS); draw = G.quad(gl); } }
  function setup() { begin(); if (!gl) return false; try { prog.u; } catch (err) { console.warn("Clips will swap without melting:", err.message); gl = null; } return !!gl; }
  addEventListener("load", () => setTimeout(() => { if (FX.live()) begin(); }, 2200)); // compiled long before the first clip changes
  document.addEventListener("sky:motion", () => { if (FX.live() || !gl) return; gl.getExtension("WEBGL_lose_context")?.loseContext(); gpu = document.createElement("canvas"); gl = null; tried = false; age++; }); // gives the graphics memory back
  const size = (s) => [s.videoWidth || s.naturalWidth || s.width, s.videoHeight || s.naturalHeight || s.height], usable = (s) => !!s && (s.tagName === "VIDEO" ? s.readyState >= 2 : s.tagName === "IMG" ? s.complete && s.naturalWidth > 0 : s.width > 0);

  function player(box) {
    const c = document.createElement("canvas"), cx = c.getContext("2d"), snap = document.createElement("canvas"), sx = snap.getContext("2d"); c.className = "melt"; c.hidden = true; c.setAttribute("aria-hidden", "true"); box.append(c);
    let now = null, job = null, texA, texB, made = -1, turn = 0, marks = null, film = null, armed = -1;
    const load = (t, s) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, s); };
    const fit = (s, w, h) => { const [a, b] = size(s), r = (w / h) / (a / b); return r < 1 ? [r, 1] : [1, 1 / r]; };
    function paint(a, b, p, at) {
      const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; const q = Math.min(1.5, devicePixelRatio || 1, 1500 / w), X = Math.round(w * q), Y = Math.round(h * q); if (gpu.width < X || gpu.height < Y) { gpu.width = Math.max(gpu.width, X); gpu.height = Math.max(gpu.height, Y); } if (made !== age) { made = age; texA = G.texture(gl); texB = G.texture(gl); }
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
    const can = () => FX.live() && !document.hidden && setup(), fades = () => FX.perf() && !FX.motionOff() && !document.hidden;
    const ready = (s, ms = 2600) => new Promise((ok) => { if (usable(s)) return ok(true); const on = () => ok(usable(s)); for (const e of ["loadeddata", "load", "canplay", "error"]) s.addEventListener(e, on, { once: true }); setTimeout(on, ms); });

    /* cuts inside a film: hold the last frame before the cut, then melt out of it */
    function scan() {
      if (!film || !marks || film.paused || !FX.live()) { if (!job && armed >= 0) { armed = -1; c.hidden = true; } active.delete(scan); return; } const t = film.currentTime, end = film.duration || 1e9;
      if (armed >= 0) { const m = marks[armed] ?? end, past = armed >= marks.length ? t < end - 1 : t >= m + .02; if (past) { const s = snap; armed = -1; run(s, film, [.5, .5], () => {}); } else if (t < m - .4 && armed < marks.length) { armed = -1; c.hidden = true; } else { if (t < m - .05) still(film); try { paint(snap, snap, 0, [.5, .5]); } catch { marks = null; c.hidden = true; } } return; }
      if (job || film.seeking || !setup()) return; const next = marks.findIndex((m) => m > .1 && t > m - .22 && t < m - .06), wrap = t > end - .22 && t < end - .06; if (next >= 0 || wrap) { armed = next >= 0 ? next : marks.length; still(film); try { paint(snap, snap, 0, [.5, .5]); } catch { armed = -1; } }
    }

    return {
      get showing() { return now; },
      adopt(el) { now = el; },
      async to(el, at = {}) {
        const mine = ++turn; finish(); const old = now, spot = [at.x ?? .5, at.y ?? .5]; if (el === old) return; box.insertBefore(el, box.firstChild); if (!old) { now = el; return; }
        const ok = (can() || fades()) && await ready(el); if (mine !== turn) { if (now !== el) el.remove(); return; } const swap = () => { now = el; old.remove(); };
        if (ok && usable(old) && can()) { now = el; run(old, el, spot, () => old.remove()); }
        else if (ok && fades()) { now = el; old.pause?.(); old.animate([{ opacity: 1 }, { opacity: 0 }], 320).finished.catch(() => {}).then(() => old.remove()); }
        else swap();
      },
      cut(v, seconds, at = {}) {
        finish(); armed = -1; const go = () => { v.currentTime = seconds; }; if (!usable(v) || !can()) { v.readyState ? go() : v.addEventListener("loadedmetadata", go, { once: true }); return; }
        const s = still(v), spot = [at.x ?? .5, at.y ?? .5]; try { paint(s, s, 0, spot); } catch { go(); return; } let started = false; const start = () => { if (started) return; started = true; run(s, v, spot, () => {}); }; v.addEventListener("seeked", start, { once: true }); setTimeout(start, 900); go();
      },
      watch(v, list) { film = v; marks = list; const look = () => { if (!v.paused && FX.live()) { active.add(scan); wake(); } }; v.addEventListener("play", look); document.addEventListener("sky:motion", look); look(); },
    };
  }

  let going = false; const loop = (t) => { for (const f of [...active]) f(t); if (active.size && !document.hidden) requestAnimationFrame(loop); else going = false; }, wake = () => { if (!going && active.size) { going = true; requestAnimationFrame(loop); } };
  document.addEventListener("visibilitychange", wake);
  return { player };
})();
