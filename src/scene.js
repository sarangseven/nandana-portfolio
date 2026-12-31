import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, PlaneGeometry, SphereGeometry, ShaderMaterial, Mesh, Group, Matrix4,
  InstancedBufferGeometry, InstancedBufferAttribute, Texture, VideoTexture, Color, Vector2, Vector3, Vector4, DoubleSide, LinearFilter, LinearSRGBColorSpace, NoColorSpace,
} from 'three';
import gsap from 'gsap';
import { PALETTES } from './palettes.js';

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}`;

/* ---------- shaders ---------- */
const SKY_F = `precision highp float; varying vec2 vUv;
uniform float uT,uAsp,uStars,uWipe,uHor,uSoft; uniform vec2 uC,uSun; uniform vec4 uBall; uniform vec3 top,mid,low,sea,glow,cloud,uVeil;
${NOISE}
void main(){
  vec2 p=vec2(vUv.x*uAsp,vUv.y); float h=(vUv.y-uHor)/(1.-uHor);
  vec3 sky=mix(low,mid,smoothstep(0.,.42,h)); sky=mix(sky,top,smoothstep(.3,1.05,h));
  vec2 sp=vec2(uSun.x*uAsp,uSun.y); float sd=length(p-sp);
  sky+=glow*(.2*exp(-sd*3.)+.05*exp(-sd*1.1));
  vec2 q=vec2(p.x*1.1+uT*.022,h*2.6); float c=fbm(q*1.5+vec2(fbm(q*2.1-uT*.012),0.));
  float cl=smoothstep(.5,.86,c)*smoothstep(-.02,.2,h)*(1.-smoothstep(.55,1.1,h));
  sky=mix(sky,cloud,cl*.55);
  if(uStars>.01){vec2 g=p*70.;vec2 id=floor(g);float r=hash(id);float d=length(fract(g)-.5-.3*(vec2(hash(id+3.),hash(id+7.))-.5));
    sky+=uStars*step(.965,r)*smoothstep(.13,.0,d)*(.5+.5*sin(uT*1.6+r*90.))*smoothstep(.2,.6,h);}
  float dz=(uHor-vUv.y)/uHor; float z=1./(dz+.06);
  float w=vn(vec2(p.x*z*7.+uT*.35,z*9.+uT*.9))*.6+vn(vec2(p.x*z*17.-uT*.5,z*21.+uT*1.5))*.4;
  vec3 wat=mix(mix(low,sea,.45),sea,smoothstep(0.,.45,dz)); wat*=.86+.28*w;
  wat+=glow*smoothstep(.66,.9,w)*.32*exp(-abs(p.x-sp.x)*2.2);
  vec3 col=mix(sky,wat,smoothstep(.0015,-.0015,vUv.y-uHor));
  col*=1.-.34*smoothstep(.34,0.,vUv.y);                                  // keeps caption readable
  if(uWipe<1.){
    vec2 b=(vUv-uBall.xy)*vec2(uAsp,1.); float br=uBall.z;
    vec3 st=mix(uVeil*.9,uVeil*1.05+.05,smoothstep(1.1,.0,length(b-vec2(.12,.16))));      // light pooling behind the ball
    st*=1.-.16*smoothstep(.25,1.25,length((vUv-.5)*vec2(uAsp,1.)));
    vec2 f=(b+vec2(-.05,br*1.07))/vec2(br*1.25,br*.24); st*=1.-uBall.w*(.42*exp(-dot(f,f)*1.6)+.2*exp(-dot(f,f)*.32)); // floor shadow
    float k=length((vUv-uC)*vec2(uAsp*.62,1.)); float m=smoothstep(uWipe*1.9-.75,uWipe*1.9,k);
    col=mix(col,st,m*(1.-smoothstep(.9,1.,uWipe)));
  }
  gl_FragColor=vec4(col,1.);
}`;
const BLIT_F = `precision highp float; varying vec2 vUv; uniform sampler2D map; uniform float uT;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){ gl_FragColor=vec4(texture2D(map,vUv).rgb+(h(floor(gl_FragCoord.xy)*.37+fract(uT)*61.)-.5)*.02,1.); }`;
const UVV = `varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,.9999,1.);}`;

const SILK_V = `
uniform float uT,uW,uW0,uGrow,uAmp,uSeed,uGust; uniform vec3 A,B,C,D; uniform vec4 uSide; varying vec3 vN,vP; varying vec2 vS;
vec3 bez(float t){float k=1.-t;return k*k*k*A+3.*k*k*t*B+3.*k*t*t*C+t*t*t*D;}
vec3 S(float u,float v){
  float t=uT+uSeed; vec3 c=bez(u); vec3 T=normalize(bez(min(u+.01,1.01))-bez(u-.01)); vec3 n=normalize(vec3(-T.y,T.x,0.));
  float g=smoothstep(0.,.22,u);
  c+=n*uAmp*g*(sin(u*6.5-t*1.35)*.6+sin(u*11.-t*2.1+1.7)*.28)*(.75+.35*uGust);
  c.z+=uAmp*g*sin(u*5.-t*1.1)*.9;
  float w=uW*mix(uW0,1.,smoothstep(.02,.82,u))*smoothstep(0.,.16,uGrow-u+.001);
  float tw=(sin(u*5.2-t*.75+uSeed)*.75+.25*sin(u*9.-t*1.3))*(1.-.45*u);
  if(uSide.w>0.){ vec3 sd=uSide.xyz; float cs=dot(sd,n); if(cs<0.){sd=-sd;cs=-cs;} tw=mix(atan(sd.z,cs),tw,smoothstep(.04,.5,u)); }
  vec3 b=n*cos(tw)+vec3(0.,0.,1.)*sin(tw);  vec3 o=normalize(cross(T,b));
  float f=sin(v*5.5+u*7.-t*1.2)*.5+sin(v*10.-u*9.+t*1.7+2.)*.26+sin(v*17.+u*15.-t*2.3)*.1;
  float jn=step(.001,uSide.w); f*=smoothstep(jn*.08,.3+jn*.1,u);
  vec3 q=c+b*(v*w+f*w*.10)+o*f*w*.36;
  if(uSide.w>0.) q-=normalize(cross(T,uSide.xyz))*(v*v*w*w*.55*uSide.w*(1.-smoothstep(.05,.45,u))+.075/uSide.w*(1.-smoothstep(0.,.13,u)));
  return q;
}
void main(){ float u=uv.x,v=uv.y*2.-1.; vS=vec2(u,v); vec3 p=S(u,v); vec3 du=S(u+.006,v)-S(u-.006,v),dv=S(u,v+.03)-S(u,v-.03);
  vN=normalize(normalMatrix*cross(du,dv)); vec4 m=modelViewMatrix*vec4(p,1.); vP=m.xyz; gl_Position=projectionMatrix*m; }`;
const SILK_F = `precision highp float; varying vec3 vN,vP; varying vec2 vS; uniform vec3 silk,silkDark,silkLight,glow; uniform float uGrow,uRoot;
void main(){ if(vS.x>uGrow) discard; vec3 N=normalize(vN); vec3 V=normalize(-vP); if(dot(N,V)<0.)N=-N;
  vec3 L=normalize(vec3(.45,.75,.65)); float d=dot(N,L)*.5+.5; float f=pow(1.-max(dot(N,V),0.),2.2);
  vec3 H=normalize(L+V); float s=pow(max(dot(N,H),0.),38.), s2=pow(max(dot(N,H),0.),9.);
  vec3 c=mix(silkDark,silk,smoothstep(.22,.78,d)); c=mix(c,silkLight,s2*.42+s*.5); c+=silkLight*f*.16;
   c=mix(c,silkDark,uRoot*smoothstep(.2,.0,vS.x));
  float e=smoothstep(.985,.965,abs(vS.y)); c=mix(silkLight*.9,c,e);
  gl_FragColor=vec4(c,1.); }`;

const GIRL_V = `varying vec2 q; uniform float uPad; void main(){ q=(uv-.5)*(1.+2.*uPad)+.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const GIRL_F = `precision highp float; varying vec2 q; uniform sampler2D map; uniform float uT,uGust,uReveal,uSplit,uFlat,uWind; uniform vec2 uHead;
uniform vec3 silk,silkDark,silkLight,glow,tint;
${NOISE}
vec2 cuv(vec2 p){return vec2(p.x,1./3.+clamp(p.y,.002,.998)*2./3.);}
float al(vec2 p){return texture2D(map,vec2(clamp(p.x,.003,.997)*.5,clamp(p.y,.004,.996)/3.)).r*step(0.,p.x)*step(p.x,1.)*step(0.,p.y)*step(p.y,1.);}
float ax(vec2 p){return texture2D(map,vec2(.5+clamp(p.x,.003,.997)*.5,clamp(p.y,.004,.996)/3.)).r;}
void main(){
  float up=smoothstep(uSplit,uSplit+.03,q.y);
  float w=ax(q)*up; vec2 r=q-uHead; float side=sign(r.x);
  float wave=sin(q.y*26.+uT*3.1+r.x*9.)*.55+sin(q.y*47.+uT*4.7-r.x*16.)*.28+sin(uT*1.7+q.y*9.)*.4;
  vec2 d=vec2(-(.55+.75*uGust)-wave*(.75+.5*uGust),.55*wave+.35*uGust)*w*.0155*uWind;
  vec2 s=q-d;
  float a=smoothstep(.12,.88,al(s)); vec3 c=texture2D(map,cuv(s)).rgb;
  float y=ax(s)*(1.-smoothstep(uSplit-.03,uSplit,s.y));
  float l=dot(c,vec3(.36,.5,.14));
  vec3 yc=mix(silkDark*.62,silk,smoothstep(.02,.23,l)); yc=mix(yc,silkLight,smoothstep(.24,.5,l)*.6);
  yc*=.9+.16*smoothstep(0.,.4,s.y);
  c=mix(c,yc,y); c*=tint;
  float rim=a-al(s+vec2(.007,.009)); c+=glow*max(rim,0.)*.38;
  float e=length((q-vec2(.5,.22))*vec2(.84,1.)); a*=smoothstep(uReveal,uReveal-.34,e);
  if(a<.004) discard; gl_FragColor=vec4(c,a);
}`;

// One long satin ribbon wound round a sphere. Position, folds and normals are all computed on the GPU.
const TURNS = 11, HALF = 0.33;
const WIND_V = `
uniform float uP,uT,uWide,uDrop; varying vec3 vN,vP,vT; varying vec3 vS;
const float TURNS=${TURNS}.;
vec3 S(float s,float v,float amp){
  float k=s*TURNS, a=k*.71+.55*sin(k*.43), b=.98*sin(k*.57+.4);
  vec3 ax=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b)); vec3 e1=normalize(cross(ax,vec3(0.,1.,0.))),e2=cross(ax,e1); float th=k*6.28318;
  vec3 d=e1*cos(th)+e2*sin(th); float w=${HALF}*uWide*(1.+.1*sin(k*2.3))*smoothstep(0.,.02,uP-s+.0005);
  float r=.935+.065*s-uDrop;
  float fold=sin(v*4.6+k*3.1)*.5+sin(v*8.3-k*5.3+1.)*.32+sin(v*13.+k*9.)*.13;
  r+=amp*(.55*(1.-v*v)+fold*(1.-.5*v*v));
  return normalize(d+ax*(v*w+.02*sin(k*7.)))*r;
}
void main(){ float s=min(uv.x,uP),v=uv.y*2.-1.; vec3 p=S(s,v,.0009); float h=.0009; vec3 du=S(s+h,v,.03)-S(s-h,v,.03),dv=S(s,v+.04,.03)-S(s,v-.04,.03);
  vec3 n=normalize(cross(dv,du)); n*=sign(dot(n,p)+1e-5); vN=normalize(normalMatrix*n); vT=normalize(normalMatrix*du); vS=vec3(uv.x,v,s*TURNS);
  vec4 m=modelViewMatrix*vec4(p,1.); vP=m.xyz; gl_Position=projectionMatrix*m; }`;
const WIND_F = `precision highp float; varying vec3 vN,vP,vT; varying vec3 vS; uniform vec3 silk,silkDark,silkLight; uniform float uP,uFade;
${NOISE}
void main(){ if(vS.x>uP) discard; vec3 N=normalize(vN),V=normalize(-vP),T=normalize(vT),L=normalize(vec3(.45,.78,.62)),H=normalize(L+V);
  // fabric: fine weave and soft wrinkles, faded out before they could shimmer
  vec2 g=vec2(vS.z*64.,vS.y*46.); float fw=max(fwidth(g.x),fwidth(g.y)); float wv=(sin(g.x*6.283)*sin(g.y*6.283))*(1.-smoothstep(.18,.5,fw));
  float wr=vn(vec2(vS.z*9.,vS.y*3.2))-.5; N=normalize(N+T*wr*.30+cross(N,T)*wv*.05);
  float d=dot(N,L)*.5+.5; float th=dot(T,H); float an=pow(max(1.-th*th,0.),26.)*smoothstep(.1,.7,d); float s=pow(max(dot(N,H),0.),44.),f=pow(1.-max(dot(N,V),0.),2.6);
  vec3 c=mix(silkDark,silk,smoothstep(.16,.70,d)); c=mix(c,silkLight,an*.46+s*.5+.16*smoothstep(.72,1.,d)); c+=silkLight*f*.16; c*=1.+wv*.05;
  float e=abs(vS.y); c*=1.-.30*smoothstep(.72,1.,e); c=mix(c,silkLight*.96,smoothstep(.955,.975,e)*(1.-smoothstep(.985,1.,e))*.45*d);   // rolled hem
  float depth=clamp((uP-vS.x)*${TURNS}./5.,0.,1.); c*=mix(1.,.72,depth*depth);                                             // deeper layers sit in shade
  c*=mix(.66,1.,smoothstep(-1.,-.05,N.y));                                                                              // shade from below
  gl_FragColor=vec4(c,uFade); }`;
const WSH_F = `precision highp float; varying vec3 vN,vP,vT; varying vec3 vS; uniform vec3 silkDark; uniform float uP,uFade;
void main(){ if(vS.x>uP) discard; float e=abs(vS.y); float a=smoothstep(1.,.62,e)*.62*uFade; gl_FragColor=vec4(silkDark*.28,a); }`;

const PET_V = `attribute vec4 seed; uniform float uT,uAsp,uOn; varying float vS; varying vec2 vUv; varying float vD;
mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1,0,0,0,c,s,0,-s,c);} mat3 rz(float a){float s=sin(a),c=cos(a);return mat3(c,s,0,-s,c,0,0,0,1);}
void main(){vUv=uv;vS=seed.w; float sp=.09+.12*seed.z; float k=fract(seed.x-uT*sp*.55); float W=uAsp+.3;
 vec3 c=vec3(mix(-W,W,k),mix(-1.05,1.1,fract(seed.y+(1.-k)*-.35))+.09*sin(uT*1.1+seed.x*40.),mix(-.7,.75,seed.z));
 float s=mix(.012,.028,seed.w)*uOn; vec3 p=position; p.z+=.35*(p.x*p.x-p.y*p.y); 
 p=rz(uT*(.6+seed.w)+seed.x*30.)*rx(uT*(1.3+seed.z)+seed.y*20.)*(p*vec3(1.,.66,1.)*s); vD=p.z/s; gl_Position=projectionMatrix*modelViewMatrix*vec4(c+p,1.);}`;
const PET_F = `precision highp float;varying vec2 vUv;varying float vS,vD;uniform vec3 petal,silkLight,silk;void main(){vec2 p=vUv*2.-1.;float r=length(vec2(p.x,p.y*(1.05+.35*p.x)));if(r>.96)discard;
 vec3 c=mix(petal,silkLight,vS*.6);c=mix(silk,c,.55+.45*smoothstep(-.6,.6,vD));gl_FragColor=vec4(c,smoothstep(.96,.8,r));}`;

/* ---------- scene ---------- */
const COLS = ['top', 'mid', 'low', 'sea', 'glow', 'cloud', 'silk', 'silkDark', 'silkLight', 'petal', 'tint'];

export function createScene(canvas, opt) {
  // opt: { variant:'hero'|'end', video, poster, frame:[w,h], split, head:[[x,y]...], fps, loopFrames, reduced }
  const renderer = new WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 1.75, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const scene = new Scene(), cam = new PerspectiveCamera(30, 1, 0.1, 20), Z = 1 / Math.tan((15 * Math.PI) / 180);
  cam.position.z = Z;
  const U = { uT: { value: 0 }, uAsp: { value: 1 }, uGust: { value: 0.4 }, uStars: { value: 0 } };
  COLS.forEach((k) => (U[k] = { value: new Color() }));
  const cU = (...k) => Object.fromEntries(k.map((n) => [n, U[n]]));
  const raw = (hex) => new Color().setStyle(hex, NoColorSpace);
  const hero = opt.variant === 'hero';

  const sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: UVV, fragmentShader: SKY_F, depthWrite: false, depthTest: false,
    uniforms: { ...cU('uT', 'uAsp', 'uStars', 'top', 'mid', 'low', 'sea', 'glow', 'cloud'), uWipe: { value: hero ? 0 : 9 }, uBall: { value: new Vector4(0.5, 0.5, 0.2, 1) }, uHor: { value: 0.15 }, uSoft: { value: 0 },
      uC: { value: new Vector2(0.5, 0.5) }, uSun: { value: new Vector2(0.8, 0.3) }, uVeil: { value: new Color() } } }));
  sky.frustumCulled = false; const skyScene = new Scene(); skyScene.add(sky);
  const skyRT = new WebGLRenderTarget(4, 4, { depthBuffer: false }); skyRT.texture.colorSpace = NoColorSpace;   // clouds and sea are soft, so they render small and scale up
  const back = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: UVV, fragmentShader: BLIT_F, depthWrite: false, depthTest: false, uniforms: { map: { value: skyRT.texture }, uT: U.uT } }));
  back.frustumCulled = false; back.renderOrder = -10; scene.add(back);

  const mkSilk = (seed, order) => {
    const m = new Mesh(new PlaneGeometry(1, 1, 240, 44), new ShaderMaterial({ vertexShader: SILK_V, fragmentShader: SILK_F, side: DoubleSide,
      uniforms: { ...cU('uT', 'uGust', 'silk', 'silkDark', 'silkLight', 'glow'), uW: { value: 0.5 }, uGrow: { value: hero ? 0 : 1.2 }, uAmp: { value: 0.1 }, uSeed: { value: seed }, uW0: { value: 0.07 }, uSide: { value: new Vector4(0, 0, 0, 0) }, uRoot: { value: 0.35 },
        A: { value: new Vector3() }, B: { value: new Vector3() }, C: { value: new Vector3() }, D: { value: new Vector3() } } }));
    m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m;
  };
  const silk = mkSilk(0, 1), tail = mkSilk(4.3, 1);

  const pad = 0.05;
  const girl = new Mesh(new PlaneGeometry(1 + 2 * pad, 1 + 2 * pad), new ShaderMaterial({ vertexShader: GIRL_V, fragmentShader: GIRL_F, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { ...cU('uT', 'uGust', 'silk', 'silkDark', 'silkLight', 'glow', 'tint'), map: { value: null }, uPad: { value: pad }, uSplit: { value: opt.split }, uHead: { value: new Vector2(0.4, 0.8) },
      uReveal: { value: hero ? 0 : 2 }, uFlat: { value: 0 }, uWind: { value: opt.reduced ? 0 : 1 } } }));
  girl.renderOrder = 5; girl.visible = false; scene.add(girl);

  /* petals */
  const pg = new InstancedBufferGeometry().copy(new PlaneGeometry(2, 2, 4, 4)); const PN = hero ? 34 : 18; const sd = new Float32Array(PN * 4);
  let rnd = 7; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < PN * 4; i++) sd[i] = R();
  pg.setAttribute('seed', new InstancedBufferAttribute(sd, 4)); pg.instanceCount = PN;
  const petals = new Mesh(pg, new ShaderMaterial({ vertexShader: PET_V, fragmentShader: PET_F, transparent: true, side: DoubleSide, depthTest: false,
    uniforms: { ...cU('uT', 'uAsp', 'petal', 'silkLight', 'silk'), uOn: { value: hero ? 0 : 1 } } }));
  petals.frustumCulled = false; petals.renderOrder = 4; scene.add(petals);

  const D0 = new Vector3(0.34, 0.8, 0.5).normalize(), T0 = new Vector3(1, 0.1, 0.12); T0.addScaledVector(D0, -T0.dot(D0)).normalize(); const X0 = new Vector3().crossVectors(D0, T0);
  /* satin ball for the intro */
  let ball = null, lead = null;
  if (hero) {
    ball = new Group(); const spin = new Group(); ball.add(spin); spin.matrixAutoUpdate = false;
    const wu = { ...cU('silk', 'silkDark', 'silkLight', 'uT'), uP: { value: 0.42 }, uFade: { value: 1 }, uWide: { value: 1 }, uDrop: { value: 0 } };
    const strip = new PlaneGeometry(1, 1, 1500, 12);
    const band = new Mesh(strip, new ShaderMaterial({ vertexShader: WIND_V, fragmentShader: WIND_F, side: DoubleSide, transparent: true, uniforms: wu }));
    const shade = new Mesh(strip, new ShaderMaterial({ vertexShader: WIND_V, fragmentShader: WSH_F, side: DoubleSide, transparent: true, depthWrite: false, uniforms: { ...wu, uWide: { value: 1.34 }, uDrop: { value: 0.0026 } } }));
    const core = new Mesh(new SphereGeometry(0.69, 48, 32), new ShaderMaterial({ transparent: true, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 silkDark;uniform float uFade;void main(){gl_FragColor=vec4(silkDark*.8,uFade);}', uniforms: wu }));
    [core, band, shade].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 8 + i; spin.add(m); });
    lead = mkSilk(2.1, 11); lead.material.uniforms.uW0.value = 1; lead.material.uniforms.uGrow.value = 1.2; lead.material.uniforms.uAmp.value = 0.05; lead.material.uniforms.uRoot.value = 0; lead.material.uniforms.uSide.value.set(X0.x, X0.y, X0.z, 1); scene.add(ball);
    Object.assign(ball.userData, { spin, band, shade, core, wu, wind: 0, pull: 0 });
  }
  /* orientation that keeps the point being wound at one fixed place, so the ball rolls the ribbon in */
  const _a = new Vector3(), _e1 = new Vector3(), _e2 = new Vector3(), _d = new Vector3(), _t = new Vector3(), _m = new Matrix4(), _w = new Matrix4().makeBasis(D0, T0, X0);
  function orient(s, m) {
    const k = s * TURNS, a = k * 0.71 + 0.55 * Math.sin(k * 0.43), b = 0.98 * Math.sin(k * 0.57 + 0.4), th = k * 6.28318;
    _a.set(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)); _e1.set(0, 1, 0); _e1.crossVectors(_a, _e1).normalize(); _e2.crossVectors(_a, _e1);
    _d.copy(_e1).multiplyScalar(Math.cos(th)).addScaledVector(_e2, Math.sin(th)); _t.copy(_e1).multiplyScalar(-Math.sin(th)).addScaledVector(_e2, Math.cos(th));
    return m.copy(_w).multiply(_m.makeBasis(_d, _t, _a).transpose());
  }

  /* layout, in world units where the visible height is 2 */
  const L = { asp: 1, x: 0, y: 0, w: 1, h: 1, ball: new Vector3(), br: 0.4 };
  const st = { squash: 0, rise: hero ? 1 : 0, scroll: 0, mx: 0, my: 0, tx: 0, ty: 0, intro: hero ? 0 : 1 };
  function layout() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; L.asp = w / h; U.uAsp.value = L.asp;
    cam.aspect = L.asp; cam.updateProjectionMatrix(); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); skyRT.setSize(Math.max(2, Math.round(w * 0.6)), Math.max(2, Math.round(h * 0.6)));
    const fa = opt.frame[0] / opt.frame[1], narrow = L.asp < 0.85; let H, x, bottom;
    if (hero) {
      if (narrow) { H = Math.min((2 * L.asp * 1.16) / fa, 1.5); x = L.asp * 0.04; bottom = -0.66; }
      else { H = Math.min(1.88, (2 * L.asp * 0.8) / fa); x = L.asp * 0.045; bottom = -1.09; }
    } else if (narrow) { H = Math.min((2 * L.asp * 0.98) / fa, 1.05); x = 0; bottom = -0.97; }
    else { H = Math.min(1.62, (L.asp * 1.0) / fa); x = L.asp * 0.45; bottom = -0.95; }
    L.h = H; L.w = H * fa; L.x = x; L.y = bottom + H / 2;
    const [bx, by, br] = opt.ball; L.ball.set(L.x + (bx - 0.5) * L.w, L.y + (0.5 - by) * L.h, 0); L.br = br * L.w;
    sky.material.uniforms.uC.value.set((L.ball.x / L.asp + 1) / 2, (L.ball.y + 1) / 2);
    sky.material.uniforms.uHor.value = narrow && hero ? 0.33 : 0.145;
    const s = silk.material.uniforms, t = tail.material.uniforms, a = L.asp, b = L.ball;
    s.A.value.set(b.x - L.br * 0.55, b.y + L.br * 0.3, -0.25); s.B.value.set(b.x - L.br * 1.6, b.y + L.br * 1.5, -0.35);
    if (narrow) { s.C.value.set(-a * 0.7, b.y + 0.5, -0.4); s.D.value.set(-a * 1.7, b.y - 0.35, -0.2); s.uW.value = 0.3; s.uAmp.value = 0.06; }
    else { s.C.value.set(-a * 0.52, -0.05, -0.45); s.D.value.set(-a * 1.22, -0.95, 0.05); s.uW.value = hero ? 0.56 : 0.42; s.uAmp.value = 0.1; }
    if (!hero) { s.B.value.set(b.x - L.br * 1.5, b.y + L.br * 0.75, -0.35); s.C.value.y = narrow ? b.y + 0.25 : -0.62; s.D.value.y = narrow ? -0.7 : -0.8; s.uW.value = narrow ? 0.2 : 0.27; s.uAmp.value = 0.07; }
    t.A.value.set(b.x + L.br * 0.5, b.y + L.br * 0.1, -0.3); t.B.value.set(b.x + L.br * 1.7, b.y + L.br * 0.9, -0.5);
    t.C.value.set(a * 0.8, b.y - 0.35, -0.4); t.D.value.set(a * 1.35, b.y + (hero ? 0.5 : 0.35), -0.7); t.uW.value = narrow ? 0.07 : 0.13; t.uAmp.value = 0.05;
    girl.scale.set(L.w, L.h, 1); sA.copy(s.A.value); tA.copy(t.A.value); placeBall();
  }
  const sA = new Vector3(), tA = new Vector3();
  function placeBall() {
    if (!ball) return; const k = st.intro, u = ball.userData, grow = 0.62 + 0.38 * u.wind, r0 = Math.min(0.46, L.asp * 0.56) * grow, r = r0 + (L.br * 1.0 - r0) * k, q = st.squash;
    ball.position.set(L.ball.x * k, 0.05 + (L.ball.y - 0.05) * k + Math.sin(k * Math.PI) * 0.1, 0.02); ball.scale.set(r * (1 + q * 0.5), r * (1 - 0.38 * k - q), r * (1 - 0.35 * k));
    const b = sky.material.uniforms.uBall.value; b.set((ball.position.x / L.asp + 1) / 2, (ball.position.y + 1) / 2, r / 2, 1 - k);
  }

  /* first frame as a still so she can appear at once; the film takes over on the same frame */
  let vtex = null, live = false; const v = opt.video, gm = girl.material.uniforms.map;
  const show = () => { if (!girl.visible) { girl.visible = true; } };
  const ready = opt.poster ? new Promise((ok) => { const im = new Image(); im.onload = async () => { try { await im.decode(); } catch (e) {} const t = new Texture(im); t.colorSpace = NoColorSpace; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; renderer.initTexture(t); gm.value = t; show(); ok(); }; im.onerror = ok; im.src = opt.poster; }) : Promise.resolve();
  function film() {
    if (!v || live || (opt.reduced && opt.poster)) return; const go = () => {
      if (live || v.readyState < 2) return; live = true; vtex = new VideoTexture(v); vtex.colorSpace = NoColorSpace; vtex.minFilter = vtex.magFilter = LinearFilter; vtex.generateMipmaps = false;
      const swap = () => { const old = gm.value; gm.value = vtex; show(); if (old) setTimeout(() => old.dispose(), 500); };
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => swap()); else swap();
      if (on && !opt.reduced) v.play().catch(() => {}); else { vtex.needsUpdate = true; swap(); }
    };
    ['loadeddata', 'canplay', 'canplaythrough'].forEach((e) => v.addEventListener(e, go)); go();
  }

  function setPalette(id, dur = 1.1) {
    const p = PALETTES[id]; COLS.forEach((k) => { const c = raw(p[k]); if (dur) gsap.to(U[k].value, { r: c.r, g: c.g, b: c.b, duration: dur, ease: 'power2.inOut' }); else U[k].value.copy(c); });
    gsap.to(U.uStars, { value: p.stars, duration: dur || 0.01 });
    const veil = raw(p.low).lerp(raw(p.silkLight), 0.45); if (id === 'night') veil.copy(raw('#141d42')); sky.material.uniforms.uVeil.value.copy(veil);
  }

  /* frame loop: draws on every refresh up to ~75Hz, every second one on faster screens; resolution eases down if the GPU can't hold it */
  const full = Math.min(window.devicePixelRatio || 1, 2); let dpr = full; try { dpr = Math.min(full, +sessionStorage.getItem('dpr') || full); } catch (e) {}
  let on = false, raf = 0, last = 0, prev = 0, slow = 0, n = 0, acc = 0, hz = 16.7, tick = 0; const minDpr = Math.min(full, 0.9); const stats = { avg: 0, worst: 0, frames: 0 };
  function frame(now) {
    raf = requestAnimationFrame(frame); const step = now - prev; prev = now; if (step > 3 && step < 30) hz += (step - hz) * 0.06;
    if (hz < 11.5 && ++tick % 2) return; const gap = now - last; last = now; const dt = Math.min(gap / 1000, 1 / 24);
    if (gap < 200) { stats.frames++; stats.worst = Math.max(stats.worst, gap); stats.avg += (gap - stats.avg) * 0.05; acc += gap; if (++n === 24) { const avg = acc / n; acc = n = 0; slow = avg > 19 ? slow + 1 : 0; if (slow >= 2 && dpr > minDpr) { dpr = Math.max(minDpr, dpr * 0.8); slow = 0; try { sessionStorage.setItem('dpr', dpr); } catch (e) {} layout(); } } }
    render(dt);
  }
  function render(dt) {
    const t = (U.uT.value += opt.reduced ? 0 : dt);
    U.uGust.value = 0.5 + 0.32 * Math.sin(t * 0.63) + 0.2 * Math.sin(t * 1.37 + 1);
    st.mx += (st.tx - st.mx) * Math.min(1, dt * 3.5); st.my += (st.ty - st.my) * Math.min(1, dt * 3.5);
    cam.position.set(st.mx * 0.07, -st.my * 0.045, Z - st.scroll * 0.35 - (1 - st.intro) * 0.28); cam.lookAt(st.mx * 0.015, -st.my * 0.01, 0);
    const rs = st.rise; girl.position.set(L.x, L.y - st.scroll * 0.06 - rs * 0.035 + (opt.reduced ? 0 : Math.sin(t * 0.8) * 0.004), 0.02); girl.rotation.z = opt.reduced ? 0 : Math.sin(t * 0.55) * 0.004;
    if (live && v && opt.head.length) { const f = Math.round(v.currentTime * 60) % (2 * opt.head.length - 2), h = opt.head[f < opt.head.length ? f : 2 * opt.head.length - 2 - f]; if (h) girl.material.uniforms.uHead.value.set(h[0], 1 - h[1]); }
    if (ball && ball.visible) {
      const d = ball.userData, p = 0.42 + 0.58 * d.wind; d.wu.uP.value = p; d.core.scale.setScalar(0.925 / 0.69); placeBall(); orient(p - 0.0085, d.spin.matrix); d.spin.matrixWorldNeedsUpdate = true; ball.updateMatrixWorld(true);
      if (lead) {
        const e = d.pull, u = lead.material.uniforms, r = (0.935 + 0.065 * p) * 0.985; lead.visible = e < 0.995; _d.copy(D0).multiplyScalar(r).applyMatrix4(ball.matrixWorld); _t.copy(T0).multiply(ball.scale).normalize(); _d.addScaledVector(_t, -0.1 * ball.scale.x);
        u.A.value.copy(_d); u.B.value.copy(_d).addScaledVector(_t, 0.62 * (1 - e * 0.8)); const ex = L.asp * 1.28, ey = 1.0;
        u.C.value.set(L.asp * 0.72 + (_d.x - L.asp * 0.72) * e, 0.28 + (_d.y - 0.28) * e, -0.5 * (1 - e)); u.D.value.set(ex + (_d.x - ex) * e, ey + (_d.y - ey) * e, -0.7 * (1 - e)); u.uW.value = 0.33 * r * ball.scale.x * (1 - e * 0.35); u.uSide.value.w = 1 / (r * ball.scale.x); u.uAmp.value = 0.055 * (1 - e);
      }
      const o = 1 - st.intro; silk.material.uniforms.A.value.copy(sA).add(ball.position).sub(L.ball); tail.material.uniforms.A.value.copy(tA).add(ball.position).sub(L.ball); if (o < 0.001) { silk.material.uniforms.A.value.copy(sA); tail.material.uniforms.A.value.copy(tA); }
    }
    silk.visible = silk.material.uniforms.uGrow.value > 0.01; tail.visible = tail.material.uniforms.uGrow.value > 0.01; petals.visible = petals.material.uniforms.uOn.value > 0.001; girl.visible = !!gm.value && girl.material.uniforms.uReveal.value > 0.001;
    renderer.setRenderTarget(skyRT); renderer.render(skyScene, cam); renderer.setRenderTarget(null); renderer.render(scene, cam);
  }
  /* build every shader and upload textures before anything moves */
  async function warm() { const all = [silk, tail, petals, girl, lead].filter(Boolean), was = all.map((m) => m.visible); all.forEach((m) => (m.visible = true)); try { await renderer.compileAsync(scene, cam); await renderer.compileAsync(skyScene, cam); } catch (e) {} all.forEach((m, i) => (m.visible = was[i])); await ready; }
  const api = {
    warm, film, stats, U, st, L, silk, tail, girl, petals, sky, ball, layout, setPalette, render,
    get dpr() { return dpr; }, renderer,
    play() { if (!on) { on = true; last = prev = performance.now(); raf = requestAnimationFrame(frame); live && !opt.reduced && v.play().catch(() => {}); } },
    pause() { if (on) { on = false; cancelAnimationFrame(raf); v && v.pause(); } },
    dropBall() { if (ball) { const d = ball.userData; scene.remove(ball, lead); d.band.geometry.dispose(); [d.band, d.shade, d.core, lead].forEach((m) => m.material.dispose()); silk.material.uniforms.A.value.copy(sA); tail.material.uniforms.A.value.copy(tA); ball = lead = null; } },
  };
  new ResizeObserver(() => { layout(); if (!on) render(0); }).observe(canvas);
  return api;
}
