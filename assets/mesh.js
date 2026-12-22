"use strict";
/* ==========================================================================
   Page switch. A mesh of glass triangles unfolds from where you clicked,
   bending and tinting the live 3D scene behind it, shows the name of the next
   page while it covers the screen, and then peels away from that page.
   ========================================================================== */
window.Mesh = (() => {
  const canvas = document.querySelector("#mesh"), scene = document.querySelector("#scene"), G = window.InkGL, IN = 480, HOLD = 130, OUT = 640;
  const VS = `#version 300 es
  precision highp float; layout(location=0) in vec2 a; layout(location=1) in vec2 c; layout(location=2) in vec3 bary; layout(location=3) in float rnd;
  uniform float p,q,t,asp; uniform vec2 at; out vec3 P,B; out vec2 uv; out float fade;
  void main(){
    vec2 A=vec2(asp,1.); float d=length((c-at)*A)/(asp+1.); float i=clamp(p*2.1-d*1.05-rnd*.12,0.,1.), o=clamp(q*2.1-d*1.05-rnd*.12,0.,1.);
    i=1.-pow(1.-i,3.); o=o*o*o; float s=mix(.0,1.02,i)*mix(1.,.0,o); vec2 l=(a-c)*s*A; vec2 w=c*A; vec2 dir=normalize(w-at*A+1e-3);
    float ax=(1.-i)*2.6-o*2.9; float z=dot(l,dir)*sin(ax); l-=dir*dot(l,dir)*(1.-cos(ax));
    float r=length(w-at*A); z+=(sin(r*7.-t*9.)*.05+sin(w.x*4.+t*3.)*.03)*i*(1.-o)+(1.-i)*.7+o*.9; w-=dir*(1.-i)*.28; w+=dir*o*.4;
    P=vec3(w+l,z); B=bary; uv=c*.5+.5; fade=smoothstep(0.,.25,i)*(1.-smoothstep(.6,1.,o)); gl_Position=vec4(P.xy/A,-z*.2,1.-z*.34);
  }`;
  const FS = `#version 300 es
  precision highp float; in vec3 P,B; in vec2 uv; in float fade; uniform vec3 c0,c1,c2,c3; uniform float t,mixv,asp; uniform vec2 res; uniform sampler2D word,scene; out vec4 o;
  void main(){
    vec3 n=normalize(cross(dFdx(P),dFdy(P))); if(n.z<0.)n=-n; vec3 L=normalize(vec3(.4,.7,.75)),V=vec3(0.,0.,1.); float df=max(0.,dot(n,L)),sp=pow(max(0.,dot(reflect(-L,n),V)),26.),fr=pow(1.-abs(n.z),2.);
    float g=clamp(uv.y*.7+uv.x*.4+sin(uv.x*5.+t*2.)*.12+n.x*.5,0.,1.); vec3 a=mix(c0,c1,g),b=mix(c2,c3,g),c=mix(a,b,mixv);
    vec2 S=gl_FragCoord.xy/res; S.y=1.-S.y; vec2 k=n.xy*vec2(1.,-1.)*.2; vec3 bent=vec3(texture(scene,S+k*.84).r,texture(scene,S+k).g,texture(scene,S+k*1.16).b); // what is behind the glass
    vec3 g0=bent*mix(c,vec3(1.),.06)*(.34+.3*df)+c*(.05+.4*pow(df,3.)+.5*fr)+b*sp*.5;
    vec3 w=fwidth(B),e=smoothstep(w*.4,w*1.7,B); float line=1.-min(e.x,min(e.y,e.z)); g0+=mix(a,b,.5+.5*n.x)*line*.95;
    vec2 T=vec2((P.x/asp)*.5+.5,.5-P.y*.5); g0*=1.-.8*min(1.,textureLod(word,T,5.).a*1.7); g0=mix(g0,vec3(1.),texture(word,T).a); o=vec4(g0,1.)*fade;
  }`;
  let gl = null, prog, n = 0, vao = null, letters, behind, busy = false, off = !G; const plate = document.createElement("canvas");
  function begin() { if (off || gl) return !off; gl = G.context(canvas, { alpha: true, antialias: true }); if (gl) prog = G.program(gl, VS, FS); else off = true; return !off; }
  function setup() {
    if (vao) return true; if (!begin()) return false;
    try { prog.u; } catch (err) { console.warn("Mesh off:", err.message); off = true; return false; }
    // an uneven grid, every triangle on its own so it can fold
    const X = innerWidth < 800 ? 12 : 26, Y = innerWidth < 800 ? 18 : 15, pts = [], d = []; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let j = 0; j <= Y; j++) for (let i = 0; i <= X; i++) pts.push([(i + (i % X ? (r() - .5) * .62 : 0)) / X * 2.16 - 1.08, (j + (j % Y ? (r() - .5) * .62 : 0)) / Y * 2.16 - 1.08]);
    const tri = (a, b, c) => { const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], k = r(); [a, b, c].forEach((p, i) => d.push(...p, ...m, +(i === 0), +(i === 1), +(i === 2), k)); };
    for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const a = pts[j * (X + 1) + i], b = pts[j * (X + 1) + i + 1], c = pts[(j + 1) * (X + 1) + i], e = pts[(j + 1) * (X + 1) + i + 1]; if (r() < .5) { tri(a, b, c); tri(b, e, c); } else { tri(a, b, e); tri(a, e, c); } }
    vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    [[0, 2, 0], [1, 2, 8], [2, 3, 16], [3, 1, 28]].forEach(([l, c, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 32, o); });
    n = d.length / 8; letters = G.texture(gl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); behind = G.texture(gl); return true;
  }
  function write(text) {
    const w = plate.width = canvas.width, h = plate.height = canvas.height, x = plate.getContext("2d");
    if (text) { let s = h * .4; const font = () => { x.font = `400 ${s}px "Protest Revolution", Archivo, sans-serif`; }; font(); s *= Math.min(1, w * .84 / x.measureText(text).width); font(); x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff"; x.fillText(text, w / 2, h / 2); }
    gl.bindTexture(gl.TEXTURE_2D, letters); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate); gl.generateMipmap(gl.TEXTURE_2D);
  }
  const ease = (t) => (t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
  function size() { const d = Math.min(devicePixelRatio || 1, 1.5); canvas.width = innerWidth * d; canvas.height = innerHeight * d; }
  function paint(ms, { x, y, from, to }) {
    gl.bindTexture(gl.TEXTURE_2D, behind); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, scene);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(prog.p); const u = prog.u;
    gl.uniform1f(u.p, Math.min(1, ms / IN)); gl.uniform1f(u.q, Math.max(0, Math.min(1, (ms - IN - HOLD) / OUT))); gl.uniform1f(u.t, ms / 1000); gl.uniform1f(u.asp, innerWidth / innerHeight); gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform2f(u.at, x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); gl.uniform1f(u.mixv, ease(Math.min(1, ms / (IN + 200))));
    gl.uniform3fv(u.c0, from[0]); gl.uniform3fv(u.c1, from[1]); gl.uniform3fv(u.c2, to[0]); gl.uniform3fv(u.c3, to[1]); G.bind(gl, 0, letters, u.word); G.bind(gl, 1, behind, u.scene); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, n); gl.bindVertexArray(null);
  }
  /* swap() runs once the screen is covered */
  function go(swap, { x = innerWidth / 2, y = innerHeight / 2, word = "", from, to } = {}) {
    if (FX.motionOff() || busy || !setup()) { swap(); return; }
    busy = true; size(); write(word); let t0 = 0, swapped = false; const look = { x, y, from, to };
    requestAnimationFrame(function frame(now) {
      if (!t0) t0 = now - 12; const ms = now - t0; paint(ms, look); canvas.style.display = "block";
      if (ms >= IN && !swapped) { swapped = true; swap(); Scene.rush(.9); }
      if (ms < IN + HOLD + OUT) requestAnimationFrame(frame); else { canvas.style.display = ""; busy = false; }
    });
  }
  // get the shaders ready while nothing is happening, so the first click is instant
  addEventListener("load", () => setTimeout(async () => { if (vao || FX.motionOff() || !begin()) return; try { await G.ready(gl, [prog]); } catch {} if (vao || !setup()) return; size(); write("skyvaint"); const c = Scene.colours; paint(IN, { x: 0, y: 0, from: c, to: c }); }, 1500));
  return { go };
})();
