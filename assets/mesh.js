"use strict";
/* ==========================================================================
   Page switches. Three short scenes, all drawn in shaders on one canvas:
     slash  a blade cuts the page open into the dark, where a net of light waves.
            Three strokes of ink cut across it (assets/strokes.js), and the fifth
            cut splits the dark, net and all, into two halves
     kame   (to the dev grounds) Goku Black charges and fires, pink and black. The
            beam fills the screen and thins out over the new page
     blue   (to the portfolio) the same in blue, by Isagi
   Mesh.go(swap, options) plays one with its sounds; swap() runs while the screen
   is covered, and the new page opens on the hit that ends the call. A click in
   the dark skips ahead. kame and blue end on one flat colour (also in
   style.css, .is-veiled), so they can carry on in another page: stay = stop there.
   In performance mode one plain panel slides across instead (.sweep in style.css).
   ========================================================================== */
window.Mesh = (() => {
  let canvas = document.querySelector("#mesh"); const G = window.InkGL, IN = { slash: 240, kame: 1250, blue: 1250 }, OUT = { slash: 460, kame: 700, blue: 700 }, EARLY = { slash: 40, kame: 0, blue: 0 }; // EARLY: the last cut comes just before the hit
  const HEAD = "precision highp float;varying vec2 v;" + (G ? G.NOISE : "") + `
  uniform float p,q,t,asp; uniform vec2 at,res; uniform vec3 c0,c1,c2,c3; uniform sampler2D ta;
  float sn(vec2 p){ vec2 i=floor(p)+.5,f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tn(i),tn(i+vec2(1.,0.)),f.x),mix(tn(i+vec2(0.,1.)),tn(i+1.),f.x),f.y); }
  float ss(float a,float b,float x){ return smoothstep(a,b,x); }
  float quick(float x){ x=clamp(x,0.,1.); return 1.-pow(1.-x,4.); }
  float beat(float n){ return floor(t*n); }
  float ring(float a){ return a/6.2831853+.5; }
  float around(float a,float n,float y){ float r=ring(a); return mix(sn(vec2(r*n,y)),sn(vec2((r-1.)*n,y)),ss(.85,1.,r)); } // noise around a circle, without a seam
  // n streaks around a circle, redrawn all the time like in a cartoon
  float streaks(float a,float n,float k){ float x=ring(a)*n, i=mod(floor(x),n), h=tn(vec2(i*1.7+.5,k*3.1+.5)); return (1.-ss(0.,.5,abs(fract(x)-.5)))*ss(.35,.8,h); }
  void done(vec3 c,float al){ al=clamp(max(al,min(1.,max(c.r,max(c.g,c.b)))),0.,1.); gl_FragColor=vec4(min(c,vec3(al)),al); }
  `;
  const CUTS = HEAD + `
  uniform sampler2D deep; uniform vec4 nick; uniform float since;
  const vec2 D1=vec2(.8776,.4794),D2=vec2(.9131,-.4078);
  float blade(vec2 w,vec2 o,vec2 d,float run,float fade){ vec2 r=vec2(dot(w-o,d),dot(w-o,vec2(-d.y,d.x))); float head=-3.4+7.2*run, x=(head-r.x), body=step(0.,x)*exp(-x*fade); return body*(exp(-abs(r.y)*260.)*1.6+exp(-abs(r.y)*38.)*.45)+exp(-length(r-vec2(head,0.))*22.)*1.2; }
  // sparks thrown off a cut
  float sparks(vec2 r,float age,float seed){ if(age<=0.)return 0.; float o=0.; for(int i=0;i<2;i++){ float z=.11+.07*float(i), k=floor(r.x/z), h=tn(vec2(k*1.7+seed,3.5+float(i)*9.)), h2=tn(vec2(k*2.9+seed,51.5)); float side=h2>.5?1.:-1.; vec2 c=vec2((k+.5+(h-.5)*.6)*z+age*(h-.5)*.8,side*age*(.25+h*1.5)-age*age*.7), g=r-c; g.x*=.45; o+=exp(-length(g)*170.)*2.*max(0.,1.-age*1.5); } return o; }
  `;
  const SLASH = CUTS + `
  // what is in the dark: the net and the ink
  vec3 dark(vec2 w,vec2 fray){ vec3 c=mix(mix(c0,c1,ss(-asp,asp,w.x)),mix(c2,c3,ss(-asp,asp,w.x)),ss(.3,1.,p)); vec4 d=texture2D(deep,(w+fray)/(vec2(asp,1.)*2.7)+.5); return mix(c*.035+d.rgb,vec3(1.),d.a); }
  void main(){
    vec2 w=(v*2.-1.)*vec2(asp,1.), o=at*vec2(asp,1.); w+=(vec2(tn(vec2(t*91.,3.5)),tn(vec2(7.5,t*83.)))-.5)*.05*(exp(-p*5.)+.55*exp(-since*18.)+step(.001,q)*exp(-q*9.));
    vec2 r=vec2(dot(w-o,D1),dot(w-o,vec2(-D1.y,D1.x))); float open=pow(ss(.22,1.,p),1.5)*(1.+p)*2.3, rough=(sn(vec2(r.x*5.,t*7.))-.5)*.16*ss(0.,.2,open)*(1.-ss(.8,1.,p)), e=open+rough-abs(r.y), in1=ss(-.003,.003,e)*step(.001,open);
    vec3 c=vec3(0.); float al=0., off=pow(ss(.12,1.,q),1.7)*2.5; vec3 lit=mix(mix(c0,c1,.5),mix(c2,c3,.5),ss(.4,1.,p))*1.2;
    if(q<=0.){ al=in1; c=dark(w,vec2(0.))*in1; c+=mix(lit,vec3(1.),.35)*exp(-abs(e)*24.)*step(.001,open)*(1.-ss(.85,1.,p)); c+=mix(lit,vec3(1.),.8)*blade(w,o,D1,ss(0.,.42,p),1.1)*(1.-ss(.35,.8,p))*1.6; c+=mix(lit,vec3(1.),.5)*sparks(r,p*.9,1.5);
      float a=since/.28; if(a<1.)c+=mix(lit,vec3(1.),.6)*blade(w,nick.xy,nick.zw,ss(0.,.4,a),1.)*(1.-a)*(1.-a)*1.5; } // light runs along every new cut
    else{ vec2 n=vec2(-D2.y,D2.x); for(int i=0;i<2;i++){ float s=i==0?1.:-1.; vec2 x=w-s*(n*off+D2*off*.45); float d=s*dot(x,n), k=ss(-.002,.002,d), u=dot(x,D2);
        if(k>0.){ al=k; c=dark(x,(n*s*(sn(vec2(u*11.,t*9.))-.35)+D2*(sn(vec2(u*17.,t*7.+40.))-.5))*.34*exp(-d*6.)*ss(.05,.35,q))*k; } // the net frays where it is torn
        c+=mix(lit,vec3(1.),.45)*(exp(-abs(d)*70.)+exp(-abs(d)*12.)*.35)*ss(.08,.16,q)*(1.-ss(.6,1.,q)); }
      vec2 r2=vec2(dot(w,D2),dot(w,n)); c+=vec3(1.)*blade(w,vec2(0.),D2,ss(0.,.2,q),.7)*(1.-ss(.14,.4,q))*1.8; c+=mix(lit,vec3(1.),.5)*sparks(r2,(q-.08)*1.1,7.5); }
    done(c,al);
  }`;
  /* The dark is drawn first, a third larger than the screen. The net: a sheet of threads that leans back, swells, and
     carries a wave away from every cut. The ink: see strokes.js; its white goes into alpha, its grey ghosts into the colour. */
  const WIDE = 1.35, COLS = 38, LOW = -17, HIGH = 32, GAP = .115;
  const NET_VS = `precision highp float; attribute vec2 a; attribute vec4 b; varying float side,wide; varying vec3 look; uniform vec2 res; uniform float t,asp; uniform vec4 line[3]; uniform float age[3];
  float hgt(vec2 g){ float h=sin(g.x*1.7+g.y*1.1-t*2.7)*.5+sin(g.x*3.1-g.y*2.3+t*2.1)*.3+sin(g.y*3.9+g.x*.8+t*3.3)*.22; for(int i=0;i<3;i++){ float s=age[i]; if(s<0.)continue; float w=abs(dot(g-line[i].xy,vec2(-line[i].w,line[i].z)))-s*2.7; h+=cos(w*8.)*exp(-w*w*6.)*1.7*exp(-s*1.6)*smoothstep(0.,.05,s); } return h; }
  vec3 put(vec2 g){ float h=hgt(g), z=g.y*.66-h*.13; return vec3(vec2(g.x,g.y*.75+h*.115)/(1.+z*.36)*1.12-vec2(0.,.08),h); }
  void main(){ vec3 p0=put(b.xy),p1=put(b.zw),P=a.x<0.?p0:p1; vec2 k=vec2(asp,1.)*${WIDE}, q0=(p0.xy/k*.5+.5)*res, q1=(p1.xy/k*.5+.5)*res, d=normalize(q1-q0+1e-4), g=a.x<0.?b.xy:b.zw; float up=smoothstep(-.8,1.5,P.z), px=res.y/1250.;
    wide=(.55+.75*up)*px; side=a.y*(wide+1.); float run=pow(.5+.5*sin(g.x*2.1+g.y*1.3-t*5.),14.)+pow(.5+.5*sin(g.x*1.4-g.y*2.2+t*4.2+2.),18.); look=vec3((.16+.85*up*up+run*.8)*exp(-max(g.y,0.)*.42),.5+.5*sin(g.x*.9+g.y*.7-t*.8),up);
    gl_Position=vec4((a.x<0.?q0:q1)+vec2(-d.y,d.x)*side,0.,1.); gl_Position.xy=gl_Position.xy/res*2.-1.; }`;
  const NET_FS = `precision highp float; varying float side,wide; varying vec3 look; uniform vec3 A,B; void main(){ float k=1.-smoothstep(wide-.6,wide+.6,abs(side)); vec3 c=mix(mix(A,B,smoothstep(0.,.6,look.y)),vec3(1.,.16,.62),smoothstep(.62,1.,look.y)); c=mix(c,vec3(1.),look.z*look.z*.3); gl_FragColor=vec4(c*k*look.x,0.); }`;
  const INK_VS = `precision highp float; attribute vec2 a; attribute vec4 b; varying vec4 k; uniform float asp; void main(){ k=b; gl_Position=vec4(a/(vec2(asp,1.)*${WIDE}),0.,1.); }`, INK_FS = `precision highp float; varying vec4 k; void main(){ float m=1.-smoothstep(k.y-.6,k.y+.6,abs(k.x)); gl_FragColor=vec4(vec3(k.w*m),k.z*m); }`;
  const KAME = HEAD + `
  uniform vec3 HOT,DEEP,FLAT; uniform vec4 fig; // fig: shape of the picture, where the energy is in it, 0 = on the right and in the shadow or 1 = in the middle and fully lit.
  // strictly one colour and black: what is too bright turns into a light tint, never into another colour
  void one(vec3 c,float al){ float m=max(c.r,max(c.g,c.b)); if(m>1.)c=mix(c/m,mix(HOT,vec3(1.),.9),1.-1./(1.+(m-1.)*.5)); done(c,al); }
  float turb(vec2 x){ return sn(x)*.6+sn(x*2.7+7.)*.4; }
  void main(){
    vec2 P=vec2(v.x,1.-v.y)*vec2(asp,1.);
    vec2 w=(v*2.-1.)*vec2(asp,1.); float l=length(w), far=length(vec2(asp,1.));
    if(q>0.){ // the same beam thins out over the new page
      vec2 D=vec2(.985,.174); float x=dot(w,D), y=dot(w,vec2(-D.y,D.x)), g=1.-q, n=turb(vec2(x*2.2+t*9.,y*3.)), n2=turb(vec2(x*7.+t*24.,y*9.));
      float W=(far+.2)*pow(g,2.2)*(1.+(n-.5)*.7*ss(0.,.15,q)), e=W-abs(y), al=ss(-.006,.02,e); vec3 c=mix(mix(DEEP,HOT,n)*1.1,FLAT,ss(0.,.16+.2*q,e+(n2-.5)*.12))*al; c+=mix(HOT,DEEP,n2)*exp(-abs(e)*(9.+20.*q))*1.1*g*ss(0.,.05,q); c+=vec3(1.)*exp(-abs(y)*90.)*g*g*.6;
      float k=0.; for(int i=0;i<2;i++){ vec2 z=vec2(.34,.055)*(1.+float(i)*.7), u=vec2(x+t*(7.+float(i)*4.),y), j=floor(u/z), f=fract(u/z)-.5; float h=tn(j*1.7+3.5); f.y-=(h-.5)*.6; k+=step(.72,h)*exp(-abs(f.y)*26.)*(1.-ss(.1,.5,abs(f.x))); } c+=mix(HOT,vec3(1.),.4)*k*g*ss(0.,.1,q)*exp(-abs(y)*1.2);
      one(c,al); return; }
    float charge=ss(.08,.6,p), fire=ss(.68,.98,p), shot=step(.68,p), quake=.003+.012*charge*charge+.035*shot*(1.-fire*.6); P+=(vec2(tn(vec2(beat(60.)*1.7,3.5)),tn(vec2(7.5,beat(60.)*2.3)))-.5)*quake;
    float h=min(1.06,mix(1.33,1.15,fig.w)*asp), fw=h*fig.x, zoom=1.+.1*p+.12*fire, up=mix(max(0.,1.-h)*.42,.5-h*.5,fig.w); float left=(asp-fw)*(1.-.5*fig.w); vec2 O=vec2(left+fw*fig.y,up+h*fig.z); float slide=(1.-quick(p/.15))*.9; vec2 C=mix(O,vec2(left+fw*.5,up+h*.5),fig.w), u=((P-C)/zoom+C-vec2(left+slide,up))/vec2(fw,h); O=C+(O-C)*zoom;
    vec2 d=P-O-vec2(slide,0.); float r=length(d), a=atan(-d.y,-d.x);
    // the dark slams in from the right
    float cut=P.x-(P.y-.5)*.34-(asp+.35)+(asp+.95)*quick(p/.17), al=ss(-.002,.002,cut); vec3 c=DEEP*.02;
    float inward=pow(around(a,64.,log(r+.02)*2.6+t*7.),4.); c+=mix(DEEP,HOT,around(a,9.,t))*inward*(.35+1.6*charge)*ss(.05,.5,r); c+=DEEP*streaks(a,150.,beat(16.))*ss(.35,1.3,r)*(.12+.4*charge);
    c+=mix(DEEP,HOT,.5)*exp(-r*2.6)*charge*.7;
    // sparks pulled into his hands
    for(int i=0;i<2;i++){ vec2 z=vec2(30.+float(i)*14.,3.+float(i)), x=vec2(ring(a)*z.x,log(r+.01)*z.y+t*(8.+4.*float(i))), j=floor(x), g=fract(x)-.5; float k=tn(vec2(mod(j.x,z.x)*1.7+.5,j.y*2.3+float(i)*31.)); g.x-=(k-.5)*.5; c+=mix(HOT,vec3(1.),.5)*step(.6,k)*exp(-abs(g.x)*17.)*ss(.5,0.,abs(g.y))*ss(.04,.16,r)*ss(1.5,.4,r)*(.3+1.5*charge); }
    // him: ink, lit by what he holds
    vec2 k=u; float hair=ss(.36,.05,u.y); k.x+=(sin(u.y*46.+t*30.)*.004+sin(u.y*19.-t*23.)*.005)*hair*(.4+charge); k.y+=sin(u.x*40.+t*34.)*.0025*hair*(.4+charge);
    vec4 s=texture2D(ta,clamp(k,.001,.999)); float m=s.a*step(0.,k.x)*step(0.,k.y)*step(k.y,1.)*(1.-ss(.88,1.,k.y-step(1.,h)))*step(k.x,1.02-.02*fig.w), lit=exp(-r*1.9)*(.3+2.2*charge*(.85+.15*sin(t*50.)));
    vec3 him=mix(mix(HOT,vec3(1.),.12)*pow(s.r,1.7)*(.1+.42*lit),vec3(s.r)*(.62+.1*(1.-charge))+mix(HOT,vec3(1.),.25)*pow(s.r,1.4)*lit,fig.w);
    him+=HOT*(1.-texture2D(ta,clamp(k+vec2(.012,0.),0.,1.)).a)*(1.+charge)*1.2; c=mix(c,him,m);
    // the ball of light, with a dark heart
    float R=.012+.085*charge*(1.+.08*sin(t*44.)), heart=ss(R*.75,R*.1,r)*(1.-shot); c+=HOT*exp(-max(r-R,0.)*15./(.4+charge))*(1.+charge)*1.1; c+=vec3(1.)*exp(-abs(r-R)*70.)*charge*1.5; c+=mix(HOT,vec3(1.),.5)*pow(max(0.,1.-abs(sin(a*2.+sn(vec2(beat(22.),2.))*6.))),14.)*exp(-r*3.4)*charge*1.6; c=mix(c,DEEP*turb(d*40.+t*9.)*.7,heart*charge*.85);
    float web=turb(d*5.+beat(15.)*vec2(5.3,2.7)); c+=mix(HOT,vec3(1.),.6)*ss(.02,0.,abs(web-.5))*ss(.55,.7,sn(d*4.+beat(15.)*3.1))*ss(.9,.1,r)*charge*2.2;
    // one frame of black and white ink, then he fires
    float ink=step(.62,p)*step(p,.68); if(ink>.5){ float b=max(m*(1.-s.r),streaks(a,110.,3.)*ss(R*2.2,.6,r)*(1.-m)); c=mix(HOT,vec3(1.),.25)*(1.-ss(.35,.6,b)); }
    if(shot>.5){ vec2 D=normalize(vec2(-1.,.16)); float x=dot(d,D), y=dot(d,vec2(-D.y,D.x)), n=turb(vec2(x*2.4-t*15.,y*4.)), n2=turb(vec2(x*7.-t*34.,y*13.)), grow=.35+pow(fire,1.7)*7., W=(.06+.16*pow(max(x,0.),.75))*grow*(1.+(n-.5)*.55), e=x<0.?W-r:W-abs(y); e=min(e,(p-.68)*34.-x);
      c+=mix(DEEP,HOT,n)*exp(-max(-e,0.)*7.)*1.7; vec3 b=mix(mix(HOT,DEEP,n2)*1.25,FLAT+.1,ss(0.,.1+.12*fire,e+(n2-.5)*.09)); c=mix(c,b,ss(-.006,.01,e)); c+=vec3(1.)*exp(-r*5.)*1.6; c+=mix(HOT,vec3(1.),.5)*streaks(a,90.,beat(30.))*ss(.1,.6,r)*.7; }
    c+=HOT*exp(-abs(cut)*22.)*(1.-ss(.12,.24,p))*1.6; 
    float full=ss(.9,.99,p); c=mix(c*al,FLAT,full); al=max(al,full); // the beam fills the screen
    one(c+HOT*exp(-abs(cut)*30.)*(1.-ss(.12,.22,p)),al);
  }`;
  const PLAY = { slash: SLASH, kame: KAME, blue: KAME };
  // the same blast in two colours: pink by Goku Black, blue by Isagi, out of his gun
  const ART = { kame: "acts/goku-kame", blue: "brand/fighter-cut" }, TONE = { kame: { HOT: [1, .1, .58], DEEP: [.5, 0, .26], FLAT: [1, .3, .72], fig: [.7396, .216, .547, 0] }, blue: { HOT: [.06, .5, 1], DEEP: [0, .1, .62], FLAT: [.2, .62, 1], fig: [.8003, .19, .121, 1] } };
  let gl = null, progs = null, draw = null, noise, blank, deep = null, net, ink, run = 0, busy = false, off = !G; const art = {}, here = new URL("./", document.currentScript.src);
  function begin() {
    if (off || gl) return !off; gl = G.context(canvas, { alpha: true }); if (!gl) { off = true; return false; }
    progs = Object.fromEntries(Object.entries(PLAY).map(([k, fs]) => [k, G.program(gl, G.QUAD, fs)])); progs.net = G.program(gl, NET_VS, NET_FS); progs.ink = G.program(gl, INK_VS, INK_FS); return true;
  }
  function setup() {
    if (draw) return true; if (!begin()) return false;
    try { Object.values(progs).forEach((x) => x.u); } catch (err) { console.warn("Page switch off:", err.message); off = true; return false; }
    draw = G.quad(gl); noise = G.noiseTexture(gl); blank = G.texture(gl, { data: new Uint8Array(4) });
    for (const a of Object.values(art)) { const put = () => { if (a.tex || !a.img.naturalWidth) return; a.tex = soft(); fill(a.img, false); }; if (a.img.complete) put(); else a.img.addEventListener("load", put); }
    // the net: one thin strip per piece of thread. The ink: whatever strokes.js hands over
    const parts = []; for (let c = -COLS; c <= COLS; c++) for (let j = LOW; j <= HIGH; j++) { if (c < COLS) parts.push(c * GAP, j * GAP, (c + 1) * GAP, j * GAP); if (j < HIGH) parts.push(c * GAP, j * GAP, c * GAP, (j + 1) * GAP); }
    const vao = (prog, first, step, rest, stride, start) => { const v = gl.createVertexArray(), at = gl.getAttribLocation(prog.p, "b"); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, first); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0); gl.bindBuffer(gl.ARRAY_BUFFER, rest); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, stride, start); gl.vertexAttribDivisor(at, step); gl.bindVertexArray(null); return v; }, buffer = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); if (d) gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; };
    net = { n: parts.length / 4, vao: vao(progs.net, buffer([-1, -1, 1, -1, -1, 1, 1, 1]), 1, buffer(parts), 0, 0) }; const b = buffer(); ink = { n: 0, b, vao: vao(progs.ink, b, 0, b, 24, 8) };
    return true;
  }
  const soft = () => { const x = G.texture(gl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return x; };
  function fill(image, pre = true) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D); }
  const fetchArt = () => { for (const [k, n] of Object.entries(ART)) if (!art[k]) { const img = new Image(); img.src = new URL(n + ".webp", here); art[k] = { img, tex: null }; } };
  const cut = (v) => Math.max(0, Math.min(1, v)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  function size() {
    const d = Math.min(devicePixelRatio || 1, 1.5); canvas.width = innerWidth * d; canvas.height = innerHeight * d;
    const w = Math.round(canvas.width * 1.1), h = Math.round(canvas.height * 1.1); if (deep?.w === w && deep.h === h) return; if (deep) { gl.deleteTexture(deep.tex); gl.deleteFramebuffer(deep.fbo); }
    deep = { w, h, tex: G.texture(gl, { w, h }), fbo: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, deep.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, deep.tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /* the net and the ink, into their own picture */
  function paintDeep(ms, { from, to, scene, first }) {
    const sec = ms / 1000, asp = innerWidth / innerHeight, data = scene.draw(sec, deep.h / 2 / WIDE), k = cut(ms / 400), done = [first, ...scene.cuts].filter((c) => c.at <= sec).slice(-3); let u;
    if (data) { ink.n = data.length / 6; gl.bindBuffer(gl.ARRAY_BUFFER, ink.b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, deep.fbo); gl.viewport(0, 0, deep.w, deep.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(progs.net.p); u = progs.net.u; gl.uniform2f(u.res, deep.w, deep.h); gl.uniform1f(u.asp, asp); gl.uniform1f(u.t, sec + 1); gl.uniform3fv(u.A, mix(from[0], to[0], k)); gl.uniform3fv(u.B, mix(from[1], to[1], k)); const lines = new Float32Array(12), ages = new Float32Array(3).fill(-1); done.forEach((c, i) => { lines.set([c.x, c.y, c.c, c.s], i * 4); ages[i] = sec - c.at; }); gl.uniform4fv(u.line, lines); gl.uniform1fv(u.age, ages);
    gl.bindVertexArray(net.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, net.n);
    if (ink.n) { gl.blendEquation(gl.MAX); gl.useProgram(progs.ink.p); gl.uniform1f(progs.ink.u.asp, asp); gl.bindVertexArray(ink.vao); gl.drawArrays(gl.TRIANGLES, 0, ink.n); gl.blendEquation(gl.FUNC_ADD); }
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return done.at(-1);
  }
  function paint(ms, look) {
    const { x, y, from, to, hold, act, first } = look, last = act === "slash" ? paintDeep(ms, look) : null;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND); gl.useProgram(progs[act].p); const u = progs[act].u, since = ms - IN[act] - hold;
    gl.uniform1f(u.p, cut(ms / IN[act])); gl.uniform1f(u.q, since > 0 ? Math.max(.0001, cut(since / OUT[act])) : 0); gl.uniform1f(u.t, (ms / 1000) % 20 + 1); gl.uniform1f(u.asp, innerWidth / innerHeight); gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform2f(u.at, x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
    gl.uniform3fv(u.c0, from[0]); gl.uniform3fv(u.c1, from[1]); gl.uniform3fv(u.c2, to[0]); gl.uniform3fv(u.c3, to[1]); G.bind(gl, 1, noise, u.noise);
    if (last) { G.bind(gl, 2, deep.tex, u.deep); gl.uniform4f(u.nick, last.x, last.y, last.c, last.s); gl.uniform1f(u.since, last === first ? 9 : ms / 1000 - last.at); }
    const tone = TONE[act]; if (tone) { for (const k of ["HOT", "DEEP", "FLAT"]) gl.uniform3fv(u[k], tone[k]); gl.uniform4fv(u.fig, tone.fig); G.bind(gl, 2, art[act]?.tex || blank, u.ta); }
    draw();
  }
  /* what is heard in a scene besides the call: name, second, loudness, speed */
  const NOISES = { slash: (V, cuts) => [["slash", 0, .5, 1], ...cuts.map((c, i) => ["slash", c.at, .42, 1.1 + i * .14]), ["slash", V - .06, .6, .86]], kame: () => [["fire", 0, .8, 1]], blue: () => [["fire", 0, .8, 1.09]] };
  /* performance mode: the browser only has to move one panel, so it costs next to nothing */
  const SLIDE = { slash: 300, kame: 640, blue: 640 }; let panel = null;
  async function slide(swap, { from, to, act = "slash", stay = false }) {
    busy = true; const me = ++run, p = panel = document.createElement("div"), t0 = performance.now(), V = 700, rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255))})`, move = (a, b, duration, easing) => p.animate([{ transform: `translateX(${a}%) skewX(-14deg)` }, { transform: `translateX(${b}%) skewX(-14deg)` }], { duration, easing, fill: "both" }).finished.catch(() => {});
    p.className = "sweep"; p.dataset.act = act; p.setAttribute("aria-hidden", "true"); p.style.setProperty("--a", rgb(from[0])); p.style.setProperty("--b", rgb(to[1])); document.body.append(p); window.Sound?.call(V / 1000, !stay, act === "slash" ? [["slash", 0, .5, 1]] : []);
    await move(-116, 0, SLIDE.slash, "cubic-bezier(.4, 0, .2, 1)"); if (me !== run) return; swap(); if (stay) return;
    await new Promise((r) => setTimeout(r, Math.max(60, V - 40 - (performance.now() - t0)))); await move(0, 116, 420, "cubic-bezier(.5, 0, .75, .5)"); if (me === run) clear();
  }
  /* swap() runs once the screen is covered */
  async function go(swap, { x = innerWidth / 2, y = innerHeight / 2, from, to, act = "slash", stay = false } = {}) {
    const S = window.Sound;
    if (FX.motionOff() || busy) { if (!busy) S?.call(); swap(); return false; } if (FX.perf()) { slide(swap, { from, to, act, stay }); return true; } fetchArt(); if (!setup()) { swap(); return false; }
    busy = true; const me = ++run, V = act === "slash" ? 700 : IN[act] + 40, hold = stay ? 1e6 : V - EARLY[act] - IN[act], asp = innerWidth / innerHeight; let t0 = 0, now = 0, swapped = false, struck = stay;
    size(); const look = { x, y, from, to, hold, act, stay }; if (act === "slash") { look.scene = window.Strokes.scene(V / 1000, asp); look.first = { at: 0, x: (x / innerWidth * 2 - 1) * asp, y: 1 - y / innerHeight * 2, c: .8776, s: .4794 }; ink.n = 0; }
    S?.call(V / 1000, !stay, NOISES[act](V / 1000, look.scene?.cuts));
    const skip = (e) => { if (e.type === "keydown" && e.key !== "Escape") return; const left = V - EARLY[act] - (now - t0); if (!swapped || stay || left < 60) return; e.preventDefault(); t0 -= left; S?.cut(); S?.hit(); }, bye = () => { canvas.style.pointerEvents = ""; canvas.removeEventListener("pointerdown", skip); removeEventListener("keydown", skip); }; canvas.addEventListener("pointerdown", skip); addEventListener("keydown", skip);
    requestAnimationFrame(function frame(n) {
      if (me !== run) { bye(); return; } now = n; if (!t0) t0 = now - 12; const ms = now - t0; paint(ms, look); canvas.style.display = "block";
      if (ms >= IN[act] && !swapped) { swapped = true; canvas.style.pointerEvents = "auto"; swap(); Scene.rush(.9); }
      if (ms >= V && !struck) { struck = true; Scene.hit(innerWidth / 2, innerHeight / 2, 1.6); } if (ms > IN[act] + hold) canvas.style.pointerEvents = "";
      if (ms < IN[act] + hold + OUT[act]) requestAnimationFrame(frame); else { bye(); clear(); }
    });
    return true;
  }
  function clear() { run++; canvas.style.display = ""; canvas.style.pointerEvents = ""; busy = false; panel?.remove(); panel = null; if (!FX.live()) free(); }
  // gives the graphics memory back
  function free() { if (!gl) return; const fresh = canvas.cloneNode(); fresh.width = fresh.height = 1; gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.replaceWith(fresh); canvas = fresh; gl = progs = draw = deep = null; for (const a of Object.values(art)) a.tex = null; }
  // get everything ready while nothing is happening, so the first click is instant
  let timer; const warm = async () => { if (draw || !FX.live() || !begin()) return; fetchArt(); try { await G.ready(gl, Object.values(progs)); } catch {} if (draw || busy || !gl || !setup()) return; size(); const c = Scene.colours, asp = innerWidth / innerHeight; for (const act of Object.keys(PLAY)) paint(0, { x: 0, y: 0, from: c, to: c, hold: 0, act, scene: window.Strokes.scene(.7, asp), first: { at: 0, x: 0, y: 0, c: 1, s: 0 } }); };
  const soon = (ms) => { clearTimeout(timer); timer = setTimeout(warm, ms); }; addEventListener("load", () => soon(document.documentElement.classList.contains("has-gate") ? 250 : 1500));
  document.addEventListener("sky:motion", () => { if (!FX.live()) { if (!busy) free(); } else if (document.readyState === "complete") soon(3000); });
  return { go, clear, get IN() { return FX.perf() ? SLIDE : IN; }, get busy() { return busy; } };
})();
