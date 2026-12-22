import { SCENE_HEAD, STICK } from './scenes'

/** Every picture effect. Each look bends the same way to the same sounds. */

export const VERT = `#version 300 es
out vec2 uv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv = p; gl_Position = vec4(p*2.-1.,0.,1.); }`

export const HEAD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 uRes; uniform float uTime;
uniform float uKick,uSnare,uHat,uBass,uMid,uHigh,uTension,uChaos,uBlast,uFlash,uAmount;
uniform float uKickSeed,uSnareSeed,uHatSeed;
uniform vec3 uAccent; uniform int uVariant;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
vec2 mirrorUv(vec2 p){ return 1.-abs(mod(p,2.)-1.); }
`

/** Shared by all looks: bass bends, snare slices. The kick moves the scene itself. */
const REACT = `
vec2 react(vec2 p){
  float b = uBass*uBass*uAmount;
  p.x += sin(p.y*5.+uTime*2.3)*b*.028;
  p.y += sin(p.x*7.-uTime*1.7)*b*.02;
  float row = floor(p.y*mix(5.,22.,h1(uSnareSeed)));
  float on = step(1.-(.25+.5*uChaos)*uSnare*uAmount, h2(vec2(row,uSnareSeed)));
  p.x += on*(h2(vec2(row+9.,uSnareSeed))-.5)*.6*uSnare;
  return p;
}
`

/**
 * Camera in: cropped to fill, lifted for dark rooms, with the person's outline
 * in alpha. The outline is small and soft, so it snaps to edges in the picture.
 */
export const INGEST = HEAD + `
uniform sampler2D uCam,uMask; uniform vec2 uCamFit; uniform float uCamGain,uHasMask;
vec3 lift(vec3 c,float g){ c*=g; c=c/(1.+max(luma(c)-.75,0.)); return clamp((c-.5)*1.12+.5,0.,1.); }
void main(){
  vec2 p=(uv-.5)*uCamFit+.5; vec3 c=texture(uCam,p).rgb; float a=0.;
  if(uHasMask>.5){ float sum=0.; vec2 e=1./vec2(256.,144.);
    for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 q=p+vec2(x,y)*e; vec3 d=texture(uCam,q).rgb-c;
      float w=exp(-dot(d,d)*60.-float(x*x+y*y)*.18); a+=w*texture(uMask,vec2(q.x,1.-q.y)).r; sum+=w; }
    a/=sum; }
  o=vec4(lift(c,uCamGain),a);
}`

/** Builds the scene, and tears from the previous picture when it changes. */
export const sceneShader = (code: string) => HEAD + SCENE_HEAD + code + `
uniform sampler2D uOld; uniform float uCut;
void main(){
  vec4 c=scene(moved(uv));
  if(uCut>.001){ vec2 cell=floor(uv*vec2(14.,9.)); float r=h2(cell+uSnareSeed);
    float near=step(abs(r-uCut),.16); vec2 q=uv+vec2(near*(h2(cell+3.)-.5)*.3,0.);
    c=mix(c,vec4(texture(uOld,clamp(q,0.,1.)).rgb,0.),step(r,uCut)); }
  o=clamp(c,0.,1.);
}`

export const STICKERS = HEAD + SCENE_HEAD + STICK

export const SHRINK = HEAD + `
uniform sampler2D uTex;
void main(){ float s=0.; for(int y=0;y<4;y++) for(int x=0;x<4;x++)
  s+=luma(texture(uTex,uv+(vec2(x,y)-1.5)/4./uRes).rgb); o=vec4(vec3(s/16.),1.); }`

/** Which way things are moving, from two small frames. */
export const FLOW = HEAD + `
uniform sampler2D uNow,uBefore,uLast; uniform float uFresh;
void main(){
  vec2 e=1./uRes; vec2 last=texture(uLast,uv).rg*2.-1.;
  vec2 f=vec2(0.);
  if(uFresh>.5){
    vec2 g=vec2(0.); float d=0., gg=0.; vec2 gd=vec2(0.);
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=uv+vec2(x,y)*e;
      vec2 k=vec2(texture(uNow,q+vec2(e.x,0)).r-texture(uNow,q-vec2(e.x,0)).r,
                  texture(uNow,q+vec2(0,e.y)).r-texture(uNow,q-vec2(0,e.y)).r)*.5;
      d=texture(uNow,q).r-texture(uBefore,q).r; gd+=k*d; gg+=dot(k,k); }
    f=clamp(-gd/(gg+.004)/3.,-1.,1.);
    f=mix(last,f,.55);
  } else f=last*.97;
  if(length(f)<.02) f=vec2(0.);
  o=vec4(f*.5+.5,0.,1.);
}`

/** Datamosh: the old picture keeps getting pushed by the new movement. */
export const MOSH = HEAD + `
uniform sampler2D uSrc,uPrev,uFlow; uniform float uMosh;
void main(){
  vec2 n=vec2(40.,22.); vec2 cell=floor(uv*n); vec2 c=(cell+.5)/n;
  vec2 f=texture(uFlow,c).rg*2.-1.;
  f+=vec2(sin(c.y*9.+uTime),-1.)*uBass*uBass*.14*uMosh;
  vec3 prev=texture(uPrev,clamp(uv-f*.03,0.,1.)).rgb;
  vec3 now=texture(uSrc,uv).rgb;
  // Each kick refreshes a different set of blocks, like a keyframe landing.
  float refresh=step(h2(cell+uKickSeed),.12+uKick*.5);
  float moving=smoothstep(.03,.22,length(f));
  float keep=uMosh*mix(.25,1.,moving)*(1.-refresh*.85);
  o=vec4(mix(now,prev,clamp(keep,0.,.97)),1.);
}`

export const DIGITAL = HEAD + REACT + `
uniform sampler2D uTex;
vec3 get(vec2 p){ return texture(uTex,mirrorUv(p)).rgb; }
void main(){
  vec2 p=react(uv); vec3 c;
  float split=(.003+.035*uSnare+.012*uKick)*uAmount;
  if(uVariant==0){
    // Broken blocks
    vec2 g=vec2(16.,9.)*(1.+floor(h1(uKickSeed)*3.)); vec2 id=floor(p*g);
    float hit=step(1.-(.06+.4*uChaos)*(.25+uKick)*uAmount,h2(id+uKickSeed));
    p+=hit*(vec2(h2(id+1.+uKickSeed),h2(id+2.+uKickSeed))-.5)*.34;
    c=vec3(get(p+vec2(split,0.)).r,get(p).g,get(p-vec2(split,0.)).b);
    float bad=step(.72,h2(id+7.+uKickSeed))*hit;
    c=mix(c,floor(c.gbr*4.+.5)/4.,bad);
  } else if(uVariant==1){
    // Pixel sorting: bright runs drip along the column, further on louder bass
    float len=(.05+.5*uBass*uAmount+.3*uKick*uAmount)*(.4+.6*h2(vec2(floor(p.x*uRes.x/3.),4.)));
    float cut=mix(.62,.34,clamp(uChaos+uKick*.4,0.,1.));
    vec3 best=get(p); float bl=luma(best); bool run=bl>cut;
    for(int i=1;i<=30;i++){ if(!run) break; vec3 s=get(p+vec2(0.,len*float(i)/30.)); float l=luma(s);
      if(l<cut) break; if(l>bl){ bl=l; best=s; } }
    vec3 side=get(p+vec2(split,0.));
    c=vec3(max(best.r,side.r*.9),best.g,best.b);
  } else {
    // Low-bitrate: every block picks its own resolution
    vec2 id=floor(p*vec2(16.,9.)); float k=h2(id+uSnareSeed);
    float size=mix(1.,mix(40.,8.,k),step(.45,k+uChaos*.45+uKick*.3)*step(.02,uAmount));
    vec2 q=size>1.?(floor(p*uRes/size)+.5)*size/uRes:p;
    vec3 a=get(q); float y=luma(a);
    vec3 drift=get(q+vec2(split*3.,0.));
    c=mix(a,vec3(y)+(drift-luma(drift))*1.8,size>1.?.8:.2);
  }
  float y=luma(c); c=mix(vec3(y),c,1.35);
  c+=(h2(vec2(floor(uv.y*uRes.y/2.),uHatSeed))-.5)*.35*uHat*uAmount;
  o=vec4(clamp(c,0.,1.),1.);
}`

export const ANALOG = HEAD + REACT + `
uniform sampler2D uTex;
vec3 get(vec2 p){ return texture(uTex,mirrorUv(p)).rgb; }
vec3 yiq(vec3 c){ return vec3(luma(c),dot(c,vec3(.596,-.274,-.322)),dot(c,vec3(.211,-.523,.312))); }
vec3 rgb(vec3 y){ return vec3(y.x+.956*y.y+.621*y.z,y.x-.272*y.y-.647*y.z,y.x-1.106*y.y+1.703*y.z); }
void main(){
  bool crt=uVariant==1; vec2 s=uv;
  if(crt){ vec2 d=s-.5; s=d*(1.+dot(d,d)*.28)+.5; }
  vec2 p=react(s);
  // The picture loses vertical hold on snares
  p.y+=uSnare*uSnare*uAmount*(.1+.5*uChaos)*(h1(uSnareSeed)-.5);
  float line=floor(s.y*240.);
  p.x+=(noise(vec2(line*.12,uTime*9.))-.5)*(.006+.05*uSnare*uAmount+.02*uBass*uAmount);
  float band=fract(s.y*.8+uTime*.13), tear=smoothstep(.9,.95,band)*(.3+uKick)*uAmount;
  p.x+=tear*(noise(vec2(line*.7,uTime*30.))-.35)*.22;
  float foot=smoothstep(.045,.0,s.y); p.x+=foot*(.06+.2*uKick)*noise(vec2(line,uTime*20.));
  float y=0.; vec2 iq=vec2(0.); float bleed=(crt?.004:.011)+.03*uSnare*uAmount;
  y=luma(get(p))*1.6-luma(get(p-vec2(.004,0.)))*.3-luma(get(p+vec2(.004,0.)))*.3;
  for(int i=0;i<8;i++) iq+=yiq(get(p-vec2(bleed*(float(i)/3.5-.4),0.))).yz;
  vec3 c=rgb(vec3(y,iq/8.*(1.5+uBass*uAmount)));
  float speck=h2(vec2(floor(s.x*90.+h2(vec2(line,uHatSeed))*40.),line+floor(uTime*30.)));
  c+=step(1.-.002-.018*uHat*uAmount-tear*.22-foot*.3,speck)*.7;
  c+=(h2(uv*uRes+fract(uTime)*91.)-.5)*(.09+.16*uHat*uAmount);
  if(crt){
    float beam=.5+.5*cos(s.y*uRes.y*2.0944); c*=mix(1.,beam*1.35+.3,.65);
    float m=mod(floor(uv.x*uRes.x),3.); c*=mix(vec3(1.),vec3(m==0.?1.6:.7,m==1.?1.6:.7,m==2.?1.6:.7),.55);
    vec3 glow=vec3(0.); for(int i=0;i<6;i++){ float a=float(i)*1.047; glow+=get(p+vec2(cos(a),sin(a))*.012); }
    c+=glow/6.*(.18+.35*uKick*uAmount);
    vec2 e=smoothstep(vec2(0.),vec2(.02),s)*smoothstep(vec2(0.),vec2(.02),1.-s); c*=e.x*e.y;
  } else c*=.92+.08*sin(s.y*uRes.y*1.5708);
  c=mix(c,c*vec3(1.05,.97,1.06)+vec3(.02,.0,.035),.8);
  o=vec4(clamp(c,0.,1.),1.);
}`

export const DATA = HEAD + REACT + `
uniform sampler2D uTex,uGlyphs; uniform float uGlyphCount;
vec3 get(vec2 p){ return texture(uTex,mirrorUv(p)).rgb; }
float lum(vec2 p){ return smoothstep(.08,.85,luma(get(p))); }
void main(){
  vec3 c=vec3(0.);
  if(uVariant==0){
    // Letters. Kicks make them bigger, hats scramble them.
    float size=uRes.y/ (h1(uKickSeed)>.6&&uChaos>.5?26.:44.); vec2 cell=vec2(size*.6,size);
    vec2 id=floor(uv*uRes/cell), f=fract(uv*uRes/cell);
    vec2 p=react((id+.5)*cell/uRes); float l=lum(p); vec3 s=get(p);
    float g=floor(clamp(l*1.1,0.,.999)*uGlyphCount);
    float mess=step(1.-(.03+.5*uHat+.25*uSnare)*uAmount,h2(id+uHatSeed));
    g=mix(g,floor(h2(id+uHatSeed+3.)*uGlyphCount),mess*step(.12,l));
    float ink=texture(uGlyphs,vec2((g+f.x)/uGlyphCount,f.y)).r;
    vec3 tint=mix(uAccent,vec3(1.),smoothstep(.45,.95,l));
    c=ink*tint*(.35+l*.9)+s*.05;
    float row=step(1.-.35*uSnare*uAmount*uChaos,h2(vec2(id.y,uSnareSeed)));
    c=mix(c,tint*(1.-ink)*l,row);
  } else if(uVariant==1){
    // Heat camera; the bass heats everything up
    vec2 p=react(uv); vec3 a=get(p); float l=smoothstep(.05,.9,luma(a))+uBass*uAmount*.12-uSnare*uAmount*.1;
    l=mix(l,floor(l*7.)/7.,.35+.5*uSnare*uAmount);
    c=mix(vec3(.02,.0,.09),vec3(.28,.02,.52),smoothstep(0.,.25,l));
    c=mix(c,vec3(.93,.16,.28),smoothstep(.22,.5,l)); c=mix(c,vec3(1.,.66,.08),smoothstep(.48,.74,l));
    c=mix(c,vec3(1.,1.,.86),smoothstep(.72,.98,l));
    float n=lum(p+vec2(2./uRes.x,0.))-lum(p-vec2(2./uRes.x,0.)); c+=abs(n)*uHat*uAmount*2.;
  } else {
    // Stacked scan lines: brightness is height, bass and kick push it up
    // Walk from the front row back; the first one tall enough hides the rest.
    float rows=mix(56.,44.,uKick*uAmount), y=uv.y*rows, base=floor(y);
    float amp=1.5+1.8*uBass*uAmount+4.5*uKick*uAmount, thick=rows/uRes.y*1.5;
    for(int i=17;i>=0;i--){ float r=base-float(i); if(r<0.) continue;
      float at=(r+.5)/rows; vec2 q=react(vec2(uv.x,at)); float l=lum(q);
      float next=lum(react(vec2(uv.x+2./uRes.x,at)));
      float shake=(noise(vec2(uv.x*90.,r+uHatSeed))-.5)*uHat*uAmount*2.5*l;
      float under=r+l*amp+shake-y; if(under<0.) continue;
      float steep=min(4.,sqrt(1.+pow((next-l)*amp/2./thick*1.5,2.)));
      c=mix(uAccent,vec3(1.),smoothstep(.35,.9,l))*(1.-smoothstep(thick*.6,thick*1.5,under/steep))*(.1+l*1.2);
      break; }
  }
  o=vec4(clamp(c,0.,1.),1.);
}`

export const MONO = HEAD + REACT + `
uniform sampler2D uTex;
vec3 get(vec2 p){ return texture(uTex,mirrorUv(p)).rgb; }
float lum(vec2 p){ return luma(get(p)); }
float edge(vec2 p){ vec2 e=1.6/uRes; 
  float a=lum(p-e),b=lum(p+vec2(e.x,-e.y)),c=lum(p+vec2(-e.x,e.y)),d=lum(p+e);
  return length(vec2(b+d-a-c,c+d-a-b)); }
