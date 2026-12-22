"use strict";
/* ==========================================================================
   Shared WebGL2 toolbox: shader helpers, a noise texture, the triangle grid
   every transition on the site is cut from, and a small real-time fluid.
   ========================================================================== */
window.InkGL = (() => {
  const QUAD = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}";
  const NOISE = "uniform sampler2D noise;float tn(vec2 p){return texture2D(noise,p/256.).r;}float fbm(vec2 p){return tn(p)*.55+tn(p*2.1+17.)*.3+tn(p*4.3+41.)*.15;}";
  /* tri(p): which triangle of an even grid p is in. xy = its centre, z = a random
     number for it, w = 1 in its middle and 0 on its edges. */
  const TRI = `vec4 tri(vec2 p){ const float U=.2113248654; vec2 i=floor(p+(p.x+p.y)*.36602540378); vec2 q=p-i+(i.x+i.y)*U; vec2 o=q.x>q.y?vec2(1.,0.):vec2(0.,1.);
    vec2 b=o-U, c=vec2(1.-2.*U); vec2 m=(b+c)/3.; float d1=abs(b.x*q.y-b.y*q.x), d2=abs(c.x*q.y-c.y*q.x), d3=abs((c.x-b.x)*(q.y-b.y)-(c.y-b.y)*(q.x-b.x));
    return vec4(p-q+m, fract(sin(dot(i+o*.37,vec2(12.9898,78.233)))*43758.5453), min(d1,min(d2,d3))/.19245); }
  float grown(float on,float w){ return on<=0.?0.:on>=1.?1.:smoothstep(1.-on-.05,1.-on+.05,w); }`;

  function context(canvas, opts) {
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: true, powerPreference: "high-performance", ...opts });
    if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return null;
    gl.getExtension("OES_texture_float_linear");
    return gl;
  }
  /* Shaders compile in the background. The first look at .u waits for one, and throws if it is broken;
     ready() resolves once a whole list is done, without holding up the page. */
  function program(gl, vs, fs, outputs) {
    const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
    if (outputs) gl.transformFeedbackVaryings(p, outputs, gl.SEPARATE_ATTRIBS); else gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p); let u = null;
    return { p, get u() {
      if (u) return u; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map((s) => gl.getShaderInfoLog(s)).join("") || gl.getProgramInfoLog(p) || "shader failed");
      const all = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const name = gl.getActiveUniform(p, i).name.replace("[0]", ""); all[name] = gl.getUniformLocation(p, name); }
      return u = all;
    } };
  }
  async function ready(gl, list) {
    const x = gl.getExtension("KHR_parallel_shader_compile"), pause = (ms) => new Promise((r) => setTimeout(r, ms)), fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    while (fence && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) await pause(12); gl.deleteSync(fence); // asking about a shader any earlier would stall the page
    for (const q of list) { while (x && !gl.isContextLost() && !gl.getProgramParameter(q.p, x.COMPLETION_STATUS_KHR)) await pause(24); q.u; await pause(0); }
  }
  function quad(gl) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    return () => { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); };
  }
  function texture(gl, { w = 1, h = 1, data = null, half = false, repeat = false } = {}) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function noiseTexture(gl) {
    const d = new Uint8Array(256 * 256 * 4); let s = 11;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s & 255; }
    return texture(gl, { w: 256, h: 256, data: d, repeat: true });
  }
  const bind = (gl, unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };

  class Fluid {
    constructor(gl, draw, dye = 512, sim = 112) {
      Object.assign(this, { gl, draw, dyeRes: dye, simRes: sim, queue: [], w: 0 });
      const H = "precision highp float;varying vec2 v;uniform vec2 px;";
      const N = "vec2 l=v-vec2(px.x,0.),r=v+vec2(px.x,0.),t=v+vec2(0.,px.y),b=v-vec2(0.,px.y);";
      this.p = {
        advect: program(gl, QUAD, H + "uniform sampler2D vel,src;uniform float dt,keep;uniform vec2 shift;void main(){vec2 c=v+shift-dt*texture2D(vel,v+shift).xy*px;float o=step(0.,c.y)*step(c.y,1.);gl_FragColor=texture2D(src,c)*keep*o;}"),
        splat: program(gl, QUAD, H + "uniform sampler2D src;uniform vec2 at;uniform vec3 col;uniform float rad,asp;void main(){vec2 d=v-at;d.x*=asp;gl_FragColor=vec4(texture2D(src,v).rgb+exp(-dot(d,d)/rad)*col,1.);}"),
        curl: program(gl, QUAD, H + "uniform sampler2D vel;void main(){" + N + "gl_FragColor=vec4(.5*(texture2D(vel,r).y-texture2D(vel,l).y-texture2D(vel,t).x+texture2D(vel,b).x),0.,0.,1.);}"),
        vort: program(gl, QUAD, H + "uniform sampler2D vel,cur;uniform float dt,amt;void main(){" + N + "float L=texture2D(cur,l).x,R=texture2D(cur,r).x,T=texture2D(cur,t).x,B=texture2D(cur,b).x,C=texture2D(cur,v).x;vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L));f/=length(f)+1e-4;f*=amt*C;f.y*=-1.;gl_FragColor=vec4(clamp(texture2D(vel,v).xy+f*dt,-900.,900.),0.,1.);}"),
        div: program(gl, QUAD, H + "uniform sampler2D vel;void main(){" + N + "gl_FragColor=vec4(.5*(texture2D(vel,r).x-texture2D(vel,l).x+texture2D(vel,t).y-texture2D(vel,b).y),0.,0.,1.);}"),
        pres: program(gl, QUAD, H + "uniform sampler2D prs,dvg;void main(){" + N + "gl_FragColor=vec4((texture2D(prs,l).x+texture2D(prs,r).x+texture2D(prs,t).x+texture2D(prs,b).x-texture2D(dvg,v).x)*.25,0.,0.,1.);}"),
        grad: program(gl, QUAD, H + "uniform sampler2D prs,vel;void main(){" + N + "gl_FragColor=vec4(texture2D(vel,v).xy-.5*vec2(texture2D(prs,r).x-texture2D(prs,l).x,texture2D(prs,t).x-texture2D(prs,b).x),0.,1.);}"),
      };
    }
    target(w, h) {
      const gl = this.gl, tex = texture(gl, { w, h, half: true }), fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fbo, w, h };
    }
    pair(w, h) { return { a: this.target(w, h), b: this.target(w, h), swap() { [this.a, this.b] = [this.b, this.a]; } }; }
    free() { const gl = this.gl; for (const t of [this.vel?.a, this.vel?.b, this.dye?.a, this.dye?.b, this.prs?.a, this.prs?.b, this.cur, this.dvg]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); } }
    resize(W, H) {
      const asp = W / H, size = (r) => asp > 1 ? [Math.round(r * asp), r] : [r, Math.round(r / asp)];
      if (this.asp && Math.abs(this.asp - asp) < .02) return;
      this.free(); this.asp = asp;
      const [sw, sh] = size(this.simRes), [dw, dh] = size(this.dyeRes);
      this.vel = this.pair(sw, sh); this.dye = this.pair(dw, dh); this.prs = this.pair(sw, sh); this.cur = this.target(sw, sh); this.dvg = this.target(sw, sh);
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    }
    /* x, y in 0..1 from the top left; vx, vy in the same units per second; ink = [black, pigment, highlight] */
    splat(x, y, vx, vy, ink, r = .0016) { if (this.queue.length < 40) this.queue.push([x, 1 - y, vx, -vy, ink, r]); }
    burst(x, y, power, ink, n = 9) {
      this.splat(x, y, 0, 0, ink.map((c) => c * 1.3), .0035 * power);
      for (let i = 0; i < n; i++) {
        const a = (i + Math.random() * .7) / n * Math.PI * 2, d = (.02 + Math.random() * .07) * Math.sqrt(power), s = (.7 + Math.random() * 1.6) * power;
        this.splat(x + Math.cos(a) * d / this.asp, y + Math.sin(a) * d, Math.cos(a) * s, Math.sin(a) * s, ink.map((c) => c * (.5 + Math.random() * .7)), .0003 + Math.random() * .0011 * power);
      }
    }
    pass(prog, out, set) {
      const gl = this.gl;
      gl.useProgram(prog.p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo); gl.viewport(0, 0, out.w, out.h);
      set(prog.u); this.draw();
    }
    step(dt, { shift = 0, keep = .992, drag = .985, curl = 26 } = {}) {
      const gl = this.gl, P = this.p, { vel, dye, prs, cur, dvg } = this;
      gl.disable(gl.BLEND);
      const px = (u, t) => gl.uniform2f(u.px, 1 / t.w, 1 / t.h);
      for (const [x, y, vx, vy, ink, r] of this.queue.splice(0)) {
        if (vx || vy) { this.pass(P.splat, vel.b, (u) => { bind(gl, 0, vel.a.tex, u.src); gl.uniform2f(u.at, x, y); gl.uniform3f(u.col, vx * vel.a.w, vy * vel.a.h, 0); gl.uniform1f(u.rad, r * 1.6); gl.uniform1f(u.asp, this.asp); }); vel.swap(); }
        this.pass(P.splat, dye.b, (u) => { bind(gl, 0, dye.a.tex, u.src); gl.uniform2f(u.at, x, y); gl.uniform3f(u.col, ...ink); gl.uniform1f(u.rad, r); gl.uniform1f(u.asp, this.asp); }); dye.swap();
      }
      this.pass(P.curl, cur, (u) => { px(u, vel.a); bind(gl, 0, vel.a.tex, u.vel); });
      this.pass(P.vort, vel.b, (u) => { px(u, vel.a); bind(gl, 0, vel.a.tex, u.vel); bind(gl, 1, cur.tex, u.cur); gl.uniform1f(u.dt, dt); gl.uniform1f(u.amt, curl); }); vel.swap();
      this.pass(P.div, dvg, (u) => { px(u, vel.a); bind(gl, 0, vel.a.tex, u.vel); });
      for (let i = 0; i < 9; i++) { this.pass(P.pres, prs.b, (u) => { px(u, prs.a); bind(gl, 0, prs.a.tex, u.prs); bind(gl, 1, dvg.tex, u.dvg); }); prs.swap(); }
      this.pass(P.grad, vel.b, (u) => { px(u, vel.a); bind(gl, 0, prs.a.tex, u.prs); bind(gl, 1, vel.a.tex, u.vel); }); vel.swap();
      this.pass(P.advect, vel.b, (u) => { px(u, vel.a); bind(gl, 0, vel.a.tex, u.vel); bind(gl, 1, vel.a.tex, u.src); gl.uniform1f(u.dt, dt); gl.uniform1f(u.keep, drag); gl.uniform2f(u.shift, 0, shift); }); vel.swap();
      this.pass(P.advect, dye.b, (u) => { px(u, vel.a); bind(gl, 0, vel.a.tex, u.vel); bind(gl, 1, dye.a.tex, u.src); gl.uniform1f(u.dt, dt); gl.uniform1f(u.keep, keep); gl.uniform2f(u.shift, 0, shift); }); dye.swap();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  return { QUAD, NOISE, TRI, context, program, ready, quad, texture, noiseTexture, bind, Fluid };
})();
