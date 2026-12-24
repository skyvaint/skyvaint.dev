"use strict";
/* ==========================================================================
   One live 3D scene behind the whole site (WebGL2, no libraries).

   - A black hole behind the fighter. Every pixel follows its own light ray as
     gravity bends it, so the disk really does wrap over and under the shadow.
   - Up to 64,000 particles with spring physics on the graphics card. They
     build the fighter, get swallowed by the hole, pour down onto the big
     numbers and then re-form as one object per page.
   - The page is black. Where a section with data-band meets one without, a
     glowing mesh runs across that never stands still.
   - A second drawing (data-shape="goku") hovers in a black aura with lightning
     running over it, and burns into particles like the fighter does.
   - Light is purple, cyan, blue and pink only, blended from page to page, and
     is masked away from everything marked data-quiet so text stays readable.

   Objects sit wherever the page has an element with data-shape and scroll with
   it. Nothing on the page is pinned.
   data-hole on a page's first object: scrolling breaks it up, a black hole opens
   in it, swallows it and pours it out as the next object (the fighter always does).
   data-grab on an area: drag turns the objects, a click sends a shock wave, holding
   draws the particles in. The dev pages (dev/) use both.
   data-front on a fighter: draw him as on the home page (eyes, dark halo); data-foot = where he fades out.
   data-core: where the hole sits when it is not behind the first object, and
   Scene.steer = 0..1 moves the light between two objects without scrolling. The
   entrance (gate.js) uses both.
   The graphics card is timed before the first picture and watched afterwards. A slow
   one gets fewer particles and a lower resolution, not fewer frames. If that is not
   enough, the page changes to performance mode (assets/fx.js): then nothing in this
   file runs, and the page shows the pictures of the scene in assets/still/.
   ========================================================================== */