void main(){
  vec2 p=react(uv); float v; vec3 c;
  vec2 ghost=vec2(.05*uSnare+.02*uBass,0.)*uAmount*(h1(uSnareSeed)>.5?1.:-1.);
  if(uVariant==0){
    // Hard black and white; the line between them moves with the kick
    float cut=.5-.2*uKick*uAmount+.08*uTension; float grain=h2(floor(uv*uRes/2.)+uHatSeed);
    float wide=.13+.25*uHat*uAmount;
    v=smoothstep(cut-.03,cut+.03,lum(p)+(grain-.5)*wide);
    float g=smoothstep(cut-.03,cut+.03,lum(p+ghost)+(grain-.5)*wide);
    c=mix(vec3(v),uAccent,clamp(g-v,0.,1.)*step(.01,abs(ghost.x)));
  } else if(uVariant==1){
    // Newspaper dots that swell with the bass
    float n=mix(78.,44.,uKick*uAmount); float a=.6; mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a));
    vec2 asp=vec2(uRes.x/uRes.y,1.); vec2 g=m*(p*asp)*n; vec2 id=floor(g)+.5; vec2 q=(id*m)/n/asp;
    float l=smoothstep(.1,.85,lum(q)); float r=sqrt(l)*(.62+.2*uBass*uAmount);
    float aa=n/uRes.y; v=smoothstep(r+aa,r-aa,length(g-id));
    float hot=step(1.-.3*uSnare*uAmount,h2(id+uSnareSeed));
    c=mix(vec3(v),uAccent*v,hot);
  } else {
    // Outlines only, with an accent echo thrown off by the snare
    float e=smoothstep(.09,.3,edge(p)); float g=smoothstep(.09,.3,edge(p+ghost*1.6));
    v=e; c=vec3(e)*(1.+uKick)+uAccent*g*(1.-e)*step(.01,abs(ghost.x));
    c+=vec3(smoothstep(.55,.95,lum(p)))*(.12+.5*uKick*uAmount);
  }
  o=vec4(clamp(c,0.,1.),1.);
}`

/** On top of any look: the mirror tunnel, then the drop tearing it all apart. */
export const DESTROY = HEAD + `
uniform sampler2D uTex,uPrev,uScene; uniform float uTunnel,uMono,uSharp; uniform int uWreck;
// The cut-out stays a real, sharp picture on top of the look, and gives in on hits
vec3 get(vec2 p){ vec2 q=mirrorUv(p); vec4 s=texture(uScene,q); vec3 c=s.rgb;
  if(uMono>.5) c=mix(vec3(smoothstep(.1,.8,luma(c))),uAccent*luma(c)*1.4,step(.45,max(max(c.r,c.g),c.b)-min(min(c.r,c.g),c.b)));
  float row=step(h2(vec2(floor(q.y*26.),uSnareSeed+3.)),uSnare*uAmount*.7);
  return mix(texture(uTex,q).rgb,c,s.a*uSharp*(1.-row)); }
