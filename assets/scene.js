"use strict";
/* ==========================================================================
   One live 3D scene behind the whole site (WebGL2, no libraries).

   - A black hole behind the fighter. Every pixel follows its own light ray as
     gravity bends it, so the disk really does wrap over and under the shadow.
   - Up to 180,000 particles with spring physics on the graphics card. They
     build the fighter, get swallowed by the hole, pour down onto the big
     numbers and then re-form as one object per page.
   - The page is black or white (data-tone on each section). Pages meet in a
     mesh of triangles that turn over while you scroll.
   - Light is purple, cyan, blue and pink only, blended from page to page, and
     is masked away from everything marked data-quiet so text stays readable.

   Objects sit wherever the page has an element with data-shape and scroll with
   it. Nothing on the page is pinned.
   Weak machines get fewer particles and a lower resolution, not fewer frames.
   ========================================================================== */
(() => {
  const root = document.documentElement, G = window.InkGL, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const canvas = $("#scene"), home = $(".hero");
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* the only four colours on the site, and which two light each object */
  const PURPLE = "#8b3dff", CYAN = "#1fd6ff", BLUE = "#2b59ff", PINK = "#ff3fa4";
  const LIGHT = {
    hero: [PURPLE, CYAN], n0: [PURPLE, CYAN], n1: [BLUE, CYAN], n2: [BLUE, PINK], n3: [PINK, PURPLE], fighter: [BLUE, PURPLE], ball: [BLUE, CYAN], avatar: [PINK, PURPLE],
    knot: [PURPLE, BLUE], panels: [CYAN, BLUE], city: [PINK, PURPLE], gem: [PURPLE, CYAN], plane: [BLUE, PINK], name: [PURPLE, PINK],
  };

  /* Colours are blended by hue (OKLCH). The four sit side by side on the wheel, cyan - blue - purple - pink,
     so everything in between is one of them too and never grey. */
  const lin = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4), gam = (c) => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);
  const lab = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)), l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b), x = 1.978 * l - 2.4286 * m + .4506 * s, y = .0259 * l + .7828 * m - .8087 * s, hue = Math.atan2(y, x); return [.2105 * l + .7936 * m - .0041 * s, Math.hypot(x, y), hue + Math.PI * 2]; };
  const rgb = ([L, C, h]) => { const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + .3963 * a + .2158 * b) ** 3, m = (L - .1056 * a - .0639 * b) ** 3, s = (L - .0895 * a - 1.2915 * b) ** 3; return [4.0767 * l - 3.3077 * m + .231 * s, -1.2684 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s].map((c) => clamp(gam(clamp(c)))); };
  const LAB = Object.fromEntries(Object.entries(LIGHT).map(([k, v]) => [k, v.map(lab)])), blend = (a, b, t) => rgb(a.map((v, i) => mix(v, b[i], t)));

  const api = window.Scene = {
    hit() {}, rush() {}, kick() {}, refresh() {},
    colours: [rgb(LAB.hero[0]), rgb(LAB.hero[1])],
    coloursAt(target) { const n = target.matches("[data-shape]") ? target : target.querySelector("[data-shape]") || target.closest("section, footer")?.querySelector("[data-shape]"); return (LAB[n?.dataset.shape] || LAB.hero).map(rgb); },
  };
  const giveUp = (why) => { console.warn("3D scene off:", why); root.classList.add("no-gl", "static"); FX.syncStatic(); };

  const gl = G && G.context(canvas, { alpha: false });
  if (!gl) return giveUp("needs WebGL2");
  const info = gl.getExtension("WEBGL_debug_renderer_info"), gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
  if (/swiftshader|llvmpipe|basic render|software/i.test(gpu)) return giveUp("no graphics card available");
  const small = Math.min(innerWidth, innerHeight) < 620, MAX = small ? 60000 : 180000, RANGE = 8;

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
  const BACK_FS = F + `uniform sampler2D dye; uniform vec4 bh; uniform float edge,steps;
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
  void main(){
    vec2 p=(v*2.-1.)*vec2(asp,1.); vec4 o=vec4(0.);
    if(bh.w>.001){ vec2 q=(p-bh.xy)/bh.z; q=mat2(.95,.31,-.31,.95)*q; if(dot(q,q)<230.)o=hole(q)*bh.w; }
    // everywhere else the light only touches the rim of the window
    if(edge>.001){ vec2 e=abs(v-.5)*2.; float g=smoothstep(.62,1.12,e.x)*.8+smoothstep(.7,1.25,e.y)*.7; float n=fbm(p*3.4+vec2(t*.22,-t*.16)), a=fbm(p*1.7+vec2(-t*.14,t*.1)); o.rgb+=mix(A,B,smoothstep(.36,.62,a))*g*g*smoothstep(.3,.72,n)*edge; }
    vec4 D=texture2D(dye,v); o.rgb+=A*D.g*.5+B*D.b*.5; gl_FragColor=o;
  }`;
  /* the drawn fighter: solid at rest, burning away into particles */
  const ART_FS = F + `uniform sampler2D fighter,soft,back; uniform vec2 res,mouse,kick; uniform vec4 fr,hit; uniform float gone,power,front,foot;
  float g(vec2 u,vec2 c,float s){vec2 d=(u-c)*vec2(.8,1.);return exp(-dot(d,d)*s);}
  bool outside(vec2 u){return u.x<0.||u.y<0.||u.x>1.||u.y>1.;}
  float sil(vec2 u){vec2 c=clamp(u,.004,.996);return texture2D(soft,c).r*exp(-length((u-c)*vec2(.8,1.))*30.);}
  void main(){
    vec2 p=vec2(v.x,1.-v.y)*res; vec2 u=(p-fr.xy)/fr.zw; if(u.x<-.6||u.x>1.6||u.y<-.3||u.y>1.3){gl_FragColor=vec4(0.);return;}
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
    if(front>.5)o.a=max(o.a,smoothstep(.02,.55,sil(u))*.82); // a dark halo keeps him clear of the light
    if(front>.5){
      for(int i=0;i<2;i++){ vec2 E=i==0?vec2(.466,.278):vec2(.569,.268); vec2 d=(u-E)*vec2(.8,1.); float x=d.x*(i==0?-1.:1.); if(x<0.||x>.44)continue; float y=d.y+x*.4+sin(x*24.-t*5.)*.02*smoothstep(0.,.3,x), f=1.-x/.44; o.rgb+=mix(CYAN,vec3(1.),.35)*(smoothstep(.0045*f,0.,abs(y))*1.5+exp(-abs(y)*190.)*.35)*f*f*(1.+power*2.); }
      vec4 b=texture2D(back,v); float w=b.a*al*smoothstep(.34,.6,u.y); o.rgb=o.rgb*(1.-w*.55)+min(b.rgb,vec3(1.6))*w*.5; } // the near side of the disk sweeps across his legs
    o*=on; o.rgb+=mix(PURPLE,CYAN,n)*burn*o.a*4.5; gl_FragColor=o*smoothstep(foot+.06,foot-.12,(p.y-fr.y)/fr.w);
  }`;
  const BEAM_FS = F + `uniform vec2 res; uniform vec4 beam; uniform float age;
  void main(){ vec2 p=vec2(v.x,1.-v.y)*res; vec2 ab=beam.zw-beam.xy; float l=length(ab); vec2 d=ab/l,q=p-beam.xy; float x=dot(q,d),y=abs(dot(q,vec2(-d.y,d.x))); float s=clamp(x/l,0.,1.); float head=min(1.,age*5.),tail=age*1.7-.5; float m=smoothstep(tail,tail+.25,s)*step(s,head)*step(0.,x)*step(x,l); float f=1.-age;
    vec3 c=mix(CYAN,vec3(1.),.4)*(exp(-y*.5/f)*2.6+exp(-y*.07)*.3)*m*f; float r=length(q)/res.y; c+=mix(PURPLE,vec3(1.),.5)*(exp(-r*46.)*4.+exp(-r*9.)*.4)*pow(f,5.); float r2=length(p-beam.zw)/res.y; c+=mix(PINK,vec3(1.),.4)*exp(-r2*26.)*3.*pow(f,3.)*step(.18,age); gl_FragColor=vec4(c,0.); }`;
  const COPY_FS = "precision highp float;varying vec2 v;uniform sampler2D src;void main(){gl_FragColor=vec4(texture2D(src,v).rgb,0.);}";
  const DOWN_FS = "precision highp float;varying vec2 v;uniform sampler2D src;uniform vec2 px;uniform float cut;void main(){vec3 c=texture2D(src,v).rgb*.4;c+=(texture2D(src,v+px).rgb+texture2D(src,v-px).rgb+texture2D(src,v+vec2(px.x,-px.y)).rgb+texture2D(src,v+vec2(-px.x,px.y)).rgb)*.15;if(cut>0.){c=min(c,vec3(7.));float m=max(c.r,max(c.g,c.b)),n=min(c.r,min(c.g,c.b));c*=max(smoothstep(cut,cut+.7,m-.45),smoothstep(.12,.7,m-n));}gl_FragColor=vec4(c,1.);}";
  const UP_FS = "precision highp float;varying vec2 v;uniform sampler2D src;uniform vec2 px;uniform float amt;void main(){vec3 c=texture2D(src,v).rgb*.25;c+=(texture2D(src,v+vec2(px.x,0.)).rgb+texture2D(src,v-vec2(px.x,0.)).rgb+texture2D(src,v+vec2(0.,px.y)).rgb+texture2D(src,v-vec2(0.,px.y)).rgb)*.125;c+=(texture2D(src,v+px).rgb+texture2D(src,v-px).rgb+texture2D(src,v+vec2(px.x,-px.y)).rgb+texture2D(src,v+vec2(-px.x,px.y)).rgb)*.0625;gl_FragColor=vec4(c*amt,1.);}";
  const OUT_FS = F + G.TRI + `uniform sampler2D src,glow; uniform vec2 res; uniform float rush,cell; uniform vec4 hit; uniform vec2 reg[4]; uniform vec4 box[12]; uniform float calm[12];
  vec3 knee(vec3 c){ vec3 h=max(c-.8,0.); return min(c,.8)+.2*(1.-exp(-h/.2)); }
  void main(){
    vec2 c=v-.5, w=vec2(0.); if(hit.z<1.){ vec2 d=(v-hit.xy)*vec2(asp,1.); float r=length(d)+1e-4; w=d/r*exp(-pow((r-hit.z*1.7)*9.,2.))*.02*hit.w*(1.-hit.z)/vec2(asp,1.); }
    float ab=(.0008+rush*.01)*dot(c,c)*4.; vec2 u=v-w; vec4 m=texture2D(src,u); vec3 o=vec3(texture2D(src,u+c*ab).r,m.g,texture2D(src,u-c*ab).b);
    if(rush>.02)for(int i=1;i<5;i++)o+=texture2D(src,u-c*float(i)*rush*.03).rgb*.2*rush;
    vec3 gw=texture2D(glow,u).rgb; vec2 P=vec2(v.x,1.-v.y)*res;
    // keep the light off the words
    float q=0.; for(int i=0;i<12;i++){ if(calm[i]<=0.)continue; vec2 d=abs(P-box[i].xy)-box[i].zw; float s=length(max(d,0.))+min(max(d.x,d.y),0.); q=max(q,calm[i]*smoothstep(96.,2.,s)); }
    q*=1.-m.a; o*=1.-q; gw*=1.-q*.97;
    // black or white, turning over triangle by triangle
    vec4 T=tri(P/cell); T.xy*=cell; float rim=0., W=reg[0].y;
    for(int i=1;i<4;i++){ if(reg[i].x>res.y+150.)continue; float on=clamp((T.y-reg[i].x+(T.z-.5)*120.)/170.+.5,0.,1.), f=grown(on,T.w); if(reg[i].y!=W)rim=max(rim*(1.-f),smoothstep(.2,0.,abs(T.w-1.+on))*step(.001,on)*step(on,.999)); W=mix(W,reg[i].y,f); }
    vec3 lit=knee(o+gw*.9);
    vec3 s=o; float l=max(s.r,max(s.g,s.b)), sat=l>0.?1.-min(s.r,min(s.g,s.b))/l:0.; vec3 hue=l>0.?s/l:vec3(0.); vec3 wht=mix(vec3(1.),mix(vec3(0.),hue*.92,smoothstep(.12,.5,sat)),1.-exp(-max(0.,l-.06)*2.4)); float gWl=max(gw.r,max(gw.g,gw.b)), gs=gWl>0.?1.-min(gw.r,min(gw.g,gw.b))/gWl:0.; wht=mix(wht,wht*mix(vec3(1.),gw/max(gWl,1e-4),.8),(1.-exp(-gWl*1.5))*gs);
    vec3 r=mix(lit,wht,W); r=mix(r,knee(m.rgb),m.a*W); r=mix(r,mix(mix(A,B,T.z),PINK,step(.8,T.z)),min(rim,1.)*.95);
    r+=(tn(gl_FragCoord.xy+floor(t*20.)*vec2(37.,17.))-.5)*.016*(1.-W); gl_FragColor=vec4(r,1.);
  }`;

  const draw = G.quad(gl), sim = G.program(gl, SIM_VS, "#version 300 es\nprecision mediump float;out vec4 o;void main(){o=vec4(0.);}", ["oPos", "oVel"]);
  const P = { dot: G.program(gl, DOT_VS, DOT_FS), back: G.program(gl, G.QUAD, BACK_FS), art: G.program(gl, G.QUAD, ART_FS), beam: G.program(gl, G.QUAD, BEAM_FS), copy: G.program(gl, G.QUAD, COPY_FS), down: G.program(gl, G.QUAD, DOWN_FS), up: G.program(gl, G.QUAD, UP_FS), out: G.program(gl, G.QUAD, OUT_FS) };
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
    gem: () => { const n = 8, t = [], ring = (r, y, o = 0) => Array.from({ length: n }, (_, i) => [Math.cos((i + o) / n * TAU) * r, y, Math.sin((i + o) / n * TAU) * r]), a = ring(.52, .55), b = ring(.95, .2, .5), low = [0, -.9, 0], top = [0, .55, 0]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; t.push([top, a[i], a[j]], [a[i], a[j], b[i]], [a[j], b[i], b[j]], [b[i], b[j], low]); } return tris(t); },
    plane: () => { const nose = [.86, 0, 0], keel = [-.53, -.36, 0], tail = [-.62, .05, 0]; return tris([1, -1].flatMap((s) => [[nose, [-.74, .14, .8 * s], [-.62, .05, .14 * s]], [nose, [-.62, .05, .14 * s], keel], [nose, tail, keel]])); },
  };

  /* ================================================================= layout
     Where everything is on the page, measured once and again on resize. */
  const tex = { noise: G.noiseTexture(gl), fighter: G.texture(gl), soft: G.texture(gl) };
  let W = 1, H = 1, asp = 1, stops = [], regions = [], quiets = [], quality = 1, count = MAX, targets = null, bw = 1, bh = 1, pickArt = null, loaded = false, lettersIn = false, built = {}, foot = 9, dirty = false;
  const target = (w, h) => fluid.target(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))), drop = (t) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };
  function sizeTargets() {
    const d = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.35) * quality; bw = Math.round(W * d); bh = Math.round(H * d); canvas.width = bw; canvas.height = bh; count = Math.round(MAX * Math.min(1, quality * quality * 1.05));
    if (targets) [targets.hdr, targets.back, ...targets.mips].forEach(drop); const half = quality > .6 ? 2 : 2.8;
    targets = { hdr: target(bw, bh), back: target(bw / half, bh / half), mips: Array.from({ length: small ? 4 : 5 }, (_, i) => target(bw / 2 ** (i + 1), bh / 2 ** (i + 1))) };
  }
  function measure() {
    const sy = scrollY, vis = (el) => el.offsetWidth > 0, spot = (el) => { const r = el.getBoundingClientRect(); return { el, x: r.left, y: r.top + sy, w: r.width, h: r.height, home: home.contains(el) }; };
    stops = $$("[data-shape]").filter(vis).map((el) => ({ ...spot(el), shape: el.dataset.shape })); quiets = $$("[data-quiet]").filter(vis).map(spot); regions = $$("[data-tone]").filter(vis).map((el) => { const s = spot(el); return { top: s.y, bottom: s.y + s.h, tone: el.dataset.tone === "white" ? 1 : 0 }; });
    const name = $(".hero-name").getBoundingClientRect(), art = stops.find((s) => s.shape === "hero"); foot = art && name.right > art.x + art.w * .5 ? (name.top + sy - art.y) / art.h : 9;
    // an object is whole while its middle is between 70 % and 24 % of the window; in between, the light travels
    stops.forEach((s, i) => {
      const c = s.y + s.h / 2; s.in = i ? c - H * .7 : -1e9; s.out = s.shape === "hero" ? Math.max(H * .16, c - H * .3) : c - H * .24;
      if (i) { s.from = Math.max(stops[i - 1].out, s.in - H * .85); if (s.in - s.from < H * .3) { const m = (s.in + s.from) / 2; s.from = m - H * .15; s.in = m + H * .15; } }
    });
  }
  const journey = (y, wide = 0) => stops.reduce((n, s, i) => (i ? n + smooth(s.from - wide, s.in + wide, y) : 0), 0);
  function words() { // shapes that copy text already on the page
    for (const s of stops) {
      if (!/^(hero|n\d|name)$/.test(s.shape)) continue; const key = s.el.textContent + "/" + Math.round(s.w) + "/" + Math.round(s.h), h = s.h / 2; if (built[s.shape] === key) continue; built[s.shape] = key;
      if (s.shape !== "hero") { build(s.shape, () => { const n = letters(s.el); return () => { const [x, y] = n(); return [(x - s.w / 2) / h, (h - y) / h, (R() - .5) * .16, .55 + R() * .45]; }; }); continue; }
      build("hero", () => { const name = $(".hero-name"), n = letters(name), r = name.getBoundingClientRect(), b = s.el.getBoundingClientRect(), dx = r.left - b.left - b.width / 2, dy = r.top - b.top - h; return (i) => { if (i % 10 < 7) { const [u, w, l] = pickArt(); return [(u - .5) * b.width / h, (.5 - w) * 2, relief(u, w), .1 + l * .65]; } const [x, y] = n(); return [(x + dx) / h, -(y + dy) / h, (R() - .5) * .1, .75]; }; });
    }
  }
  function layout() { W = innerWidth; H = canvas.clientHeight || innerHeight; asp = W / H; sizeTargets(); fluid.resize(W, H); measure(); if (lettersIn) words(); }

  const upload = (t, src) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }, img = new Image(); img.src = "assets/brand/fighter-cut.webp";
  const fonts = Promise.race([Promise.all(['400 100px "Protest Revolution"', "900 100px Archivo"].map((f) => document.fonts?.load(f, "SKYVAINT 0123456789"))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  Promise.all([img.decode(), compiled]).then(() => { // the hole and the fighter show at once; particles join as soon as their shapes are worked out
    upload(tex.fighter, img); const s = paper(256, 320), x = paper(256, 320), a = paper(374, 467); s.drawImage(img, 0, 0, 256, 320); s.globalCompositeOperation = "source-in"; s.fillStyle = "#fff"; s.fillRect(0, 0, 256, 320); x.fillStyle = "#000"; x.fillRect(0, 0, 256, 320); x.filter = "blur(9px)"; x.drawImage(s.canvas, 0, 0); upload(tex.soft, x.canvas);
    a.drawImage(img, 0, 0, 374, 467); pickArt = sampler(a, 374, 467, (l) => .22 + l); loaded = true; layout();
    fonts.then(() => { lettersIn = true; measure(); words(); build("fighter", () => () => { const [u, w, l] = pickArt(); return [(u - .5) * 1.6, (.5 - w) * 2, relief(u, w), .1 + l * .65]; }); for (const k in MAKE) build(k, MAKE[k]); });
  }).catch((err) => giveUp(err.message));

  /* ========================================================== particle data */
  const rnd = new Float32Array(MAX * 4); for (let i = 0; i < rnd.length; i++) rnd[i] = R(); const rndB = buffer(rnd), start = new Float32Array(MAX * 4), push = new Float32Array(MAX * 3); let born = 0, dotsBorn = 0;
  for (let i = 0; i < MAX; i++) { const a = R() * TAU, r = .02 + R() * .1, j = i * 4, q = i * 3; start[j] = .7 + Math.cos(a) * r; start[j + 1] = .1 + Math.sin(a) * r; start[j + 2] = (R() - .5) * .1; push[q] = -Math.sin(a) * 7 + (R() - .5) * 9; push[q + 1] = Math.cos(a) * 3 + (R() - .5) * 9; push[q + 2] = (R() - .5) * 9; }
  const pos = [buffer(start, gl.DYNAMIC_COPY), buffer(start, gl.DYNAMIC_COPY)], vel = [buffer(push, gl.DYNAMIC_COPY), buffer(push, gl.DYNAMIC_COPY)], vao = gl.createVertexArray(), tf = gl.createTransformFeedback(); let cur = 0;
  const attr = (i, b, n, type = gl.FLOAT, norm = false) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 0, 0); };
  /* the same brightness whatever size an object has on this screen; small ones also get finer particles */
  const GAIN = { hero: 1.45, fighter: 1.45, ball: 3.3, avatar: 4.5, knot: 3.3, panels: 4.5, city: 3.7, gem: 4, plane: 4.4, name: 4.5 };
  const fine = (s) => (/^(hero|fighter|n\d|name)$/.test(s.shape) ? clamp(s.h / H * 2.4, .55, 1) : clamp(s.h / H / .43, .55, 1)), gain = (s) => clamp((GAIN[s.shape] || 3.2) * s.w * s.h / (H * H), .06, 2.6) / fine(s) ** 2;
  const FLAT = /^(hero|fighter|n\d|name)$/, NUM = /^n\d$/;
  function matrix(s, y) { // lay the object over its element; solid objects also turn
    const S = s.h / H, px = (s.x + s.w / 2 - W / 2) / (H / 2), py = 1 - (s.y - y + s.h / 2) / (H / 2); if (FLAT.test(s.shape)) { const o = NUM.test(s.shape) ? clamp(s.h / H * .16, .012, .046) : 0; return [S, 0, 0, 0, 0, S, 0, 0, 0, 0, S, 0, px + o * (.35 - m.x * 1.1), py - o * (.8 + m.y * .5), 0, 1]; }
    const a = (s.shape === "panels" ? .3 + Math.sin(T * .55) * .5 : s.shape === "plane" ? -.55 + Math.sin(T * .5) * .4 : T * .32) + m.x * .4, b = (s.shape === "plane" ? .5 : .24) + m.y * .22, cy = Math.cos(a), sy = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b); return [cy * S, sx * sy * S, -cx * sy * S, 0, 0, cx * S, sx * S, 0, sy * S, -sx * cy * S, cx * cy * S, 0, px, py + Math.sin(T * .6) * .015, 0, 1];
  }

  /* ================================================================= acting */
  const m = { x: 0, y: 0, tx: 0, ty: 0 }; let T = 0, last = 0, slow = 0, holding = null, power = 0, rushV = 0, shown = 0, stillFor = 0, hitAt = [0, 0], hitAge = 9, hitP = 0, beam = [0, 0, 1, 1], beamAge = 1, kick = [0, 0], pt = null, lastY = scrollY, flip = 0, popped = false, fr = [0, 0, 1, 1], ca = api.colours[0], cb = api.colours[1];
  const ink = (n, p) => (n % 2 ? [0, 0, p] : [0, p, 0]);
  api.rush = (v) => { rushV = Math.max(rushV, v); };
  api.hit = (x, y, p = 1) => { if (FX.motionOff()) return; hitAt = [x, y]; hitAge = 0; hitP = p; fluid.burst(x / W, y / H, .5 + p * .4, ink(flip++, .7), small ? 5 : 8); };
  api.kick = () => { kick = [1, 1]; api.hit(fr[0] + fr[2] * .5, fr[1] + fr[3] * .4, .5); };
  api.refresh = () => { dirty = true; };
  function shoot(x, y) {
    const guns = [[.187, .125], [.89, .425]].map(([u, w]) => [fr[0] + fr[2] * u, fr[1] + fr[3] * w]), i = Math.hypot(x - guns[0][0], y - guns[0][1]) < Math.hypot(x - guns[1][0], y - guns[1][1]) ? 0 : 1;
    beam = [...guns[i], x, y]; beamAge = 0; kick[i] = 1; setTimeout(() => api.hit(x, y, 1), 90);
  }
  const area = $(".hero-hit");
  area.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch" && e.button === 0) holding = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  addEventListener("pointerup", (e) => { if (!holding) return; const p = power; holding = null; if (FX.motionOff()) return; if (p > .3) { api.hit(e.clientX, e.clientY, 1.4 + p * 1.8); rushV = .5 * p; } else shoot(e.clientX, e.clientY); });
  addEventListener("pointercancel", () => { holding = null; });
  area.addEventListener("click", (e) => { if (e.pointerType === "touch" && !FX.motionOff()) shoot(e.clientX, e.clientY); });
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return; m.tx = e.clientX / W * 2 - 1; m.ty = e.clientY / H * 2 - 1; if (holding) { holding.x = e.clientX; holding.y = e.clientY; }
    const n = performance.now(); if (pt && n - pt[2] > 8 && n - pt[2] < 90) { const dt = (n - pt[2]) / 1000, vx = clamp((e.clientX - pt[0]) / W / dt, -3, 3), vy = clamp((e.clientY - pt[1]) / H / dt, -3, 3), s = Math.hypot(vx, vy); if (s > .07) fluid.splat(e.clientX / W, e.clientY / H, vx * 1.3, vy * 1.3, ink(Math.floor(n / 900), Math.min(.2, s * .1)), .0006); }
    if (!pt || n - pt[2] > 8) pt = [e.clientX, e.clientY, n];
  }, { passive: true });

  function mixColours(i) { const n = Math.min(stops.length - 2, i | 0), f = i - n, a = LAB[stops[n].shape], b = LAB[stops[n + 1].shape]; ca = blend(a[0], b[0], f); cb = blend(a[1], b[1], f); api.colours = [ca, cb]; }

  /* ================================================================== frame */
  const to = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : bw, t ? t.h : bh); };
  const use = (p) => { gl.useProgram(p.p); const u = p.u; if (u.asp) gl.uniform1f(u.asp, asp); if (u.t) gl.uniform1f(u.t, T); if (u.A) gl.uniform3fv(u.A, ca); if (u.B) gl.uniform3fv(u.B, cb); if (u.res) gl.uniform2f(u.res, W, H); if (u.noise) G.bind(gl, 7, tex.noise, u.noise); return u; };
  const ndc = (x, y) => [(x / W * 2 - 1) * asp, 1 - y / H * 2], regF = new Float32Array(8), boxF = new Float32Array(48), calmF = new Float32Array(12);
  function frame(now) {
    requestAnimationFrame(frame); if (document.hidden || !loaded || FX.motionOff()) { last = 0; return; }
    if (dirty) { dirty = false; measure(); if (lettersIn) words(); } if (!born) born = scrollY > H * .4 ? -1e5 : now;
    const gap = last ? now - last : 16, dt = Math.min(.033, gap / 1000); last = now; T += dt; const y = scrollY, dy = y - lastY; lastY = y;
    if (gap < 400 && now > 3500) { slow = gap > 25 ? slow + 1 : Math.max(0, slow - .3); if (slow > 16 && quality > .34) { quality *= .78; slow = 0; sizeTargets(); } } // under 40 fps: lighten the load
    m.x += (m.tx - m.x) * .06; m.y += (m.ty - m.y) * .06; rushV = Math.max(rushV * Math.exp(-dt * 4), Math.min(.35, Math.abs(dy) / H * 1.4)); hitAge += dt; beamAge = Math.min(1, beamAge + dt * 2.6); kick = kick.map((v) => v * Math.exp(-dt * 7)); power += ((holding && now - holding.t > 180 ? 1 : 0) - power) * (holding ? dt * 1.5 : dt * 5);

    // light travels with the scroll, and settles on the nearest object as soon as the page rests
    stillFor = Math.abs(dy) > .4 ? 0 : stillFor + dt; const rest = stillFor > .16, goal = rest ? Math.round(journey(y)) : journey(y); if (Math.abs(goal - shown) > 1.4) shown = goal - Math.sign(goal - shown) * .5; shown += (goal - shown) * (1 - Math.exp(-dt * (rest ? 5 : 13)));
    const i = clamp(shown, 0, stops.length - 1), n = Math.min(stops.length - 2, i | 0), k = i - n, S0 = stops[n], S1 = stops[n + 1], next = jobs.findIndex((j) => (j.name === S0.shape || j.name === S1.shape) && !shapes[j.name]); if (next > 0) jobs.unshift(...jobs.splice(next, 1)); work(next < 0 ? 2.5 : 7); mixColours(Math.min(stops.length - 1, journey(y, H * .2)));
    const life = (now - born) / 1000, form = smooth(.3, 1.4, life), isArt = (s) => s.shape === "hero" || s.shape === "fighter", near = isArt(S0) && (k < .5 || !isArt(S1)) ? S0 : S1, away = Math.abs(i - stops.indexOf(near)), gone = isArt(near) ? Math.max(smooth(0, .42, away), 1 - form, power * .5) : 1, inHero = near.shape === "hero", solid = isArt(near) ? 1 - gone : 0;
    if (isArt(near)) fr = [near.x, near.y - y, near.w, near.h]; const artOn = solid > .01 && fr[1] < H && fr[1] + fr[3] > 0;

    // the hole: grows in, swallows everything, collapses, and the light pours down onto the first number
    const hs = stops[0].shape === "hero" ? stops[0] : null, core = hs ? ndc(hs.x + hs.w * .52, hs.y - y + hs.h * .37) : [0, 0], fall = smooth(0, .56, i), shut = smooth(.6, .74, i), bhPow = hs && i < .8 && y < H * 1.6 ? smooth(0, 1.1, life) * (1 - shut) : 0, bhSize = (hs ? hs.h / H : 1) * .165 * (.25 + .75 * smooth(0, 1.2, life)) * (1 + fall * .9) * (1 - shut * .97);
    if (i > .64 && i < 1 && !popped) { popped = true; hitAt = [S1.x + S1.w / 2, S1.y - y + S1.h / 2]; hitAge = 0; hitP = .9; } if (i < .4) popped = false;

    if (quality > .45) { if (Math.abs(dy) > 26) fluid.splat(R(), dy > 0 ? .98 : .02, 0, -Math.sign(dy) * 1.4, ink(flip++, .12), .002); if (holding && power > .1) { const h = holding; fluid.splat(h.x / W + Math.cos(T * 9) * .04, h.y / H + Math.sin(T * 9) * .06, -Math.sin(T * 9) * power, Math.cos(T * 9) * power, ink(1, .12 * power), .0012); } fluid.step(dt, { shift: -dy / H * .6, keep: .975, drag: .985, curl: 16 }); }

    // physics
    const b0 = shapes[S0.shape] || shapes[S1.shape], b1 = shapes[S1.shape] || b0; let u; if (b0) { if (!dotsBorn) dotsBorn = now; u = sim.u; gl.useProgram(sim.p); gl.bindVertexArray(vao); attr(0, pos[cur], 4); attr(1, vel[cur], 3); attr(2, b0, 4, gl.SHORT, true); attr(3, b1, 4, gl.SHORT, true); attr(4, rndB, 4);
    gl.uniformMatrix4fv(u.m0, false, matrix(S0, y)); gl.uniformMatrix4fv(u.m1, false, matrix(S1, y)); gl.uniform1f(u.k, k); gl.uniform1f(u.dt, dt); gl.uniform1f(u.t, T); gl.uniform1f(u.asp, asp); gl.uniform1f(u.relief, isArt(S0) ? smooth(0, .4, gone) : 1); gl.uniform1f(u.swirl, power + rushV * .15); gl.uniform1f(u.suck, S0 === hs ? 1 : 0); gl.uniform1f(u.ride, clamp(dy / (H / 2), -1.5, 1.5)); gl.uniform3f(u.core, ...core, 0);
    G.bind(gl, 0, fluid.vel.a.tex, u.flow); gl.uniform2f(u.flowSize, fluid.vel.a.w, fluid.vel.a.h); gl.uniform4f(u.hit, ...ndc(...hitAt), hitAge, hitP); const hp = holding ? ndc(holding.x, holding.y) : [0, 0]; gl.uniform3f(u.hold, hp[0], hp[1], power);
    gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, pos[1 - cur]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, vel[1 - cur]); gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, count); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); cur = 1 - cur; gl.bindVertexArray(null); }

    // light, particles, fighter
    gl.disable(gl.BLEND); to(targets.back); u = use(P.back); G.bind(gl, 0, fluid.dye.a.tex, u.dye); gl.uniform4f(u.bh, ...core, Math.max(.002, bhSize), bhPow); gl.uniform1f(u.edge, .75 * smooth(.7, 1.1, i)); gl.uniform1f(u.steps, quality > .6 ? 72 : 46); draw();
    to(targets.hdr); u = use(P.copy); G.bind(gl, 0, targets.back.tex, u.src); draw();
    const settled = Math.max(NUM.test(S0.shape) ? 1 - smooth(.06, .4, k) : 0, NUM.test(S1.shape) ? smooth(.6, .94, k) : 0), dens = (1 - solid * .82) * (1 - settled * .55) * (small ? 1.5 : 1) * .66 * mix(gain(S0), gain(S1), k) * Math.sqrt(MAX / Math.max(1, count)) * smooth(0, .3, (now - dotsBorn) / 1000);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (b0) { u = use(P.dot); gl.bindVertexArray(vao); attr(0, pos[cur], 4); attr(1, vel[cur], 3); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3); attr(4, rndB, 4); gl.uniform1f(u.px, bh / 2); gl.uniform1f(u.size, (small ? 1.5 : 1) * mix(fine(S0), fine(S1), k)); gl.uniform1f(u.dens, dens); gl.uniform1f(u.tint, Math.max(settled, smooth(0, .2, k) * (1 - smooth(.8, 1, k)))); gl.drawArrays(gl.POINTS, 0, count); gl.bindVertexArray(null); }
    if (artOn) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); u = use(P.art); G.bind(gl, 0, tex.fighter, u.fighter); G.bind(gl, 1, tex.soft, u.soft); G.bind(gl, 2, targets.back.tex, u.back); gl.uniform2f(u.mouse, m.x, m.y); gl.uniform4fv(u.fr, fr); gl.uniform4f(u.hit, ...hitAt, hitAge < 1 && hitP > .6 ? hitAge : 1, Math.min(1.4, hitP)); gl.uniform1f(u.gone, gone); gl.uniform1f(u.power, power); gl.uniform1f(u.front, inHero ? 1 : 0); gl.uniform1f(u.foot, inHero ? foot : 9); gl.uniform2fv(u.kick, kick); draw(); gl.blendFunc(gl.ONE, gl.ONE); }
    if (beamAge < 1) { u = use(P.beam); gl.uniform4fv(u.beam, beam); gl.uniform1f(u.age, beamAge); draw(); }
    // bloom
    gl.disable(gl.BLEND); const M = targets.mips; let src = targets.hdr; M.forEach((t, q) => { to(t); u = use(P.down); G.bind(gl, 0, src.tex, u.src); gl.uniform2f(u.px, 1 / src.w, 1 / src.h); gl.uniform1f(u.cut, q ? 0 : .45); draw(); src = t; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let q = M.length - 1; q > 0; q--) { to(M[q - 1]); u = use(P.up); G.bind(gl, 0, M[q].tex, u.src); gl.uniform2f(u.px, 1 / M[q].w, 1 / M[q].h); gl.uniform1f(u.amt, .8); draw(); }

    // which pages are on screen, and which words to protect
    const r = Math.max(0, regions.findIndex((g) => g.bottom > y - 90)); for (let q = 0; q < 4; q++) { const g = regions[r + q]; regF.set(g ? [g.top - y, g.tone] : [1e5, 0], q * 2); }
    calmF.fill(0); let c = 0; const flash = 1 - .92 * Math.max(1 - beamAge, hitP > .6 ? clamp(1 - hitAge / .5) : 0); for (const s of quiets) { if (c > 11) break; const t = s.y - y; if (t > H + 80 || t + s.h < -80) continue; const w = s.home ? smooth(.2, 1, life) * flash : 1; if (w < .02) continue; boxF.set([s.x + s.w / 2, t + s.h / 2, s.w / 2 + 6, s.h / 2 + 6], c * 4); calmF[c++] = w; }
    gl.disable(gl.BLEND); to(null); u = use(P.out); G.bind(gl, 0, targets.hdr.tex, u.src); G.bind(gl, 1, M[0].tex, u.glow); gl.uniform1f(u.rush, rushV); gl.uniform1f(u.cell, small ? 74 : 104); gl.uniform4f(u.hit, hitAt[0] / W, 1 - hitAt[1] / H, hitAge, Math.min(2, hitP)); gl.uniform2fv(u.reg, regF); gl.uniform4fv(u.box, boxF); gl.uniform1fv(u.calm, calmF); draw();
  }
  let rt; const again = () => { clearTimeout(rt); rt = setTimeout(() => { const w = innerWidth, h = canvas.clientHeight || innerHeight; if (Math.abs(w - W) > 1 || Math.abs(h - H) > 1) layout(); else measure(); }, 100); };
  addEventListener("resize", again); addEventListener("load", again); new ResizeObserver(again).observe($("main"));
  document.addEventListener("sky:motion", layout);
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); giveUp("graphics context lost"); });
  requestAnimationFrame(frame);
})();