(() => {
  const here = document.currentScript.src, root = document.documentElement, G = window.InkGL, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* the only four colours on the site, and which two light each object */
  const PURPLE = "#8b3dff", CYAN = "#1fd6ff", BLUE = "#2b59ff", PINK = "#ff3fa4";
  const LIGHT = {
    hero: [PURPLE, CYAN], n0: [PURPLE, CYAN], n1: [BLUE, CYAN], n2: [BLUE, PINK], n3: [PINK, PURPLE], fighter: [BLUE, PURPLE], goku: [PINK, PURPLE], ball: [BLUE, CYAN], avatar: [PINK, PURPLE],
    knot: [PURPLE, BLUE], panels: [CYAN, BLUE], city: [PINK, PURPLE], gem: [PURPLE, CYAN], plane: [BLUE, PINK], name: [PURPLE, PINK], saturn: [CYAN, PURPLE], helix: [BLUE, PINK], chain: [PURPLE, CYAN], ask: [PINK, BLUE],
  };

  /* Colours are blended by hue (OKLCH). The four sit side by side on the wheel, cyan - blue - purple - pink,
     so everything in between is one of them too and never grey. */
  const lin = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4), gam = (c) => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);
  const lab = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)), l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b), x = 1.978 * l - 2.4286 * m + .4506 * s, y = .0259 * l + .7828 * m - .8087 * s, hue = Math.atan2(y, x); return [.2105 * l + .7936 * m - .0041 * s, Math.hypot(x, y), hue + Math.PI * 2]; };
  const rgb = ([L, C, h]) => { const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + .3963 * a + .2158 * b) ** 3, m = (L - .1056 * a - .0639 * b) ** 3, s = (L - .0895 * a - 1.2915 * b) ** 3; return [4.0767 * l - 3.3077 * m + .231 * s, -1.2684 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s].map((c) => clamp(gam(clamp(c)))); };
  const LAB = Object.fromEntries(Object.entries(LIGHT).map(([k, v]) => [k, v.map(lab)])), blend = (a, b, t) => rgb(a.map((v, i) => mix(v, b[i], t)));

  const idle = { hit() {}, rush() {}, kick() {}, refresh() {}, at() { return null; }, ready: false };
  const api = window.Scene = {
    ...idle, spin: { a: 0, b: 0, va: 0, vb: 0, to: null, drift: 0 }, steer: null,
    colours: [rgb(LAB.hero[0]), rgb(LAB.hero[1])],
    coloursOf: (shape) => LAB[shape].map(rgb),
    coloursAt(target) { const n = target.matches("[data-shape]") ? target : target.querySelector("[data-shape]") || target.closest("section, footer")?.querySelector("[data-shape]"); return (LAB[n?.dataset.shape] || LAB.hero).map(rgb); },
  };
  /* No graphics card at all, and chips known to be too slow, so nobody waits for the speed test.
     Firefox only names "a similar" chip; there the test decides. */
  const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;
  const WEAK = /^(?!.*or similar).*(?:powervr|mali-(?:\d|t|g31|g5)|adreno\D+(?:[2-5]\d\d|6[01]\d)|intel.*\bu?hd graphics [2-6]\d{2,3}|radeon(?:\(tm\))? (?:hd|r[2-5])\b)/i;

  function run() { // starts the scene; gives back how to take it down again
    const canvas = $("#scene"), home = $(".hero"), ctl = new AbortController(), on = { signal: ctl.signal }; let alive = true;
    const giveUp = (why) => { console.warn("3D scene off:", why); FX.none(); };
    const gl = G && G.context(canvas, { alpha: false });
    if (!gl) return giveUp("needs WebGL2");
    const free = () => { const fresh = canvas.cloneNode(); fresh.width = fresh.height = 1; gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.replaceWith(fresh); }; // all graphics memory, at once
    const info = gl.getExtension("WEBGL_debug_renderer_info"), gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
    if (SOFTWARE.test(gpu)) { free(); return giveUp("no graphics card available"); }
    if (WEAK.test(gpu) && FX.slow(14)) { free(); return; }
    const small = Math.min(innerWidth, innerHeight) < 620, MAX = small ? 24000 : 64000, RANGE = 8;

    /* ================================================================ shaders */
    const SIM_VS = `#version 300 es
    precision highp float;
    layout(location=0) in vec4 pos; layout(location=1) in vec3 vel; layout(location=2) in vec4 s0; layout(location=3) in vec4 s1; layout(location=4) in vec4 rnd;
    uniform mat4 m0,m1; uniform float k,dt,t,asp,relief,swirl,suck,ride; uniform vec2 flowSize; uniform sampler2D flow; uniform vec4 hit; uniform vec3 hold,core;
    out vec4 oPos; out vec3 oVel;
    vec3 curl(vec3 p){ return vec3(sin(p.y*2.3+t*.7)+cos(p.z*1.9-t*.4),sin(p.z*2.1+t*.5)+cos(p.x*2.6+t*.6),sin(p.x*1.8-t*.6)+cos(p.y*2.4+t*.3)); }
    void main(){
      float e=clamp(k*1.7-rnd.x*.7,0.,1.); vec3 a=(m0*vec4(s0.xyz*${RANGE}.*vec3(1.,1.,relief),1.)).xyz, b=(m1*vec4(s1.xyz*${RANGE}.,1.)).xyz; vec3 T; float lum;
      if(suck>.5){ // spiral into the hole, then burst out as the first number
        float s=smoothstep(0.,.6,e), w=smoothstep(.6,1.,e); vec3 d=a-core; float an=s*s*(5.+3.*rnd.y), c=cos(an), n=sin(an); d.xy=mat2(c,n,-n,c)*d.xy*(1.-s); d.y*=mix(1.,.3,s); d.z*=1.-s; T=mix(core+d,b,w); T+=curl(T*2.+rnd.yzw*3.)*sin(3.14159*w)*.22*rnd.y; lum=mix(s0.w,s1.w,w)*(1.+s*(1.-w)); }
      else { e=smoothstep(0.,1.,e); float mid=sin(3.14159*e); T=mix(a,b,e)+curl(mix(a,b,e)*1.4+rnd.yzw)*mid*(.12+.26*rnd.y); lum=mix(s0.w,s1.w,e); }
      T+=curl(T*3.+rnd.zwy*4.)*(.0024+swirl*.05);
      if(rnd.w>.965){ vec3 d=(rnd.xyz-.5)*vec3(asp*2.7,2.7,3.4); d.y=mod(d.y+t*.025*(.4+rnd.x)+1.35,2.7)-1.35; T=d+curl(d+rnd.yzx*6.)*.05; lum=.4; } // drifting dust
      vec3 p=pos.xyz, v=vel; float per=3./max(.2,3.-p.z); p.y+=ride/per*(rnd.w>.965?.35:.92); vec2 s=p.xy*per;
      v+=(T-p)*mix(24.,54.,rnd.y)*dt; v*=exp(-dt*mix(6.5,9.5,rnd.z));
      vec2 f=texture(flow,s/vec2(asp,1.)*.5+.5).xy/flowSize*2.*vec2(asp,1.); v.xy+=f*dt*(2.5+3.5*rnd.x); v.z+=length(f)*(rnd.y-.4)*dt*3.;
      if(hit.z<1.4){ vec2 d=s-hit.xy; float r=length(d)+1e-3; float w=exp(-pow((r-hit.z*3.4)*4.5,2.))*exp(-r*.75); v+=vec3(d/r,(rnd.z-.35)*1.6)*w*hit.w*(.4+rnd.x)*62.*dt; }
      if(hold.z>0.){ vec2 d=hold.xy-s; float r=length(d)+.05; v.xy+=(d/r*2.6+vec2(-d.y,d.x)/r*5.5)*hold.z*exp(-r*.9)*dt*7.; v.z+=(rnd.z-.5)*hold.z*exp(-r)*dt*9.; }
      p+=v*dt; oPos=vec4(p,mix(pos.w,lum,1.-exp(-dt*7.))); oVel=v;
    }`;
    const DOT_VS = `#version 300 es
    precision highp float; layout(location=0) in vec4 pos; layout(location=1) in vec3 vel; layout(location=4) in vec4 rnd;
    uniform float asp,px,dens,t,size,tint; uniform vec3 A,B; out vec3 col;
    void main(){
      float d=3.-pos.z, per=3./max(d,.05); vec2 s=pos.xy*per; float dust=step(.965,rnd.w), coc=pow(abs(pos.z)*(.45+dust),1.6)*.0065, S=((.0022+.0017*rnd.y+dust*.0014)*per*size+coc)*px;
      gl_PointSize=clamp(S,1.,70.); gl_Position=d<.12?vec4(9.):vec4(s/vec2(asp,1.),0.,1.);
      float sp=min(length(vel),3.); vec3 c=mix(A,B,clamp(rnd.y*.8+sin(t*.4+rnd.x*6.)*.15+.1,0.,1.)); c=mix(vec3(1.),c*1.25,clamp(step(rnd.z,.42)+sp*.35+tint,0.,1.));
      float keep=.0033*px/max(S,1.); col=c*pos.w*(.75+.25*sin(t*(1.+rnd.x*3.)+rnd.y*40.))*(1.+sp*.45)*dens*min(1.,keep*keep)*smoothstep(.12,.6,d);
    }`;
    const DOT_FS = "#version 300 es\nprecision highp float; in vec3 col; out vec4 o; void main(){ vec2 q=gl_PointCoord-.5; float d=dot(q,q)*4.; if(d>1.)discard; o=vec4(col*(1.-d*d*.75),0.); }";

    const F = "precision highp float;varying vec2 v;" + G.NOISE + "uniform float asp,t;uniform vec3 A,B;const vec3 PINK=vec3(1.,.247,.643),PURPLE=vec3(.545,.24,1.),CYAN=vec3(.12,.84,1.),BLUE=vec3(.17,.35,1.);";
    const HOLE_FS = F + `uniform vec4 bh; uniform float steps;
    float strands(float R,float a){ vec2 c=vec2(cos(a),sin(a)); return tn(vec2(R*7.+c.x*1.8,c.y*1.8+20.))*.5+tn(vec2(R*19.+c.x*3.1,c.y*3.1+90.))*.32+tn(vec2(R*47.+c.x*4.,c.y*4.+150.))*.18; }
    /* light rays around a black hole of radius 1: x'' = -1.5 h^2 x / r^5 */
    vec4 hole(vec2 p){
      vec3 look=normalize(vec3(0.,-.2,1.)), U=vec3(0.,look.z,-look.y); vec3 x=vec3(p.x,0.,0.)+U*p.y-look*13., d=look; vec3 h=cross(x,d); float h2=dot(h,h), acc=0., front=0.; vec3 c=vec3(0.);
      for(int i=0;i<72;i++){ if(float(i)>steps)break; float r2=dot(x,x), r=sqrt(r2); if(r<1.){acc=1.;break;} if(r2>190.&&dot(x,d)>0.)break; float dt=clamp((r-.85)*.17,.05,1.4);
        d-=1.5*h2*x/(r2*r2*r)*dt; vec3 n=x+d*dt;
        if(x.y*n.y<0.){ vec3 q=mix(x,n,x.y/(x.y-n.y)); float R=length(q.xz); if(R>2.4&&R<12.){
          float a=atan(q.z,q.x), W=1.9*pow(3./R,1.5), f=fract(t*.09), g=fract(t*.09+.5); float s=mix(strands(R,a+W*f*11.),strands(R,a+W*g*11.),abs(f*2.-1.));
          vec3 T=vec3(-q.z,0.,q.x)/R; float D=1./(1.+.5*sqrt(3./R)*dot(T,normalize(d))); float I=pow(2.7/R,1.7)*smoothstep(2.4,3.1,R)*smoothstep(12.,6.5,R)*(.1+pow(s,2.6)*5.2)*pow(D,1.5);
          vec3 k=mix(vec3(1.),mix(CYAN,BLUE,smoothstep(3.2,4.6,R)),smoothstep(2.4,3.3,R)*.92); k=mix(k,PURPLE,smoothstep(4.6,7.,R)); k=mix(k,PINK,smoothstep(1.02,.72,D)*.75);
          c+=(1.-acc)*k*I*1.25; float o=clamp(I*.9,0.,.92); if(dot(q,look)<0.)front=max(front,(1.-acc)*clamp(I*1.3,0.,1.)); acc+=(1.-acc)*o; } }
        x=n; }
      return vec4(c,front);
    }
    void main(){ vec2 q=((v*2.-1.)*vec2(asp,1.)-bh.xy)/bh.z; q=mat2(.95,.31,-.31,.95)*q; gl_FragColor=dot(q,q)<230.?hole(q)*bh.w:vec4(0.); }`;
    /* everything soft, at a quarter of the size: light on the rim of the window, ink light behind the
       cursor and, in alpha, how much to dim for the words */
    const MIST_FS = F + `uniform sampler2D dye; uniform vec2 res; uniform float edge,stir; uniform int words; uniform vec4 box[12]; uniform float calm[12];
    void main(){
      vec3 o=vec3(0.); vec2 e=abs(v-.5)*2., p=(v*2.-1.)*vec2(asp,1.), P=vec2(v.x,1.-v.y)*res; float g=(smoothstep(.62,1.12,e.x)*.8+smoothstep(.7,1.25,e.y)*.7)*step(.001,edge), q=0.;
      if(g>0.){ float n=fbm(p*3.4+vec2(t*.22,-t*.16)), a=fbm(p*1.7+vec2(-t*.14,t*.1)); o+=mix(A,B,smoothstep(.36,.62,a))*g*g*smoothstep(.3,.72,n)*edge; }
      if(stir>0.){ vec4 D=texture2D(dye,v); o+=A*D.g*.5+B*D.b*.5; }
      for(int i=0;i<12;i++){ if(i>=words)break; vec2 d=abs(P-box[i].xy)-box[i].zw; float s=length(max(d,0.))+min(max(d.x,d.y),0.); q=max(q,calm[i]*smoothstep(96.,2.,s)); }
      gl_FragColor=vec4(o,q);
    }`;
    const BEHIND = "uniform sampler2D back,mist;uniform float holeOn;vec3 behind(vec2 u){vec3 c=texture2D(mist,u).rgb;if(holeOn>0.)c+=texture2D(back,u).rgb;return c;}"; // what the drawings stand in front of
    /* the drawn fighter: solid at rest, burning away into particles */
    /* Hold a click on a drawing and it falls apart, triangle by triangle, starting at the pointer.
       tri(p): the triangle p is in. xy = its centre, z = a random number for it, w = 1 in its middle and 0 on its edges */
    const SHARDS = `uniform vec3 grip; vec4 tri(vec2 p){ const float U=.2113248654; vec2 i=floor(p+(p.x+p.y)*.36602540378); vec2 q=p-i+(i.x+i.y)*U; vec2 o=q.x>q.y?vec2(1.,0.):vec2(0.,1.);
      vec2 b=o-U, c=vec2(1.-2.*U); vec2 m=(b+c)/3.; float d1=abs(b.x*q.y-b.y*q.x), d2=abs(c.x*q.y-c.y*q.x), d3=abs((c.x-b.x)*(q.y-b.y)-(c.y-b.y)*(q.x-b.x));
      return vec4(p-q+m, fract(sin(dot(i+o*.37,vec2(12.9898,78.233)))*43758.5453), min(d1,min(d2,d3))/.19245); }
    // x = how far this triangle is gone, y = its glowing edge, z = 1 where there is still picture. p slides towards the pointer
    vec3 shard(inout vec2 p,float high){ if(grip.z<.01)return vec3(0.,0.,1.); float cell=high/19.; vec4 T=tri(p/cell); vec2 d=T.xy*cell-grip.xy; float r=length(d)/high, k=clamp(grip.z*2.3-r*2.2-T.z*.4,0.,1.05);
      p+=(d*.35+vec2(-d.y,d.x)*.5*(T.z-.3))*k*k; float near=smoothstep(0.,.12,grip.z*2.3-r*2.2-T.z*.4+.12); return vec3(k,max(smoothstep(.1,0.,abs(T.w-k))*step(.001,k),smoothstep(.09,0.,T.w)*.55)*near*(1.-smoothstep(.85,1.05,k)),smoothstep(k-.03,k+.03,T.w+step(k,.001))); }
    `;
    const ART_FS = F + SHARDS + `uniform sampler2D fighter,soft,back; uniform vec2 res,mouse,kick; uniform vec4 fr,hit; uniform float gone,power,front,foot,dim,holeOn;
    float g(vec2 u,vec2 c,float s){vec2 d=(u-c)*vec2(.8,1.);return exp(-dot(d,d)*s);}
    bool outside(vec2 u){return u.x<0.||u.y<0.||u.x>1.||u.y>1.;}
    float sil(vec2 u){vec2 c=clamp(u,.004,.996);return texture2D(soft,c).r*exp(-length((u-c)*vec2(.8,1.))*30.);}
    float wide(vec2 u){vec2 c=clamp(u,.004,.996),d=(u-c)*vec2(.8,1.);return texture2D(soft,c).r*exp(-abs(d.x)*11.-max(-d.y,0.)*6.-max(d.y,0.)*26.);}
    float sn(vec2 p){ vec2 i=floor(p)+.5,f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tn(i),tn(i+vec2(1.,0.)),f.x),mix(tn(i+vec2(0.,1.)),tn(i+1.),f.x),f.y); }
    void main(){
      vec2 p=vec2(v.x,1.-v.y)*res; vec3 sh=shard(p,res.y); vec2 u=(p-fr.xy)/fr.zw, u0=u; if(u.x<-.6||u.x>1.6||u.y<-.3||u.y>1.3){gl_FragColor=vec4(0.);return;}
      u+=vec2(sin(t*.8)*.004,sin(t*1.3)*.007); vec2 S=vec2(.6,.74),GA=vec2(.16,.22),GB=vec2(.88,.48); float gs=g(u,S,9.),ga=g(u,GA,16.),gb=g(u,GB,18.);
      u-=mouse*(.2+1.3*gs+.9*ga+.7*gb)*.022; u-=(u-S)*sin(t*1.3+.6)*.02*gs; u+=vec2(-.045,.06)*kick.x*ga+vec2(-.05,-.05)*kick.y*gb;
      float hair=g(u,vec2(.48,.1),26.)*smoothstep(.235,.09,u.y); u.x+=(sin(u.y*38.+t*5.)*.008+sin(t*3.6+u.x*22.)*.005)*hair*(1.+power); u.y+=sin(t*4.4+u.x*30.)*.005*hair;
      float sm=g(u,vec2(.29,.05),70.)+g(u,vec2(.74,.17),70.)+g(u,vec2(.37,.3),110.)+g(u,vec2(.94,.31),80.); u.x+=sin(u.y*46.-t*3.6)*.012*min(sm,1.);
      float n=fbm(p*.03+t*.4)*.75+tn(p*.16)*.25; float hr=length((p-hit.xy)/res.y), hole=smoothstep(.34*hit.w,0.,hr)*smoothstep(1.,.1,hit.z)*1.1, D=gone*1.15-.08+hole; float on=smoothstep(D,D+.05,n), burn=smoothstep(D+.13,D+.04,n)*on*step(.001,D);
      vec4 o=vec4(0.); vec4 s=outside(u)?vec4(0.):texture2D(fighter,u); float al=smoothstep(.35,.65,s.a);
      if(al>0.){
        float L=dot(s.rgb,vec3(.3,.59,.11)); vec2 e=vec2(.032,.026); vec2 N=vec2(sil(u-vec2(e.x,0.))-sil(u+vec2(e.x,0.)),sil(u-vec2(0.,e.y))-sil(u+vec2(0.,e.y))); float rim=pow(clamp(length(N)*1.1,0.,1.),1.7); vec2 dir=N/(length(N)+1e-3);
        float la=max(0.,dot(dir,vec2(-.8,-.6))), lb=max(0.,dot(dir,normalize(vec2(.7-mouse.x*.4,-.3-mouse.y*.5)))); vec3 c=s.rgb*mix(1.,.93-.3*smoothstep(.55,1.,u.y),front); float ln=.22+L*1.1; c+=(CYAN*la*1.3+PINK*lb*.9+PURPLE*.25)*rim*ln*mix(.35,1.25,front);
        for(int i=0;i<2;i++){ vec2 E=i==0?vec2(.466,.278):vec2(.569,.268); vec2 d=(u-E)*vec2(.8,1.); c+=mix(CYAN,vec3(1.),.45)*exp(-dot(d,d)*11000.)*(2.2+power*5.+sin(t*3.)*.3)*front; }
        o=vec4(c,1.)*al; }
      if(front>.5){ // his aura: his outline pulled upwards by rising noise, in blue and cyan. It flares when he shoots
        float push=.3+.7*pow(.5+.5*sin(t*1.05+1.),5.)+(kick.x+kick.y)*.9+power*1.5; vec2 q=u0*vec2(.8,1.); float n2=sn(q*vec2(6.,4.)+vec2(9.-t*.5,t*2.)), n1=sn(q*vec2(13.,6.)+vec2(n2*2.,t*4.6))*.62+sn(q*vec2(27.,13.)+vec2(n2*3.,t*8.5))*.38;
        float S1=wide(u0+vec2((n2-.5)*.12,(n1-.12)*.25*(.5+push*.45))), aura=smoothstep(.17,.27,S1), lick=smoothstep(.1,.18,S1)*smoothstep(.36,.2,S1); vec3 hue=mix(BLUE,CYAN,smoothstep(.36,.66,n2));
        float dark=max(aura*.5,smoothstep(.02,.55,sil(u))*.82); vec3 fire=BLUE*.06*n1*aura+hue*lick*(1.1+push*1.6);
        float k2=floor(t*9.), web=sn(q*15.+k2*vec2(5.3,2.7)), arc=smoothstep(.035,0.,abs(web-.5))*smoothstep(.56,.7,sn(q*5.+k2*vec2(3.1,8.7))+push*.05)*smoothstep(.08,.3,S1); fire+=mix(hue,vec3(1.),.55)*arc*1.6;
        o=vec4(o.rgb+fire*(1.-al),max(o.a,dark)); }
      if(front>.5){
        for(int i=0;i<2;i++){ vec2 E=i==0?vec2(.466,.278):vec2(.569,.268); vec2 d=(u-E)*vec2(.8,1.); float x=d.x*(i==0?-1.:1.); if(x<0.||x>.44)continue; float y=d.y+x*.4+sin(x*24.-t*5.)*.02*smoothstep(0.,.3,x), f=1.-x/.44; o.rgb+=mix(CYAN,vec3(1.),.35)*(smoothstep(.0045*f,0.,abs(y))*1.5+exp(-abs(y)*190.)*.35)*f*f*(1.+power*2.); }
        vec4 b=texture2D(back,v)*holeOn; float w=b.a*al*smoothstep(.34,.6,u.y); o.rgb=o.rgb*(1.-w*.55)+min(b.rgb,vec3(1.6))*w*.5; } // the near side of the disk sweeps across his legs
      o*=on; o.rgb+=mix(PURPLE,CYAN,n)*burn*o.a*4.5; o.rgb+=mix(CYAN,vec3(1.),.35)*sh.y*al*2.2; o*=sh.z; o.rgb*=dim; gl_FragColor=o*smoothstep(foot+.06,foot-.12,(p.y-fr.y)/fr.w);
    }`;
    /* the second drawing. art = him, fx = lightning (r), its bright edge (g), his blurred outline (b) */
    const GOKU = 1322 / 1946, GOKU_FS = F + SHARDS + `uniform sampler2D art,fx; uniform vec2 res,mouse; uniform vec4 fr,hit; uniform float gone,power,surge,foot,dim;
    const float RT=${GOKU.toFixed(5)};
    float g(vec2 u,vec2 c,float s){vec2 d=(u-c)*vec2(RT,1.);return exp(-dot(d,d)*s);}
    float sil(vec2 u){vec2 c=clamp(u,.004,.996),d=(u-c)*vec2(RT,1.);return texture2D(fx,c).b*exp(-abs(d.x)*11.-max(-d.y,0.)*6.-max(d.y,0.)*26.);}
    float sn(vec2 p){ vec2 i=floor(p)+.5,f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tn(i),tn(i+vec2(1.,0.)),f.x),mix(tn(i+vec2(0.,1.)),tn(i+1.),f.x),f.y); }
    float within(vec2 u){vec2 s=smoothstep(vec2(0.),vec2(.05,.03),u)*smoothstep(vec2(1.),vec2(.95,.97),u);return s.x*s.y;}
    void main(){
      vec2 p=vec2(v.x,1.-v.y)*res; vec3 sh=shard(p,res.y); vec2 u0=(p-fr.xy)/fr.zw; if(u0.x<-.5||u0.x>1.5||u0.y<-.35||u0.y>1.2){gl_FragColor=vec4(0.);return;}
      float push=.3+.7*pow(.5+.5*sin(t*1.15),5.)+surge*1.4+power*1.5; vec2 u=u0+vec2(sin(t*.7)*.005,sin(t*1.2)*.011); // he hovers, and his power comes in waves
      float fl=g(u,vec2(.06,.81),16.), fr2=g(u,vec2(.88,.9),12.), chest=g(u,vec2(.5,.62),7.), hair=smoothstep(.43,.04,u.y);
      u-=mouse*(.15+1.1*fr2+.9*fl+.55*chest-.3*hair)*.02; u-=(u-vec2(.5,.62))*sin(t*1.2+.5)*.014*chest; u+=vec2(sin(t*31.),cos(t*27.))*.0011*(fl+fr2)*push; // near parts follow the pointer more; he breathes and clenches his fists
      u+=vec2(sin(u.y*30.+t*6.5)*.0058+sin(t*4.3+u.x*17.)*.004,sin(u.x*26.+t*7.5)*.0052)*hair*(.8+push*.7);
      vec2 q=u0*vec2(RT,1.); float n=fbm(p*.03+vec2(sin(t*.3),t*1.7))*.75+tn(p*.16+vec2(0.,t*5.))*.25;
      float hr=length((p-hit.xy)/res.y), hole=smoothstep(.34*hit.w,0.,hr)*smoothstep(1.,.1,hit.z)*1.1, D0=gone*1.15-.08+hole;
      float cut=max(max(smoothstep(.07,-.01,u.x),smoothstep(.86,1.01,u.x)),smoothstep(.88,1.,u.y)*.95), D=D0+cut*.92; // the sides of the picture never stop burning away
      float on=smoothstep(D,D+.05,n), burn=smoothstep(D+.15,D+.04,n)*on*step(.001,D);
      // the aura: his outline, pulled upwards by noise that rises
      float n2=sn(q*vec2(6.,4.)+vec2(t*.5,t*2.2)), n1=sn(q*vec2(13.,6.)+vec2(n2*2.,t*5.))*.62+sn(q*vec2(27.,13.)+vec2(n2*3.,t*9.))*.38, S=sil(u0+vec2((n2-.5)*.12,(n1-.12)*.26*(.55+push*.45))), gate=smoothstep(D0-.1,D0+.12,n);
      float aura=smoothstep(.17,.27,S)*gate, lick=smoothstep(.1,.18,S)*smoothstep(.36,.2,S)*gate; vec3 hue=mix(PURPLE,PINK,smoothstep(.35,.65,n2)); vec4 o=vec4(PURPLE*.05*n1*aura,aura*.95); vec3 light=hue*lick*(1.2+push*1.7);
      // lightning, redrawn twelve times a second like in a cartoon
      float k=floor(t*12.); vec2 j=(vec2(tn(u*80.+k*17.),tn(u*80.+k*31.+90.))-.5)*.018; vec3 f=texture2D(fx,clamp(u+j,0.,1.)).rgb*within(u+j), f0=texture2D(fx,clamp(u,0.,1.)).rgb; float live=smoothstep(.36,.5,tn(u*5.+vec2(k*7.3,k*3.1))+.2*push-.08)*gate;
      vec4 s=texture2D(art,clamp(u,0.,1.)); float al=smoothstep(.3,.7,s.a)*step(0.,u.x)*step(u.x,1.)*step(0.,u.y)*step(u.y,1.)*on;
      vec2 e=vec2(.03,.022), N=vec2(sil(u-vec2(e.x,0.))-sil(u+vec2(e.x,0.)),sil(u-vec2(0.,e.y))-sil(u+vec2(0.,e.y))); float rim=pow(clamp(length(N)*1.1,0.,1.),1.6); vec2 dir=N/(length(N)+1e-3); float L=dot(s.rgb,vec3(.3,.59,.11));
      vec3 c=s.rgb*(1.-.5*f0.r*(1.-live))+(PINK*max(0.,dot(dir,vec2(-.8,-.6)))*1.2+PURPLE*max(0.,dot(dir,normalize(vec2(.75,-.35)-mouse*.4)))*1.3)*rim*(.2+L)*(.45+push*.55);
      for(int i=0;i<2;i++){ vec2 d=(u-(i==0?vec2(.465,.4625):vec2(.359,.466)))*vec2(RT,1.); c+=mix(PINK,vec3(1.),.35)*(exp(-dot(d,d)*16000.)*(.9+push*1.6)+exp(-abs(d.y)*420.-d.x*d.x*900.)*push*.55); } // his eyes
      { vec2 d=(u-vec2(.5507,.469))*vec2(RT,1.); float tw=pow(max(0.,sin(t*1.7)),18.); c+=mix(CYAN,vec3(1.),.5)*(exp(-dot(d,d)*7000.)*(.35+tw)+exp(-abs(d.x*d.y)*90000.-dot(d,d)*900.)*tw*1.6); } // the earring catches the light
      o=mix(o,vec4(c,1.),al); light+=(hue*f.r*1.05+mix(PINK,vec3(1.),.72)*f.g*2.1)*live*(.7+push*.5);
      float k2=floor(t*9.), web=fbm(q*8.+k2*vec2(5.3,2.7)), arc=smoothstep(.022,0.,abs(web-.5))*smoothstep(.52,.68,tn(q*5.+k2*vec2(3.1,8.7))+push*.06)*smoothstep(.08,.3,S)*(1.-al*.75)*gate; light+=mix(hue,vec3(1.),.55)*arc*2.4;
      light+=mix(PURPLE,PINK,n)*burn*(al+aura*.4)*3.6; o.rgb+=light+mix(PINK,vec3(1.),.35)*sh.y*al*2.2; o*=sh.z; o.rgb*=dim; gl_FragColor=o*smoothstep(foot+.07,foot-.14,u0.y);
    }`;
    const BEAM_FS = F + `uniform vec2 res; uniform vec4 beam; uniform float age;
    void main(){ vec2 p=vec2(v.x,1.-v.y)*res; vec2 ab=beam.zw-beam.xy; float l=length(ab); vec2 d=ab/l,q=p-beam.xy; float x=dot(q,d),y=abs(dot(q,vec2(-d.y,d.x))); float s=clamp(x/l,0.,1.); float head=min(1.,age*5.),tail=age*1.7-.5; float m=smoothstep(tail,tail+.25,s)*step(s,head)*step(0.,x)*step(x,l); float f=1.-age;
      vec3 c=mix(CYAN,vec3(1.),.4)*(exp(-y*.5/f)*2.6+exp(-y*.07)*.3)*m*f; float r=length(q)/res.y; c+=mix(PURPLE,vec3(1.),.5)*(exp(-r*46.)*4.+exp(-r*9.)*.4)*pow(f,5.); float r2=length(p-beam.zw)/res.y; c+=mix(PINK,vec3(1.),.4)*exp(-r2*26.)*3.*pow(f,3.)*step(.18,age); gl_FragColor=vec4(c,0.); }`;
    const FIRST_FS = "precision highp float;varying vec2 v;uniform sampler2D src;uniform vec2 px;" + BEHIND + "void main(){vec4 s=texture2D(src,v)*.4+(texture2D(src,v+px)+texture2D(src,v-px)+texture2D(src,v+vec2(px.x,-px.y))+texture2D(src,v+vec2(-px.x,px.y)))*.15;vec3 c=min(s.rgb+behind(v)*(1.-s.a),vec3(7.));float m=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b));gl_FragColor=vec4(c*max(smoothstep(.45,1.15,m-.45),smoothstep(.12,.7,m-n)),1.);}"; // only what is bright or coloured glows
    const DOWN_FS = "precision highp float;varying vec2 v;uniform sampler2D src;uniform vec2 px;void main(){vec3 c=texture2D(src,v).rgb*.4;c+=(texture2D(src,v+px).rgb+texture2D(src,v-px).rgb+texture2D(src,v+vec2(px.x,-px.y)).rgb+texture2D(src,v+vec2(-px.x,px.y)).rgb)*.15;gl_FragColor=vec4(c,1.);}";
    const UP_FS = "precision highp float;varying vec2 v;uniform sampler2D src;uniform vec2 px;uniform float amt;void main(){vec3 c=texture2D(src,v).rgb*.25;c+=(texture2D(src,v+vec2(px.x,0.)).rgb+texture2D(src,v-vec2(px.x,0.)).rgb+texture2D(src,v+vec2(0.,px.y)).rgb+texture2D(src,v-vec2(0.,px.y)).rgb)*.125;c+=(texture2D(src,v+px).rgb+texture2D(src,v-px).rgb+texture2D(src,v+vec2(px.x,-px.y)).rgb+texture2D(src,v+vec2(-px.x,px.y)).rgb)*.0625;gl_FragColor=vec4(c*amt,1.);}";
    /* The net that hangs between two pages: a real sheet of threads, seen at an angle. It waves, twists and
       turns over by itself, swings when you scroll and gives way to the pointer. The border rides on its middle. */
    const WAVE = "float wave(float x,float s){return s*(.46*sin(x*.0041-t*.8)+.26*sin(x*.0093+t*1.05)+.1*sin(x*.021-t*1.7));}";
    const NET_ROWS = 14, NET_COLS = 88, NET_VS = `precision highp float; attribute vec2 a; attribute vec4 b; varying float side,wide; varying vec3 look; uniform vec2 res,ptr; uniform float t,line,cell,gap,swing;` + WAVE + `
    vec3 at(vec2 g){ // x, y in pixels, z = how near
      float x=g.x*gap, r=g.y, th=.55+.75*sin(x*.0034+t*.42)+.4*sin(x*.0079-t*.66)+swing*.5, c=cos(th), s=sin(th);
      float h=sin(x*.0098+r*2.1-t*1.5)*.5+sin(x*.0171-r*3.2+t*1.1)*.3, R=cell*1.3, y=(r*c-h*s*.34)*R, z=r*s+h*c*.34;
      vec2 q=vec2(res.x*.5+x*(1.+z*.1)+z*cell*.35,line+wave(x+res.x*.5,cell)+y*(1.+z*.2)); vec2 d=q-ptr; float l=length(d); q+=d/(l+cell*.8)*exp(-l*l/(cell*cell*4.5))*cell*.55; return vec3(q,z); }
    void main(){ vec3 p0=at(b.xy),p1=at(b.zw), p=a.x<0.?p0:p1; vec2 g=a.x<0.?b.xy:b.zw, d=normalize(p1.xy-p0.xy+1e-4); wide=.75+.35*p.z; side=a.y*(wide+1.2); vec2 P=p.xy+vec2(-d.y,d.x)*side; float x=g.x*gap;
      float edge=1.-pow(abs(g.y),3.), run=pow(.5+.5*sin(x*.0052-t*1.9+g.y*1.4),10.), run2=pow(.5+.5*sin(x*.0037+t*1.3-g.y*2.2+2.),16.); look=vec3((.2+.3*smoothstep(-1.,1.,p.z))*edge*(.55+.45*sin(x*.0061-t*.5+g.y))+(run+run2)*edge*1.5,.5+.5*sin(x*.0029+g.y*.9-t*.35),p.z);
      gl_Position=vec4(P.x/res.x*2.-1.,1.-P.y/res.y*2.,0.,1.); }`;
    const NET_FS = `precision highp float; varying float side,wide; varying vec3 look; uniform vec3 A,B; void main(){ float k=1.-smoothstep(wide-.6,wide+.6,abs(side)); vec3 c=mix(mix(A,B,smoothstep(.0,.6,look.y)),vec3(1.,.16,.62),smoothstep(.62,1.,look.y)); gl_FragColor=vec4(c*k*look.x*1.7,0.); }`;
    /* Where two pages meet, the upper one burns away into the lower. x = how much of the lower page shows here,
       y = neon, z = a number that picks its colour. The edge is noise that keeps flowing, and dust rises from it. */
    const REACH = 360, SEAM = WAVE + `uniform float cell;
    float sn(vec2 p){ vec2 i=floor(p)+.5,f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tn(i),tn(i+vec2(1.,0.)),f.x),mix(tn(i+vec2(0.,1.)),tn(i+1.),f.x),f.y); }
    vec3 seam(vec2 P,float edge,float quiet){
      float d=P.y-edge, far=d-wave(P.x,cell); if(abs(d)>${REACH}.||far>cell*2.||far<-cell*2.3)return vec3(step(0.,d),0.,0.);
      vec2 q=P/cell; vec2 w=vec2(sn(q*.55+vec2(t*.13,t*.21)),sn(q*.55+vec2(40.-t*.11,t*.17)))-.5;
      float n=sn(q*vec2(.62,.8)+w*2.6+vec2(0.,t*.34))*.6+sn(q*1.9+w*3.2+vec2(7.,t*.75))*.27+sn(q*5.2+w*4.+vec2(t*.3,t*1.5))*.13;
      float f=d-wave(P.x,cell)+(n-.5)*cell*.95, hot=exp(-abs(f)*.13), fill=smoothstep(-1.1,1.1,f), tint=sn(q*.4+vec2(t*.25,9.));
      float neon=hot*.8+exp(-abs(f)*.03)*.14; // the glowing edge
      for(int i=0;i<2;i++){ // dust
        float z=i==0?13.:23.; vec2 p=P+vec2(sin(P.y*.018+t*.8+float(i)*2.)*9.,t*(i==0?46.:27.)), c=floor(p/z), h=vec2(tn(c*1.7+3.5),tn(c*2.3+81.5)), g=(fract(p/z)-.5-(h-.5)*.5)*z;
        float k=clamp((.36*exp(-abs(f+18.)/(cell*.62))-abs(h.x*2.-1.))*4.,0.,1.), e=length(g)-z*.2*k*(.5+h.y*.6); if(k<=0.)continue;
        fill=mix(fill,1.-fill,smoothstep(.7,-.7,e)*(1.-quiet)); float l=exp(-abs(e)*.8)*k*.9; if(l>neon){neon=l;tint=h.y;} }
      return vec3(fill,neon,tint);
    }`;
    const SEAM_FS = F + SEAM + `uniform vec2 res; uniform float line;
    void main(){ vec2 P=vec2(v.x,1.-v.y)*res; vec3 s=seam(P,line,0.); float run=.5+.5*sin(P.x*.0062-t*2.1+s.z*5.), far=smoothstep(${REACH}.,${REACH - 110}.,abs(P.y-line)); vec3 c=mix(mix(A,PURPLE,smoothstep(.3,.5,s.z)),mix(PINK,B,smoothstep(.62,.78,s.z)),smoothstep(.42,.6,s.z)); gl_FragColor=vec4(c*s.y*far*(1.05+2.6*run*run*run),0.); }`;
    const OUT_FS = F + BEHIND + `uniform sampler2D src,glow; uniform float rush; uniform vec4 hit;
    vec3 knee(vec3 c){ vec3 h=max(c-.8,0.); return min(c,.8)+.2*(1.-exp(-h/.2)); }
    void main(){
      vec2 c=v-.5, w=vec2(0.); if(hit.z<1.){ vec2 d=(v-hit.xy)*vec2(asp,1.); float r=length(d)+1e-4; w=d/r*exp(-pow((r-hit.z*1.7)*9.,2.))*.02*hit.w*(1.-hit.z)/vec2(asp,1.); }
      float ab=(.0008+rush*.01)*dot(c,c)*4.; vec2 u=v-w; vec4 m=texture2D(src,u); vec3 o=vec3(texture2D(src,u+c*ab).r,m.g,texture2D(src,u-c*ab).b)+behind(u)*(1.-m.a);
      if(rush>.02)for(int i=1;i<5;i++){ vec2 k=u-c*float(i)*rush*.03; o+=(texture2D(src,k).rgb+behind(k))*.2*rush; }
      vec3 gw=texture2D(glow,u).rgb;
      // keep the light off the words
      float q=texture2D(mist,v).a*(1.-m.a); o*=1.-q; gw*=1.-q*.97; vec3 r=knee(o+gw*.9);
      r+=(tn(gl_FragCoord.xy+floor(t*20.)*vec2(37.,17.))-.5)*.016; gl_FragColor=vec4(r,1.);
    }`;

    const draw = G.quad(gl), sim = G.program(gl, SIM_VS, "#version 300 es\nprecision mediump float;out vec4 o;void main(){o=vec4(0.);}", ["oPos", "oVel"]);
    const P = Object.fromEntries(Object.entries({ hole: HOLE_FS, mist: MIST_FS, art: ART_FS, beam: BEAM_FS, seam: SEAM_FS, first: FIRST_FS, down: DOWN_FS, up: UP_FS, out: OUT_FS, ...($('[data-shape="goku"]') && { goku: GOKU_FS }) }).map(([k, fs]) => [k, G.program(gl, G.QUAD, fs)])); P.dot = G.program(gl, DOT_VS, DOT_FS); P.net = G.program(gl, NET_VS, NET_FS);
    const fluid = new G.Fluid(gl, draw, small ? 160 : 256, small ? 56 : 88), compiled = G.ready(gl, [sim, ...Object.values(P), ...Object.values(fluid.p)]);

    /* ================================================================= shapes
       Each maker returns [x, y, z, brightness] for one random particle, inside a
       box two units high that is laid over the matching data-shape element. */
    const R = Math.random, TAU = Math.PI * 2, shapes = {};
    const buffer = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; };
    const jobs = [], q16 = (v) => clamp(Math.round(v / RANGE * 32767), -32767, 32767);
    function build(name, make) { const old = jobs.findIndex((j) => j.name === name); if (old >= 0) jobs.splice(old, 1); jobs.push({ name, make, d: new Int16Array(MAX * 4), i: 0 }); }
    function work(ms) { // a few thousand particles at a time, so nothing ever stutters
      const end = performance.now() + ms;
      while (jobs.length && performance.now() < end) {
        const j = jobs[0], d = j.d; j.run ||= j.make();
        for (const stop = Math.min(MAX, j.i + 600); j.i < stop; j.i++) { const p = j.run(j.i), o = j.i * 4; d[o] = q16(p[0]); d[o + 1] = q16(p[1]); d[o + 2] = q16(p[2]); d[o + 3] = clamp(p[3]) * 32767; }
        if (j.i === MAX) { jobs.shift(); if (shapes[j.name]) gl.deleteBuffer(shapes[j.name]); shapes[j.name] = buffer(d); }
      }
    }
    const boxes = (list) => { // [cx, cy, cz, w, h, d, light?] half on the edges, half on the faces
      const area = list.map(([, , , w, h, d]) => w * h + h * d + w * d), sum = area.reduce((a, b) => a + b, 0);
      return () => {
        let r = R() * sum, i = 0; while (i < list.length - 1 && (r -= area[i]) > 0) i++;
        const [x, y, z, w, h, d, l = 1] = list[i], e = R() < .5, c = [R() - .5, R() - .5, R() - .5], s = () => (R() < .5 ? -.5 : .5), k = R() * 3 | 0;
        if (e) { c[(k + 1) % 3] = s(); c[(k + 2) % 3] = s(); } else c[k] = s();
        return [x + c[0] * w, y + c[1] * h, z + c[2] * d, (e ? 1 : .22) * l];
      };
    };
    const wires = (list, floors = .14) => { // buildings: edges, plus a line for every floor
      const len = list.map(([, , , w, h, d]) => (w + h + d) * 4 + Math.floor(h / floors) * (w + d) * 1.2), sum = len.reduce((a, b) => a + b, 0);
      return () => {
        let r = R() * sum, i = 0; while (i < list.length - 1 && (r -= len[i]) > 0) i++; const [x, y, z, w, h, d, l = 1] = list[i], s = () => (R() < .5 ? -.5 : .5), edge = (w + h + d) * 4 / len[i], c = [R() - .5, R() - .5, R() - .5];
        if (R() < edge) { const k = R() * (w + h + d), a = k < w ? 0 : k < w + h ? 1 : 2; c[(a + 1) % 3] = s(); c[(a + 2) % 3] = s(); return [x + c[0] * w, y + c[1] * h, z + c[2] * d, l]; }
        const n = Math.floor(h / floors), side = R() * (w + d) < w; c[1] = Math.floor(R() * n) / n - .5; c[side ? 2 : 0] = s(); return [x + c[0] * w, y + c[1] * h, z + c[2] * d, .4 * l];
      };
    };
    const tris = (list) => { // flat facets with bright edges
      const sub = (a, b) => a.map((v, i) => v - b[i]), area = list.map(([a, b, c]) => { const [x, y, z] = sub(b, a), [i, j, k] = sub(c, a); return Math.hypot(y * k - z * j, z * i - x * k, x * j - y * i); }), sum = area.reduce((a, b) => a + b, 0);
      return () => { let r = R() * sum, i = 0; while (i < list.length - 1 && (r -= area[i]) > 0) i++; const [a, b, c] = list[i]; let u = R(), w = R(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const e = R() < .55; if (e) { const m = R() * 3 | 0; if (m === 0) w = 0; else if (m === 1) u = 0; else w = 1 - u; } return [0, 1, 2].map((n) => a[n] + (b[n] - a[n]) * u + (c[n] - a[n]) * w).concat(e ? 1 : .2); };
    };
    const paper = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };
    function sampler(x, w, h, weight) { // particles spread over the drawn parts of a picture; a lookup table makes each one cheap
      const d = x.getImageData(0, 0, w, h).data, acc = new Float64Array(w * h), N = 1 << 16, table = new Uint32Array(N), light = (i) => (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255; let s = 0;
      for (let i = 0; i < w * h; i++) { if (d[i * 4 + 3] > 127) s += weight(light(i)); acc[i] = s; }
      for (let k = 0, i = 0; k < N; k++) { const at = (k + .5) / N * s; while (i < w * h - 1 && acc[i] < at) i++; table[k] = i; }
      return () => { const i = table[R() * N | 0]; return [((i % w) + R()) / w, ((i / w | 0) + R()) / h, light(i)]; };
    }
    /* the exact letters of an element on the page, as points in px from its top left */
    const pen = paper(2, 2);
    function letters(el) {
      const r = el.getBoundingClientRect(), s = Math.min(1, 640 / Math.max(1, r.width)), x = pen, w = x.canvas.width = Math.max(2, Math.ceil(r.width * s)), h = x.canvas.height = Math.max(2, Math.ceil(r.height * s)); x.fillStyle = "#fff"; x.textBaseline = "alphabetic";
      const lines = el.querySelectorAll(".line"); for (const n of lines.length ? lines : [el]) {
        const q = n.getBoundingClientRect(), cs = getComputedStyle(n), text = n.textContent.trim(); x.setTransform(1, 0, 0, 1, 0, 0); x.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; if ("fontStretch" in x) x.fontStretch = "expanded"; if ("letterSpacing" in x) x.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
        const m = x.measureText(text), fit = q.width / m.width; x.setTransform(s * fit, 0, 0, s, (q.left - r.left) * s, 0); x.fillText(text, 0, q.top - r.top + (q.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent);
      }
      const pick = sampler(x, w, h, () => 1); return () => { const [a, b] = pick(); return [a * r.width, b * r.height]; };
    }
    const deep = (u, w) => { const g = (x, y, s) => Math.exp(-(((u - x) * GOKU) ** 2 + (w - y) ** 2) * s); return g(.88, .9, 12) * .55 + g(.06, .81, 16) * .45 + g(.5, .62, 7) * .3 + g(.45, .45, 20) * .2 - .15; };
    const relief = (u, w) => { const g = (x, y, s) => Math.exp(-(((u - x) * .8) ** 2 + (w - y) ** 2) * s); return g(.6, .74, 9) * .6 + g(.16, .22, 16) * .42 + g(.88, .48, 18) * .34 + g(.5, .35, 8) * .16 - .15; };
    const MAKE = {
      ball: () => { // football: 12 pentagons, 20 hexagons
        const f = (1 + Math.sqrt(5)) / 2, n = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); }, pent = [], hexa = [];
        for (const s of [-1, 1]) for (const q of [-f, f]) pent.push(n([0, s, q]), n([s, q, 0]), n([q, 0, s])); for (const s of [-1, 1]) for (const q of [-1, 1]) { for (const w of [-1, 1]) hexa.push(n([s, q, w])); hexa.push(n([0, s / f, q * f]), n([s / f, q * f, 0]), n([q * f, 0, s / f])); }
        return () => { for (;;) { const z = R() * 2 - 1, a = R() * TAU, r = Math.sqrt(1 - z * z), p = [Math.cos(a) * r, Math.sin(a) * r, z]; let b1 = -9, b2 = -9, five = false; for (const [set, w, isP] of [[pent, 0, true], [hexa, .021, false]]) for (const c of set) { const d = p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + w; if (d > b1) { b2 = b1; b1 = d; five = isP; } else if (d > b2) b2 = d; } const seam = b1 - b2 < .018; if (seam || R() < (five ? .55 : .05)) return [p[0] * .94, p[1] * .94, p[2] * .94, seam ? 1 : five ? .55 : .3]; } };
      },
      avatar: () => { // blocky runner
        const part = (cx, cy, w, h, d, ax, py) => { const f = boxes([[0, 0, 0, w, h, d]]), c = Math.cos(ax), s = Math.sin(ax); return () => { const [x, y, z, l] = f(), yy = y + cy - py; return [x + cx, py + yy * c - z * s, yy * s + z * c, l]; }; };
        const parts = [[part(0, .74, .42, .42, .42, 0, 0), .16], [part(0, .18, .7, .68, .34, 0, 0), .3], [part(-.53, .18, .32, .68, .32, .95, .46), .14], [part(.53, .18, .32, .68, .32, -.95, .46), .14], [part(-.18, -.52, .32, .7, .32, -.75, -.17), .13], [part(.18, -.52, .32, .7, .32, .75, -.17), .13]];
        return () => { let r = R(); for (const [f, w] of parts) if ((r -= w) <= 0) return f(); return parts[1][0](); };
      },
      knot: () => { // a knot of tube, drawn as a mesh: long lines along it, rings around it
        const at = (a) => { const r = .62 + .26 * Math.cos(1.5 * a); return [Math.cos(a) * r, Math.sin(a) * r, .34 * Math.sin(1.5 * a)]; }, unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        return () => { const ring = R() < .5, a = (ring ? Math.floor(R() * 96) / 96 : R()) * TAU * 2, b = (ring ? R() : Math.floor(R() * 9) / 9) * TAU + a * .5, c = at(a), d = at(a + .01), t = unit(d.map((v, i) => v - c[i])), n = unit(cross(t, [0, 0, 1])), m = cross(t, n), w = .125; return [0, 1, 2].map((i) => c[i] + (n[i] * Math.cos(b) + m[i] * Math.sin(b)) * w).concat(ring ? .6 : .85); };
      },
      panels: () => boxes([[0, 0, -.45, 1.75, 1.1, .012, .6], [-.26, .06, 0, 1.08, .8, .012], [.58, -.15, .32, .58, .9, .012], [-.26, .38, .02, 1.03, .1, .012, 1.2], ...[0, 1, 2].map((i) => [-.6 + i * .34, .02, .06, .28, .44, .012, .9]), ...[0, 1, 2, 3].map((i) => [.58, .15 - i * .18, .38, .47, .1, .012, .9]), [-.42, -.41, .46, .52, .16, .012, 1.3]]),
      city: () => { const l = [], H = [[.5, .9, .35, .7], [1.25, .45, 1.6, .55], [.4, 1.35, .8, 1.05], [.75, .3, 1.1, .45]]; H.forEach((row, i) => row.forEach((h, j) => { const x = (i - 1.5) * .42, z = (j - 1.5) * .42; l.push([x, h / 2 - .78, z, .27, h, .27]); if (h > 1) l.push([x, h - .78 + .09, z, .13, .18, .13]); })); l.push([0, -.79, 0, 1.75, .015, 1.75, .7]); return wires(l); },
      saturn: () => { // the planet of skyvaint utility: a wire globe, a ring of grains with gaps in it, and moons on their own orbits
        const orbits = [[1.98, .52, .05], [1.98, 1.57, .034], [1.98, 3.67, .044], [1.98, 5.76, .03]];
        return () => {
          const k = R(); if (k < .36) { const lat = R() < .5, a = lat ? R() * TAU : Math.floor(R() * 24) / 24 * TAU, y = lat ? Math.sin((Math.floor(R() * 13) - 6) / 13 * Math.PI) : R() * 2 - 1, q = Math.sqrt(1 - y * y), city = R() < .3; return [Math.cos(a) * q * .66, y * .66, Math.sin(a) * q * .66, city ? 1 : .34]; }
          if (k < .93) { let d; do d = Math.sqrt(.92 ** 2 + R() * (1.68 ** 2 - .92 ** 2)); while ((d > 1.27 && d < 1.34) || (d > 1.52 && d < 1.545) || R() < .35 + .35 * Math.sin(d * 46)); const a = R() * TAU; return [Math.cos(a) * d, (R() - .5) * .012, Math.sin(a) * d, .3 + .55 * R() * (1.9 - d)]; }
          const [d, a0, size] = orbits[R() * 4 | 0]; if (R() < .4) { const a = a0 - R() * .4; return [Math.cos(a) * d, 0, Math.sin(a) * d, .5 * (1 - (a0 - a) / .4)]; } const u = R() * 2 - 1, b = R() * TAU, q = Math.sqrt(1 - u * u) * size; return [Math.cos(a0) * d + Math.cos(b) * q, u * size, Math.sin(a0) * d + Math.sin(b) * q, 1];
        };
      },
      helix: () => () => { // two strands with rungs: one thing growing out of the last
        const h = R() * 2 - 1, k = R(), a = h * 5.2; if (k < .3) { const y = Math.round(h * 11) / 11, b = y * 5.2, t = R() * 2 - 1; return [Math.cos(b) * .42 * t, y * .96, Math.sin(b) * .42 * t, .4]; }
        const side = k < .65 ? 0 : Math.PI, b = R() * TAU, w = .045; return [Math.cos(a + side) * (.42 + Math.cos(b) * w), h * .96 + Math.sin(b) * w, Math.sin(a + side) * (.42 + Math.cos(b) * w), .9];
      },
      chain: () => () => { // three links, each a quarter turn from the last
        const n = R() * 3 | 0, L = .3, w = .2, u = R() * (4 * L + TAU * w), b = R() * TAU, tube = .062; let x, y, nx, ny;
        if (u < 4 * L) { const s = u < 2 * L ? 1 : -1; x = s * w; y = (u % (2 * L)) - L; nx = s; ny = 0; } else { const a = (u - 4 * L) / w, up = a < Math.PI ? 1 : -1; nx = Math.cos(a); ny = Math.sin(a); x = nx * w; y = ny * w + up * L; }
        const px = x + nx * Math.cos(b) * tube, py = y + ny * Math.cos(b) * tube, pz = Math.sin(b) * tube, m = Math.floor(R() * 7); const l = m < 5 ? .85 : .4, q = (n - 1) * .72; return n === 1 ? [pz, py * .9 + q, px, l] : [px, py * .9 + q, pz, l];
      },
      ask: () => { // a solid question mark
        const x = paper(300, 400); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = '900 420px Archivo, Arial, sans-serif'; x.fillText("?", 150, 345); const d = x.getImageData(0, 0, 300, 400).data, on = (a, b) => a >= 0 && b >= 0 && a < 300 && b < 400 && d[((b | 0) * 300 + (a | 0)) * 4 + 3] > 127, pick = sampler(x, 300, 400, () => 1);
        return () => { for (let k = 0; ; k++) { const [u, w] = pick(), a = u * 300, b = w * 400, rim = !on(a - 5, b) || !on(a + 5, b) || !on(a, b - 5) || !on(a, b + 5); if (!rim && R() < .72 && k < 40) continue; const z = rim ? (R() - .5) * .34 : (R() < .5 ? -.17 : .17); return [(u - .5) * 1.5, (.5 - w) * 2, z, rim ? .85 : .3]; } };
      },
      gem: () => { const n = 8, t = [], ring = (r, y, o = 0) => Array.from({ length: n }, (_, i) => [Math.cos((i + o) / n * TAU) * r, y, Math.sin((i + o) / n * TAU) * r]), a = ring(.52, .55), b = ring(.95, .2, .5), low = [0, -.9, 0], top = [0, .55, 0]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push([top, a[i], a[j]], [a[i], a[j], b[i]], [a[j], b[i], b[j]], [b[i], b[j], low]); } return tris(t); },
      plane: () => { const nose = [.86, 0, 0], keel = [-.53, -.36, 0], tail = [-.62, .05, 0]; return tris([1, -1].flatMap((s) => [[nose, [-.74, .14, .8 * s], [-.62, .05, .14 * s]], [nose, [-.62, .05, .14 * s], keel], [nose, tail, keel]])); },
    };

    /* ================================================================= layout
       Where everything is on the page, measured once and again on resize. */
    const tex = { noise: G.noiseTexture(gl), fighter: G.texture(gl), soft: G.texture(gl) };
    let W = 1, H = 1, asp = 1, stops = [], regions = [], quiets = [], hub = null, quality = 1, count = MAX, targets = null, bw = 1, bh = 1, pickArt = null, loaded = false, lettersIn = false, built = {}, foot = 9, dirty = false;
    const target = (w, h) => fluid.target(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))), drop = (t) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };
    function sizeTargets() {
      const d = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.35, Math.sqrt(37e5 / (W * H))) * Math.max(.7, quality); bw = Math.round(W * d); bh = Math.round(H * d); canvas.width = bw; canvas.height = bh; count = Math.round(MAX * Math.min(1, quality * quality * 1.05));
      if (targets) [targets.hdr, targets.back, targets.mist, ...targets.mips].forEach(drop); const half = quality > .7 ? 2 : 2.6;
      targets = { hdr: target(bw, bh), back: target(bw / half, bh / half), mist: target(W / 4, H / 4), mips: Array.from({ length: small ? 4 : 5 }, (_, i) => target(bw / 2 ** (i + 1), bh / 2 ** (i + 1))) };
    }
    function measure() {
      const sy = scrollY, vis = (el) => el.offsetWidth > 0, spot = (el) => { const r = el.getBoundingClientRect(); return { el, x: r.left, y: r.top + sy, w: r.width, h: r.height, home: !!home?.contains(el) }; };
      stops = $$("[data-shape]").filter(vis).map((el) => ({ ...spot(el), shape: el.dataset.shape, front: el.dataset.shape === "hero" || "front" in el.dataset })); const mid = $$("[data-core]").find(vis); hub = mid ? spot(mid) : null; quiets = $$("[data-quiet]").filter(vis).map(spot); regions = $$("[data-tone]").filter(vis).map((el) => { const s = spot(el); return { top: s.y, bottom: s.y + s.h, tone: "band" in el.dataset ? 1 : 0 }; });
      const art = stops.find((s) => s.shape === "hero"), name = art && $(".hero-name").getBoundingClientRect(); foot = art && name.right > art.x + art.w * .5 ? (name.top + sy - art.y) / art.h : 9;
      // an object is whole while its middle is between 70 % and 24 % of the window; in between, the light travels
      stops.forEach((s, i) => {
        const c = s.y + s.h / 2; s.in = i ? c - H * .7 : -1e9; s.hole = !i && (s.shape === "hero" || "hole" in s.el.dataset); s.out = s.hole ? Math.max(H * .16, c - H * .3) : c - H * .24;
        if (i) { s.from = Math.max(stops[i - 1].out, s.in - H * .85); if (s.in - s.from < H * .3) { const m = (s.in + s.from) / 2; s.from = m - H * .15; s.in = m + H * .15; } }
      });
      want();
    }
    const journey = (y, wide = 0) => stops.reduce((n, s, i) => (i ? n + smooth(s.from - wide, s.in + wide, y) : 0), 0);
    function words() { // shapes that copy text already on the page
      for (const s of stops) {
        if (!/^(hero|n\d|name)$/.test(s.shape)) continue; const key = s.el.textContent + "/" + Math.round(s.w) + "/" + Math.round(s.h), h = s.h / 2; if (built[s.shape] === key) continue; built[s.shape] = key;
        if (s.shape !== "hero") { build(s.shape, () => { const n = letters(s.el); return () => { const [x, y] = n(); return [(x - s.w / 2) / h, (h - y) / h, (R() - .5) * .16, .55 + R() * .45]; }; }); continue; }
        build("hero", () => { const name = $(".hero-name"), n = letters(name), r = name.getBoundingClientRect(), b = s.el.getBoundingClientRect(), dx = r.left - b.left - b.width / 2, dy = r.top - b.top - h; return (i) => { if (i % 10 < 7) { const [u, w, l] = pickArt(); return [(u - .5) * b.width / h, (.5 - w) * 2, relief(u, w), .1 + l * .65]; } const [x, y] = n(); return [(x + dx) / h, -(y + dy) / h, (R() - .5) * .1, .75]; }; });
      }
    }
    const asked = new Set(); let fighterReady = false;
    function want() { if (fighterReady) for (const s of stops) if (MAKE[s.shape] && !asked.has(s.shape)) { asked.add(s.shape); build(s.shape, MAKE[s.shape]); } }
    function layout() { W = innerWidth; H = canvas.clientHeight || innerHeight; asp = W / H; sizeTargets(); fluid.resize(W, H); measure(); if (lettersIn) words(); }

    const upload = (t, src) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }, img = new Image(); img.src = new URL("brand/fighter-cut.webp", here);
    const fonts = Promise.race([Promise.all(['400 100px "Protest Revolution"', "900 100px Archivo"].map((f) => document.fonts?.load(f, "SKYVAINT 0123456789"))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    Promise.all([img.decode(), compiled]).then(() => { if (!alive) return; // the hole and the fighter show at once; particles join as soon as their shapes are worked out
      upload(tex.fighter, img); const s = paper(256, 320), x = paper(256, 320), a = paper(374, 467); s.drawImage(img, 0, 0, 256, 320); s.globalCompositeOperation = "source-in"; s.fillStyle = "#fff"; s.fillRect(0, 0, 256, 320); x.fillStyle = "#000"; x.fillRect(0, 0, 256, 320); x.filter = "blur(9px)"; x.drawImage(s.canvas, 0, 0); upload(tex.soft, x.canvas);
      a.drawImage(img, 0, 0, 374, 467); pickArt = sampler(a, 374, 467, (l) => .22 + l); loaded = true; layout();
      second(); fonts.then(() => { if (!alive) return; lettersIn = true; measure(); words(); fighterReady = true; build("fighter", () => () => { const [u, w, l] = pickArt(); return [(u - .5) * 1.6, (.5 - w) * 2, relief(u, w), .1 + l * .65]; }); want(); });
    }).catch((err) => { if (alive) giveUp(err.message); });
    let gokuIn = false; // only the page that shows him loads him
    async function second() {
      if (!P.goku) return; const [art, fx] = ["goku-black", "goku-black-fx"].map((n) => { const i = new Image(); i.src = new URL(`brand/${n}.webp`, here); return i; });
      try { await Promise.all([art.decode(), fx.decode()]); } catch { return; } if (!alive) return;
      for (const [name, src] of [["goku", art], ["bolts", fx]]) { tex[name] = G.texture(gl); upload(tex[name], src); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      const x = paper(374, 550); x.drawImage(art, 0, 0, 374, 550); const pick = sampler(x, 374, 550, (l) => .22 + l); gokuIn = true; build("goku", () => () => { const [u, w, l] = pick(); return [(u - .5) * 2 * GOKU, (.5 - w) * 2, deep(u, w), .1 + l * .65]; });
    }

    /* ========================================================== particle data */
    const rnd = new Float32Array(MAX * 4); for (let i = 0; i < rnd.length; i++) rnd[i] = R(); const rndB = buffer(rnd), start = new Float32Array(MAX * 4), push = new Float32Array(MAX * 3); let born = 0, dotsBorn = 0;
    for (let i = 0; i < MAX; i++) { const a = R() * TAU, r = .02 + R() * .1, j = i * 4, q = i * 3; start[j] = .7 + Math.cos(a) * r; start[j + 1] = .1 + Math.sin(a) * r; start[j + 2] = (R() - .5) * .1; push[q] = -Math.sin(a) * 7 + (R() - .5) * 9; push[q + 1] = Math.cos(a) * 3 + (R() - .5) * 9; push[q + 2] = (R() - .5) * 9; }
    const pos = [buffer(start, gl.DYNAMIC_COPY), buffer(start, gl.DYNAMIC_COPY)], vel = [buffer(push, gl.DYNAMIC_COPY), buffer(push, gl.DYNAMIC_COPY)], vao = gl.createVertexArray(), tf = gl.createTransformFeedback(); let cur = 0;
    // the net: one thin strip per piece of thread
    const net = gl.createVertexArray(), pieces = []; { const r = (j) => j / NET_ROWS * 2 - 1, half = NET_COLS / 2; for (let c = -half; c <= half; c++) for (let j = 0; j <= NET_ROWS; j++) { if (c < half) pieces.push(c, r(j), c + 1, r(j)); if (j < NET_ROWS) pieces.push(c, r(j), c, r(j + 1)); } }
    const netData = buffer(new Float32Array(pieces)), corners = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); let netReady = false, swing = 0;
    function drawNet() {
      gl.bindVertexArray(net); if (!netReady) { netReady = true; const b = gl.getAttribLocation(P.net.p, "b"); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, netData); gl.enableVertexAttribArray(b); gl.vertexAttribPointer(b, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(b, 1); }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pieces.length / 4); gl.bindVertexArray(null);
    }
    const attr = (i, b, n, type = gl.FLOAT, norm = false) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 0, 0); };
    /* the same brightness whatever size an object has on this screen; small ones also get finer particles */
    const TINT = { saturn: .62, helix: .5, chain: .5, ask: .5 }, GAIN = { saturn: 3.4, helix: 4, chain: 4, ask: 4, hero: 1.45, fighter: 1.45, goku: 1.6, ball: 3.3, avatar: 4.5, knot: 3.3, panels: 4.5, city: 3.7, gem: 4, plane: 4.4, name: 4.5 };
    const fine = (s) => (FLAT.test(s.shape) ? clamp(s.h / H * 2.4, .55, 1) : clamp(s.h / H / .43, .55, 1)), gain = (s) => clamp((GAIN[s.shape] || 3.2) * s.w * s.h / (H * H), .06, 2.6) / fine(s) ** 2;
    const FLAT = /^(hero|fighter|goku|n\d|name)$/, NUM = /^n\d$/;
    function matrix(s, y) { // lay the object over its element; solid objects also turn
      const S = s.h / H, px = (s.x + s.w / 2 - W / 2) / (H / 2), py = 1 - (s.y - y + s.h / 2) / (H / 2); if (FLAT.test(s.shape)) { const o = NUM.test(s.shape) ? clamp(s.h / H * .16, .012, .046) : 0; return [S, 0, 0, 0, 0, S, 0, 0, 0, 0, S, 0, px + o * (.35 - m.x * 1.1), py - o * (.8 + m.y * .5), 0, 1]; }
      if (s.shape === "saturn") { // tilted, and leaning a little to one side
        const a = api.spin.a, b = .36 + m.y * .08 + api.spin.b, cy = Math.cos(a), sy = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b), c = Math.cos(-.17), n = Math.sin(-.17), M = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
        const o = [0, 3, 6].map((k) => [(M[k] * c - M[k + 1] * n) * S, (M[k] * n + M[k + 1] * c) * S, M[k + 2] * S]); return [...o[0], 0, ...o[1], 0, ...o[2], 0, px, py, 0, 1];
      }
      const a = api.spin.a + (s.shape === "panels" ? .3 + Math.sin(T * .55) * .5 : s.shape === "plane" ? -.55 + Math.sin(T * .5) * .4 : s.shape === "ask" || s.shape === "chain" ? Math.sin(T * .5) * .7 : T * .32) + m.x * .4, b = (s.shape === "plane" ? .5 : .24) + m.y * .22 + api.spin.b, cy = Math.cos(a), sy = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b); return [cy * S, sx * sy * S, -cx * sy * S, 0, 0, cx * S, sx * S, 0, sy * S, -sx * cy * S, cx * cy * S, 0, px, py + Math.sin(T * .6) * .015, 0, 1];
    }

    /* ================================================================= acting */
    const m = { x: 0, y: 0, tx: 0, ty: 0 }; let T = 0, last = 0, awake = 0, stirred = -1e9, holding = null, grip = [0, 0], power = 0, rushV = 0, shown = 0, stillFor = 0, hitAt = [0, 0], hitAge = 9, hitP = 0, beam = [0, 0, 1, 1], beamAge = 1, kick = [0, 0], pt = null, lastY = scrollY, flip = 0, popped = false, fr = [0, 0, 1, 1], ca = api.colours[0], cb = api.colours[1];
    const ink = (n, p) => (n % 2 ? [0, 0, p] : [0, p, 0]), splat = (...a) => { stirred = performance.now(); fluid.splat(...a); };
    api.rush = (v) => { awake = performance.now(); rushV = Math.max(rushV, v); };
    api.hit = (x, y, p = 1) => { awake = stirred = performance.now(); hitAt = [x, y]; hitAge = 0; hitP = p; fluid.burst(x / W, y / H, .5 + p * .4, ink(flip++, .7), small ? 5 : 8); };
    api.kick = () => { kick = [1, 1]; api.hit(fr[0] + fr[2] * .5, fr[1] + fr[3] * .4, .5); };
    api.refresh = () => { dirty = true; };
    /* where a point of an object is on screen right now, and how near (1 = nearest, 0 = furthest away) */
    api.at = (shape, [x, y, z]) => { const s = stops.find((q) => q.shape === shape); if (!s) return null; const M = matrix(s, scrollY), p = [0, 1, 2].map((i) => M[i] * x + M[i + 4] * y + M[i + 8] * z + M[i + 12]), per = 3 / (3 - p[2]), far = Math.hypot(x, y, z) * s.h / H || 1; return { x: (p[0] * per * H + W) / 2, y: (1 - p[1] * per) * H / 2, near: clamp(p[2] / far * .5 + .5) }; };
    function shoot(x, y) {
      if (!artOn || !armed) { api.hit(x, y, 1.1); return; }
      const guns = [[.187, .125], [.89, .425]].map(([u, w]) => [fr[0] + fr[2] * u, fr[1] + fr[3] * w]), i = Math.hypot(x - guns[0][0], y - guns[0][1]) < Math.hypot(x - guns[1][0], y - guns[1][1]) ? 0 : 1;
      beam = [...guns[i], x, y]; beamAge = 0; kick[i] = 1; setTimeout(() => api.hit(x, y, 1), 90);
    }
    let artOn = false, armed = false, drag = null; const spin = api.spin, inArea = (e) => e.target.closest?.(".hero-hit, .for-art, [data-grab]") && !e.target.closest("a, button, input");
    addEventListener("pointerdown", (e) => { awake = performance.now(); if (!inArea(e) || e.button !== 0) return; if (e.target.closest("[data-grab]")) drag = { x: e.clientX, y: e.clientY, moved: false }; if (e.pointerType !== "touch") holding = { x: e.clientX, y: e.clientY, t: awake }; }, on);
    addEventListener("pointerup", (e) => { const turned = drag?.moved; drag = null; root.classList.remove("is-turning"); if (turned) { holding = null; return; } if (!holding) return; const p = power; holding = null; if (p > .3) { api.hit(e.clientX, e.clientY, 1.4 + p * 1.8); rushV = .5 * p; } else shoot(e.clientX, e.clientY); }, on);
    addEventListener("pointercancel", () => { holding = drag = null; root.classList.remove("is-turning"); }, on);
    addEventListener("click", (e) => { if (e.pointerType === "touch" && inArea(e)) shoot(e.clientX, e.clientY); }, on);
    addEventListener("pointermove", (e) => {
      awake = performance.now(); if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (drag.moved || Math.hypot(dx, dy) > 7) { if (!drag.moved) root.classList.add("is-turning"); drag.moved = true; holding = null; spin.to = null; spin.va = dx * .0062 * 60; spin.vb = e.pointerType === "touch" ? 0 : dy * .0036 * 60; spin.a += dx * .0062; spin.b = clamp(spin.b + (e.pointerType === "touch" ? 0 : dy * .0036), -.75, .95); drag.x = e.clientX; drag.y = e.clientY; } }
      if (e.pointerType === "touch") return; m.tx = e.clientX / W * 2 - 1; m.ty = e.clientY / H * 2 - 1; if (holding) { holding.x = e.clientX; holding.y = e.clientY; }
      const n = awake; if (pt && n - pt[2] > 8 && n - pt[2] < 90) { const dt = (n - pt[2]) / 1000, vx = clamp((e.clientX - pt[0]) / W / dt, -3, 3), vy = clamp((e.clientY - pt[1]) / H / dt, -3, 3), s = Math.hypot(vx, vy); if (s > .07) splat(e.clientX / W, e.clientY / H, vx * 1.3, vy * 1.3, ink(Math.floor(n / 900), Math.min(.2, s * .1)), .0006); }
      if (!pt || n - pt[2] > 8) pt = [e.clientX, e.clientY, n];
    }, { passive: true, ...on });

    function mixColours(i) { const n = Math.min(stops.length - 2, i | 0), f = i - n, a = LAB[stops[n].shape], b = LAB[stops[n + 1].shape]; ca = blend(a[0], b[0], f); cb = blend(a[1], b[1], f); api.colours = [ca, cb]; }

    /* ================================================================= thinking
       Where everything is at this moment and how strong. Nothing in here touches the graphics card. */
    const ndc = (x, y) => [(x / W * 2 - 1) * asp, 1 - y / H * 2], isArt = (s) => s.shape === "hero" || s.shape === "fighter" || (s.shape === "goku" && gokuIn);
    function think(now, dt, y, dy) {
      m.x += (m.tx - m.x) * (1 - Math.exp(-dt * 6)); m.y += (m.ty - m.y) * (1 - Math.exp(-dt * 6)); rushV = Math.max(rushV * Math.exp(-dt * 4), Math.min(.35, Math.abs(dy) / H * 1.4)); swing += (clamp(dy / H * 26, -1.6, 1.6) - swing) * (1 - Math.exp(-dt * 3)); hitAge += dt; beamAge = Math.min(1, beamAge + dt * 2.6); kick = kick.map((v) => v * Math.exp(-dt * (armed ? 7 : 2.4))); power += ((holding && now - holding.t > 180 ? 1 : 0) - power) * (holding ? dt * 1.5 : dt * 5); if (holding) { awake = now; grip = [holding.x, holding.y]; }

      if (!drag?.moved) { // it coasts after you let go, or comes round to where a page wants it
        if (spin.to != null) { spin.a += (spin.to - spin.a) * (1 - Math.exp(-dt * 5)); spin.va = 0; } else { spin.a += (spin.va + spin.drift) * dt; spin.va *= Math.exp(-dt * 1.5); }
        spin.b += spin.vb * dt; spin.vb *= Math.exp(-dt * 5); spin.b += -spin.b * (1 - Math.exp(-dt * .9));
      }

      // light travels with the scroll, and settles on the nearest object as soon as the page rests
      stillFor = Math.abs(dy) > .4 ? 0 : stillFor + dt; const held = api.steer, rest = stillFor > .16, goal = held ?? (rest ? Math.round(journey(y)) : journey(y)); if (Math.abs(goal - shown) > 1.4) shown = goal - Math.sign(goal - shown) * .5; shown += held == null ? (goal - shown) * (1 - Math.exp(-dt * (rest ? 5 : 13))) : clamp((goal - shown) * 4.2, -1.15, 1.15) * dt;
      const i = clamp(shown, 0, stops.length - 1), n = Math.min(stops.length - 2, i | 0), k = i - n, S0 = stops[n], S1 = stops[n + 1], next = jobs.findIndex((j) => (j.name === S0.shape || j.name === S1.shape) && !shapes[j.name]); if (next > 0) jobs.unshift(...jobs.splice(next, 1)); work(next < 0 ? 2.5 : 7); mixColours(Math.min(stops.length - 1, held == null ? journey(y, H * .2) : i));
      const life = (now - born) / 1000, form = smooth(.3, 1.4, life), near = isArt(S0) && (k < .5 || !isArt(S1)) ? S0 : S1, away = Math.abs(i - stops.indexOf(near)), duo = !!hub, gone = isArt(near) ? Math.max(smooth(0, .42, away), 1 - form, power * .3) : 1, solid = isArt(near) ? 1 - gone : 0;
      if (isArt(near)) fr = [near.x, near.y - y, near.w, near.h]; artOn = solid > .01 && fr[1] < H * 1.1 && fr[1] + fr[3] > 0; armed = near.shape !== "goku";

      // the hole: grows in, swallows everything, collapses, and the light pours down onto the first number
      const hs = stops[0].hole ? stops[0] : null, drawn = !!hs && isArt(hs), full = 1 - Math.abs(i - .5) * 2, core = hub ? ndc(hub.x + hub.w / 2, hub.y - y + hub.h / 2) : hs ? ndc(hs.x + hs.w * (drawn ? .52 : .5), hs.y - y + hs.h * (drawn ? .37 : .5)) : [0, 0], fall = smooth(0, .56, i), shut = smooth(.6, .74, i), bhPow = hub ? smooth(0, 1.4, life) * (.5 + .5 * full) : hs && i < .8 && y < H * 1.6 ? smooth(0, 1.1, life) * (hs.front ? 1 : smooth(.03, .3, i)) * (1 - shut) : 0, bhSize = hub ? hub.h / H * (.75 + .45 * full) * smooth(0, 1.4, life) : (hs ? hs.h / H : 1) * .165 * (.25 + .75 * smooth(0, 1.2, life)) * (1 + fall * .9) * (1 - shut * .97);
      if (i > .64 && i < 1 && !popped) { popped = true; hitAt = [S1.x + S1.w / 2, S1.y - y + S1.h / 2]; hitAge = 0; hitP = hub ? .55 : .9; } if (i < .4 && popped) { popped = false; if (hub) { hitAt = [S0.x + S0.w / 2, S0.y - y + S0.h / 2]; hitAge = 0; hitP = .55; } }
      if (Math.abs(dy) > 26) splat(R(), dy > 0 ? .98 : .02, 0, -Math.sign(dy) * 1.4, ink(flip++, .12), .002);
      if (holding && power > .1) splat(holding.x / W + Math.cos(T * 9) * .04, holding.y / H + Math.sin(T * 9) * .06, -Math.sin(T * 9) * power, Math.cos(T * 9) * power, ink(1, .12 * power), .0012);

      // which drawings to show. At the entrance both of them, one in the light and one in the dark. Goku any brighter than .72, and the glow washes out his lines
      const arts = duo ? stops.filter(isArt).map((s) => [s, [s.x, s.y - y, s.w, s.h], 1 - form, .2 + .8 * smooth(.95, .35, Math.abs(i - stops.indexOf(s)))]) : artOn ? [[near, fr, gone, armed ? 1 : .72]] : [];
      // where the pages meet that are on screen
      const seams = []; for (let q = 1; q < regions.length; q++) { const at = regions[q].top - y; if (at > -REACH && at < H + REACH && regions[q].tone !== regions[q - 1].tone) seams.push(at); }
      // while a drawing is whole most particles hide behind it, so fewer are drawn
      const b0 = shapes[S0.shape] || shapes[S1.shape], dots = Math.round(count * mix(.5, 1, duo ? full : smooth(0, .16, gone))); if (b0 && !dotsBorn) dotsBorn = now;
      const settled = Math.max(NUM.test(S0.shape) ? 1 - smooth(.06, .4, k) : 0, NUM.test(S1.shape) ? smooth(.6, .94, k) : 0), dens = (1 - (duo ? 1 - full * .5 : solid) * .82) * (1 - settled * .55) * (small ? 1.5 : 1) * .66 * mix(gain(S0), gain(S1), k) * (MAX * 2.8 / Math.max(1, dots)) ** .72 * smooth(0, .3, (now - dotsBorn) / 1000);
      const tint = Math.max(mix(TINT[S0.shape] || 0, TINT[S1.shape] || 0, k), settled, smooth(0, .2, k) * (1 - smooth(.8, 1, k)));
      return { now, dt, y, dy, k, S0, S1, suck: S0 === hs, relief: isArt(S0) ? smooth(0, .4, gone) : 1, core, bhPow, bhSize, edge: .75 * (hs?.front ? smooth(.7, 1.1, i) : 1 - bhPow * .7), life, arts, seams, b0, b1: shapes[S1.shape] || b0, dots, dens, tint, duo, stir: now - stirred < 4000 };
    }

    /* ================================================================== drawing */
    let holeOn = 0; const boxF = new Float32Array(48), calmF = new Float32Array(12);
    const to = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : bw, t ? t.h : bh); };
    const use = (p) => { gl.useProgram(p.p); const u = p.u; if (u.asp) gl.uniform1f(u.asp, asp); if (u.t) gl.uniform1f(u.t, T); if (u.A) gl.uniform3fv(u.A, ca); if (u.B) gl.uniform3fv(u.B, cb); if (u.res) gl.uniform2f(u.res, W, H); if (u.noise) G.bind(gl, 7, tex.noise, u.noise); if (u.back) G.bind(gl, 5, targets.back.tex, u.back); if (u.mist) G.bind(gl, 6, targets.mist.tex, u.mist); if (u.holeOn) gl.uniform1f(u.holeOn, holeOn); return u; };
    function drawArt(s, box, gone, dim, duo) {
      const him = s.shape === "goku", u = use(him ? P.goku : P.art);
      if (him) { G.bind(gl, 0, tex.goku, u.art); G.bind(gl, 1, tex.bolts, u.fx); gl.uniform1f(u.surge, kick[0]); } else { G.bind(gl, 0, tex.fighter, u.fighter); G.bind(gl, 1, tex.soft, u.soft); gl.uniform1f(u.front, s.front ? 1 : 0); gl.uniform2fv(u.kick, kick); }
      gl.uniform2f(u.mouse, m.x, m.y); gl.uniform4fv(u.fr, box); gl.uniform4f(u.hit, ...hitAt, hitAge < 1 && hitP > .6 ? hitAge : 1, Math.min(1.4, hitP)); gl.uniform1f(u.gone, gone); gl.uniform1f(u.power, power); gl.uniform3f(u.grip, grip[0], grip[1], duo ? 0 : power); gl.uniform1f(u.dim, dim); gl.uniform1f(u.foot, s.shape === "hero" ? foot : +s.el.dataset.foot || 9); draw();
    }
    function render(v) {
      const { y, dy, dt, S0, S1, k, dots } = v; let u;
      if (v.stir) fluid.step(dt, { shift: -dy / H * .6, keep: .975, drag: .985, curl: 16 });

      // physics
      if (v.b0) {
        u = sim.u; gl.useProgram(sim.p); gl.bindVertexArray(vao); attr(0, pos[cur], 4); attr(1, vel[cur], 3); attr(2, v.b0, 4, gl.SHORT, true); attr(3, v.b1, 4, gl.SHORT, true); attr(4, rndB, 4);
        gl.uniformMatrix4fv(u.m0, false, matrix(S0, y)); gl.uniformMatrix4fv(u.m1, false, matrix(S1, y)); gl.uniform1f(u.k, k); gl.uniform1f(u.dt, dt); gl.uniform1f(u.t, T); gl.uniform1f(u.asp, asp); gl.uniform1f(u.relief, v.relief); gl.uniform1f(u.swirl, power + rushV * .15); gl.uniform1f(u.suck, v.suck ? 1 : 0); gl.uniform1f(u.ride, clamp(dy / (H / 2), -1.5, 1.5)); gl.uniform3f(u.core, ...v.core, 0);
        const f = fluid.vel.a, calm = v.stir ? 1 : 1e6; G.bind(gl, 0, f.tex, u.flow); gl.uniform2f(u.flowSize, f.w * calm, f.h * calm); gl.uniform4f(u.hit, ...ndc(...hitAt), hitAge, hitP); const hp = holding ? ndc(holding.x, holding.y) : [0, 0]; gl.uniform3f(u.hold, hp[0], hp[1], power);
        gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, pos[1 - cur]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, vel[1 - cur]); gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, count); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); cur = 1 - cur; gl.bindVertexArray(null);
      }

      // what shines behind everything, and which words to keep it away from
      gl.disable(gl.BLEND); holeOn = v.bhPow > .001 ? 1 : 0; if (holeOn) { to(targets.back); u = use(P.hole); gl.uniform4f(u.bh, ...v.core, Math.max(.002, v.bhSize), v.bhPow); gl.uniform1f(u.steps, quality > .7 ? 72 : 46); draw(); }
      let c = 0; const flash = 1 - .92 * Math.max(1 - beamAge, hitP > .6 ? clamp(1 - hitAge / .5) : 0); for (const s of quiets) { if (c > 11) break; const t = s.y - y; if (t > H + 80 || t + s.h < -80) continue; const w = s.home ? smooth(.2, 1, v.life) * flash : 1; if (w < .02) continue; boxF.set([s.x + s.w / 2, t + s.h / 2, s.w / 2 + 6, s.h / 2 + 6], c * 4); calmF[c++] = w; }
      to(targets.mist); u = use(P.mist); G.bind(gl, 0, fluid.dye.a.tex, u.dye); gl.uniform1f(u.stir, v.stir ? 1 : 0); gl.uniform1f(u.edge, v.edge); gl.uniform1i(u.words, c); gl.uniform4fv(u.box, boxF); gl.uniform1fv(u.calm, calmF); draw();

      // particles, drawings, shot
      to(targets.hdr); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      if (v.b0) { u = use(P.dot); gl.bindVertexArray(vao); attr(0, pos[cur], 4); attr(1, vel[cur], 3); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3); attr(4, rndB, 4); gl.uniform1f(u.px, bh / 2); gl.uniform1f(u.size, (small ? 1.68 : 1.12) * mix(fine(S0), fine(S1), k)); gl.uniform1f(u.dens, v.dens); gl.uniform1f(u.tint, v.tint); gl.drawArrays(gl.POINTS, 0, dots); gl.bindVertexArray(null); }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (const a of v.arts) drawArt(...a, v.duo); gl.blendFunc(gl.ONE, gl.ONE);
      if (beamAge < 1) { u = use(P.beam); gl.uniform4fv(u.beam, beam); gl.uniform1f(u.age, beamAge); draw(); }

      // the moving mesh where two pages meet
      if (v.seams.length) {
        const size = small ? 74 : 104, px = bh / H; gl.enable(gl.SCISSOR_TEST);
        for (const line of v.seams) {
          gl.scissor(0, Math.max(0, Math.floor(bh - (line + REACH) * px)), bw, Math.ceil(REACH * 2 * px)); u = use(P.seam); gl.uniform1f(u.cell, size); gl.uniform1f(u.line, line); draw();
          u = use(P.net); gl.uniform1f(u.cell, size); gl.uniform1f(u.line, line); gl.uniform1f(u.gap, Math.max(size * .27, W * 1.16 / NET_COLS)); gl.uniform1f(u.swing, swing); gl.uniform2f(u.ptr, (m.x * .5 + .5) * W, (m.y * .5 + .5) * H); drawNet();
        }
        gl.disable(gl.SCISSOR_TEST);
      }

      // glow
      gl.disable(gl.BLEND); const M = targets.mips; let src = targets.hdr; M.forEach((t, q) => { to(t); u = use(q ? P.down : P.first); G.bind(gl, 0, src.tex, u.src); gl.uniform2f(u.px, 1 / src.w, 1 / src.h); draw(); src = t; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let q = M.length - 1; q > 0; q--) { to(M[q - 1]); u = use(P.up); G.bind(gl, 0, M[q].tex, u.src); gl.uniform2f(u.px, 1 / M[q].w, 1 / M[q].h); gl.uniform1f(u.amt, .8); draw(); }

      // all of it together
      gl.disable(gl.BLEND); to(null); u = use(P.out); G.bind(gl, 0, targets.hdr.tex, u.src); G.bind(gl, 1, M[0].tex, u.glow); gl.uniform1f(u.rush, rushV); gl.uniform4f(u.hit, hitAt[0] / W, 1 - hitAt[1] / H, hitAge, Math.min(2, hitP)); draw();
    }

    /* =================================================================== speed
       Reading a pixel back waits until the card has finished, which shows what a picture really costs. */
    const LEVELS = [1, .8, .66, .5], px = new Uint8Array(4); let level = 0, tested = false, tries = 0, best = 1e9, pace = 16, jitter = 0, busy = 0, checkAt = 0, lowered = -1e9, wait = 20000;
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), setLevel = (n) => { level = clamp(n, 0, LEVELS.length - 1); quality = LEVELS[level]; sizeTargets(); };
    function timed(v) { finish(); const t = performance.now(); render(v); render({ ...v, dt: 0, dy: 0 }); finish(); return (performance.now() - t) / 2; }
    /* Before anything is shown: a picture as heavy as they get. The card may still be waking up or busy with
       the rest of the page, so a slow answer only counts after several tries. */
    function test(now, y) {
      const v = think(now, 0, y, 0), h = Math.min(H, W * 1.2); best = Math.min(best, timed({ ...v, dt: 0, core: [.4, .2], bhPow: 1, bhSize: h / H * .165, arts: [[{ shape: "fighter", front: true, el: canvas }, [W - h * .85, 0, h * .8, h], 0, 1]], seams: [H * .5], b0: v.b0 || rndB, b1: v.b1 || rndB, dots: count })); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (best > 9 && ++tries < (best > 40 ? 4 : 12)) return; if (best > 17 && FX.slow(14)) return;
      if (best > 9) setLevel(best > 17 ? 2 : 1); tested = true; checkAt = now + 1200;
    }
    /* Afterwards: when frames come in slowly, find out whether the scene is to blame. A battery saver holds
       every page at a steady 30; then there is nothing to gain. */
    function judge(v, now) {
      const ms = timed(v), crawl = pace > 38; pace = 16; checkAt = now + 1500; if (ms < 7 && busy < 6 && jitter < 3) { checkAt = now + 20000; return; }
      if (crawl && FX.slow(1)) return; // far too slow, so smaller pictures would not save it
        const again = now - lowered < 20000; lowered = now; wait = Math.min(24e4, wait * 2); if (level < 2) setLevel(level + 1); else if (again && !FX.slow(1)) setLevel(3);
    }
    // smooth again for a while: back to a finer picture if there is room for it
    function raise(v, now) { checkAt = lowered = now; if (timed(v) * (LEVELS[level - 1] / LEVELS[level]) ** 2 < 6) setLevel(level - 1); else wait = 24e4; }

    /* =================================================================== frame */
    function frame(now) {
      if (!alive) return; requestAnimationFrame(frame); if (document.hidden || !loaded) { last = 0; return; }
      if (dirty) { dirty = false; measure(); if (lettersIn) words(); }
      const y = scrollY; if (!tested) { test(now, y); lastY = y; return; } if (!born) born = y > H * .4 ? -1e5 : now;
      // while nobody touches the page 60 frames a second are plenty, and 30 after eight seconds of that or when another window is in use
      if (y !== lastY || drag) awake = now; const gap = last ? now - last : 16, rest = now - awake > 1600 && now - born > 4000, elsewhere = rest && (now - awake > 8000 || !document.hasFocus()); if (rest && last && gap < (elsewhere ? 30 : 10.5)) return;
      const dt = Math.min(.033, gap / 1000), dy = y - lastY, start = performance.now(), calm = !elsewhere && gap < 400 && !window.Mesh?.busy; last = now; lastY = y; T += dt; const v = think(now, dt, y, dy);
      if (calm) { const g = Math.min(gap, 60); jitter += (Math.abs(g - pace) - jitter) * .03; pace += (g - pace) * .03; }
      if (calm && pace > 21 && now > checkAt) judge(v, now); else if (calm && level && pace < 18 && now - lowered > wait) raise(v, now); else { render(v); busy += (performance.now() - start - busy) * .05; } api.ready = true;
    }
    let rt; const again = () => { clearTimeout(rt); rt = setTimeout(() => { if (!alive || !loaded) return; const w = innerWidth, h = canvas.clientHeight || innerHeight; if (Math.abs(w - W) > 1 || Math.abs(h - H) > 1) layout(); else measure(); }, 100); }, seen = new ResizeObserver(again);
    addEventListener("resize", again, on); addEventListener("load", again, on); seen.observe($("main"));
    // the card dropped the scene (it can happen while a phone sleeps): once is bad luck, twice is too much for it
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (losses++) { if (!FX.slow(14)) giveUp("graphics context lost"); } else if (document.hidden) document.addEventListener("visibilitychange", restart, { once: true, ...on }); else restart(); }, on);
    requestAnimationFrame(frame);
    return () => { alive = false; ctl.abort(); seen.disconnect(); clearTimeout(rt); root.classList.remove("is-turning"); Object.assign(api, idle); free(); };
  }

  /* The scene only exists while it may be seen: performance mode and "Pause motion" take it down, and
     switching back starts it again. */
  let stop = null, losses = 0;
  const sync = () => { if (FX.live() === !!stop) return; if (stop) { const s = stop; stop = null; s(); } else stop = run() || null; };
  const restart = () => { if (stop) { const s = stop; stop = null; s(); } sync(); };
  document.addEventListener("sky:motion", sync); sync();
})();