void main(){
  float force=clamp(uBlast+smoothstep(.62,1.,uChaos)*(.25*uKick+.5*uSnare),0.,1.)*uAmount;
  vec2 p=uv; vec2 asp=vec2(uRes.x/uRes.y,1.); float crack=0.;
  bool all_=uBlast>.35;
  if(force>.02&&uWreck==2&&!all_){ // Shuffle big blocks like a sliding puzzle
    vec2 g=vec2(8.,5.), id=floor(p*g); float on=step(1.-.6*force,h2(id+uSnareSeed));
    p+=on*floor((vec2(h2(id+uSnareSeed+2.),h2(id+uSnareSeed+4.))-.5)*5.)/g; }
  if(force>.02&&uWreck==3&&!all_){ // Fold the picture onto itself
    float a=floor(h1(uSnareSeed)*4.)*.7854; vec2 d=vec2(cos(a),sin(a)), q=(p-.5)*asp; float side=dot(q,d)-(h1(uSnareSeed+3.)-.5)*.5;
    p-=2.*max(side,0.)*d/asp*min(1.,force*1.6); }
  if(force>.02&&(uWreck==0||all_)){
    // Shatter into shards that fly apart
    float n=3.+floor(h1(uKickSeed+5.)*4.); vec2 g=p*asp*n; vec2 best=vec2(0.); float d1=9.,d2=9.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=floor(g)+vec2(x,y);
      vec2 q=c+vec2(h2(c+uKickSeed),h2(c+uKickSeed+17.)); float d=length(g-q);
      if(d<d1){ d2=d1; d1=d; best=c; } else if(d<d2) d2=d; }
    float a=(h2(best+uKickSeed+31.)-.5)*1.6*force; vec2 m=(best+.5)/n/asp;
    vec2 q=(p-m)*asp; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q; p=q/asp+m;
    p+=(vec2(h2(best+uKickSeed+41.),h2(best+uKickSeed+43.))-.5)*.5*force;
    crack=(1.-smoothstep(.0,.05,d2-d1))*force;
  }
  if(force>.02&&(uWreck==1||all_)){
    // Smear: some bands stop dead and stretch sideways
    float band=floor(uv.y*mix(7.,18.,h1(uSnareSeed+2.)));
    float on=step(1.-.42*force,h2(vec2(band,uSnareSeed+8.)));
    p.x=mix(p.x,h2(vec2(band,uSnareSeed+12.))+(p.x-.5)*.04,on);
  }
  float s=(.05*force+.006*uTension)*(h1(uSnareSeed)>.5?1.:-1.);
  vec3 c=vec3(get(p+vec2(s,s*.3)).r,get(p).g,get(p-vec2(s,-s*.2)).b);
  if(uMono>.5){ // Two inks only: the split shows up in the accent colour
    vec3 base=get(p); float ghost=clamp(luma(get(p+vec2(s*1.6,0.)))-luma(base),0.,1.);
    c=base+uAccent*ghost*min(1.,abs(s)*60.); }
  c+=crack*(.12+luma(c)*.6);
  // Endless mirror: the last picture grows out from behind this one
  if(uTunnel>.001){
    float a=.012*sin(uTime*.4)+.03*uKick*uAmount; vec2 q=(uv-.5)*asp; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
    q=q/asp*(.955-.05*uKick*uAmount)+.5;
    vec3 back=texture(uPrev,clamp(q,0.,1.)).rgb*(.9+.04*uBass);
    float room=1.-smoothstep(.12,.6,luma(c));
    c=mix(c,max(c,back),uTunnel*room);
  }
  o=vec4(clamp(c,0.,1.),1.);
}`

/** Flash and polish. Kept apart so the safety pass sees the finished picture. */
export const GRADE = HEAD + `
uniform sampler2D uTex; uniform float uDim;
void main(){ vec3 c=texture(uTex,uv).rgb;
  // Flip all at once: a half-way inversion is the same flat grey everywhere
  c=uFlash>.22?1.-c*.88:c*(1.+uFlash*2.);
  vec2 d=uv-.5; c*=1.-dot(d,d)*.45;
  o=vec4(c*(1.-uDim),1.); }`

/**
 * Flash limiter, step 1. The screen is split into 8x5 areas. Each may only
 * change brightness by a fixed amount per second, whatever effect caused it.
 */
export const LIMIT_CELLS = 8 * 5
export const LIMIT = HEAD + `
uniform sampler2D uTex,uShown,uState; uniform float uDt,uSafe,uFresh;
const float RATE=.2, BURST=.22;
float light(sampler2D t,vec2 cell){ float sum=0.; for(int y=0;y<12;y++) for(int x=0;x<12;x++){
  vec3 c=pow(texture(t,(cell+(vec2(x,y)+.5)/12.)/uRes).rgb,vec3(2.2)); sum+=dot(c,vec3(.2126,.7152,.0722)); } return sum/144.; }
void main(){
  vec2 cell=floor(uv*uRes); float want=light(uTex,cell), shown=light(uShown,cell);
  vec4 s=texelFetch(uState,ivec2(cell),0);
  if(uFresh>.5||uSafe<.5){ o=vec4(1.,BURST,0.,want); return; }
  // Pay for what really reached the screen last time, not for what was planned
  float budget=clamp(s.g+uDt*RATE-abs(shown-s.a),-.3,BURST), room=max(budget,0.);
  float aim=clamp(want,shown-room,shown+room);
  float gain=want>aim?aim/max(want,1e-4):1.;
  float keep=want<aim?clamp((aim-want)/max(shown-want,1e-4),0.,1.):0.;
  o=vec4(gain,budget,keep,shown);
}`

/**
 * Step 2: where an area would jump up too fast, turn it down; the picture stays
 * sharp. Where it would go dark too fast, let the last picture linger instead.
 */
export const OUTPUT = HEAD + `
uniform sampler2D uTex,uPrev,uState;
void main(){ vec4 s=texture(uState,uv);
  vec3 now=pow(texture(uTex,uv).rgb,vec3(2.2))*s.r, was=pow(texture(uPrev,uv).rgb,vec3(2.2));
  o=vec4(pow(clamp(mix(now,was,s.b),0.,1.),vec3(1./2.2)),1.); }`

export const COPY = HEAD + `
uniform sampler2D uTex; void main(){ o=vec4(texture(uTex,uv).rgb+(h2(uv*uRes+fract(uTime)*17.)-.5)/255.,1.); }`
