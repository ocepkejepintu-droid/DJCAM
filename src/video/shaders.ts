import { SCENE_HEAD } from './scenes'

/**
 * Every picture effect. One material language throughout: light, glass, grain.
 * Movement is smooth: the kick swells, the snare sends a ripple, the bass melts.
 */

export const VERT = `#version 300 es
out vec2 uv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv = p; gl_Position = vec4(p*2.-1.,0.,1.); }`

export const HEAD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 uRes; uniform float uTime;
uniform float uKick,uSnare,uHat,uBass,uMid,uHigh,uTension,uChaos,uBlast,uFlash,uAmount;
uniform float uKickSeed,uSnareSeed,uHatSeed,uPick;
/** The show's four inks: deep, mid, hot, light. */
uniform vec3 uInk[4]; uniform int uVariant,uBeat,uMove;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
vec2 mirrorUv(vec2 p){ return 1.-abs(mod(p,2.)-1.); }
vec2 asp(){ return vec2(uRes.x/uRes.y,1.); }
/** For walls that are not 16:9: spreads things over the width, and shrinks them on narrow ones. */
float wide(){ return uRes.x/uRes.y/1.78; }
float snug(){ return min(1.,uRes.x/uRes.y/1.15); }
mat2 turn(float a){ return mat2(cos(a),-sin(a),sin(a),cos(a)); }
/** Mixes as light does, so colours meet cleanly instead of going muddy. */
vec3 blend(vec3 a,vec3 b,float t){ return sqrt(mix(a*a,b*b,t)); }
vec3 ramp(float t){ t=clamp(t,0.,1.);
  vec3 c=blend(uInk[0],uInk[1],smoothstep(.02,.42,t)); c=blend(c,uInk[2],smoothstep(.34,.74,t)); return blend(c,uInk[3],smoothstep(.76,1.03,t)); }
/** A slow field of light, for backgrounds. Mostly dark, with one or two glows. */
float field(vec2 p,float t){ vec2 q=p*asp()*.95; q+=.3*vec2(sin(q.y*2.3+t*.31)+.5*sin(q.y*4.1-t*.2),cos(q.x*2.1-t*.27)+.5*cos(q.x*3.7+t*.23)); 
  float v=noise(q*1.25+vec2(t*.13,-t*.09)); v=v*.72+.28*noise(q*2.3-t*.15+3.); return smoothstep(.22,.82,v); }
vec3 mesh(vec2 p,float t){ return ramp(pow(field(p,t),1.35)*(.78+.16*uBass)); }
float roundBox(vec2 p,vec2 b,float r){ vec2 d=abs(p)-b+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
`

/** Shared by all looks: how the glass itself moves with the music. */
const REACT = `
uniform sampler2D uTex,uSoft,uMist;
vec3 S(vec2 p){ return texture(uTex,mirrorUv(p)).rgb; }
vec3 F(vec2 p){ return texture(uSoft,mirrorUv(p)).rgb; }
vec3 M(vec2 p){ return texture(uMist,mirrorUv(p)).rgb; }
vec2 react(vec2 p){
  float b=uBass*uBass*uAmount; vec2 d=(p-.5)*asp(); float r=length(d)+1e-4;
  p+=vec2(sin(p.y*5.1+uTime*1.1)+.5*sin(p.y*9.+p.x*4.-uTime*.8),cos(p.x*4.6-uTime)+.5*cos(p.x*8.+p.y*5.+uTime*.9))*b*.02;
  p-=d/asp()*uKick*uAmount*.25*exp(-r*r*4.); p.x+=(h1(uKickSeed+2.)>.5?1.:-1.)*.085*uKick*uKick*uAmount;
  float front=(1.-uSnare)*1.25, w=exp(-pow((r-front)*8.,2.));
  p-=d/r/asp()*w*.12*uSnare*uAmount;
  return p;
}
/** Light split by glass: a smooth rainbow edge, not three shifted copies. */
vec3 prism(vec2 p,vec2 by,float soft){ vec3 c=vec3(0.),n=vec3(0.);
  for(int i=0;i<5;i++){ float t=float(i)/4.; vec3 w=max(vec3(1.-abs(t-.1)*2.2,1.-abs(t-.5)*2.2,1.-abs(t-.9)*2.2),0.);
    vec2 q=p+by*(t-.5); c+=(soft<.01?S(q):mix(S(q),F(q),soft))*w; n+=w; } return c/n; }
`

/**
 * Camera in: cropped to fill, lifted for dark rooms, with the person's outline
 * in alpha. The outline is small and soft, so it snaps to edges in the picture.
 */
export const INGEST = HEAD + `
uniform sampler2D uCam,uMask; uniform vec2 uCamFit,uCamAt; uniform float uCamGain,uHasMask;
vec3 lift(vec3 c,float g){ c*=g; c=c/(1.+max(luma(c)-.75,0.)); return clamp((c-.5)*1.12+.5,0.,1.); }
void main(){
  // On very wide walls the camera repeats in mirror image on both sides of the person
  vec2 r=(uv-.5)*uCamFit+uCamAt, p=mirrorUv(r); vec3 c=texture(uCam,p).rgb; float a=0.; vec2 on=step(vec2(0.),r)*step(r,vec2(1.));
  if(uHasMask>.5&&on.x*on.y>.5){ float sum=0.; vec2 e=1./vec2(256.,144.);
    for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ if(((x+y)&1)!=0) continue; vec2 q=p+vec2(x,y)*e; vec3 d=texture(uCam,q).rgb-c;
      float w=exp(-dot(d,d)*60.-float(x*x+y*y)*.18); a+=w*texture(uMask,vec2(q.x,1.-q.y)).r; sum+=w; }
    a/=sum; }
  o=vec4(lift(c,uCamGain),a);
}`

/** Builds the scene. Cuts travel across the picture through a pane of ribbed glass. */
export const sceneShader = (code: string) => HEAD + SCENE_HEAD + code + `
uniform sampler2D uOld; uniform float uCut;
void main(){
  vec2 at=moved(uv); at.x+=(h1(uSnareSeed+1.)>.5?1.:-1.)*.07*uSnare*uSnare*uAmount*(uv.y-.3); vec4 c=scene(at);
  if(uCut>.001){ float side=h1(uPick+3.)>.5?1.:-1.; float x=side>0.?uv.x:1.-uv.x; float f=fract(uv.x*14.)-.5;
    float t=(1.-uCut)*1.5-.25, on=smoothstep(t-.22,t+.22,x+f*.05), near=on*(1.-on)*4.;
    vec3 old=texture(uOld,clamp(uv+vec2(f*.16*near+side*.12*(1.-uCut)*(1.-uCut),0.),0.,1.)).rgb;
    c=mix(c,vec4(old,0.),on); c.rgb+=uInk[2]*near*.16; }
  o=clamp(c,0.,1.);
}`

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

/** Wet paint: movement drags the last picture along, and each kick wipes it clean. */
export const MOSH = HEAD + `
uniform sampler2D uSrc,uPrev,uFlow; uniform float uMosh;
void main(){
  vec2 e=vec2(.018,.03); vec2 f=vec2(0.);
  f+=texture(uFlow,uv+e*vec2(1,0)).rg+texture(uFlow,uv-e*vec2(1,0)).rg+texture(uFlow,uv+e*vec2(0,1)).rg+texture(uFlow,uv-e*vec2(0,1)).rg;
  f=f*.5-1.; f+=(vec2(noise(uv*3.+uTime*.3),noise(uv*3.+20.-uTime*.3))-.5)*uBass*uBass*.35*uMosh;
  vec3 prev=texture(uPrev,clamp(uv-f*.022,0.,1.)).rgb, now=texture(uSrc,uv).rgb;
  float keep=uMosh*mix(.3,1.,smoothstep(.02,.3,length(f)))*(1.-.95*max(uKick,uSnare));
  o=vec4(mix(now,prev,clamp(keep,0.,.93)),1.);
}`

/** Blur, built from a stack of ever smaller pictures. Used for frost and glow. */
export const DOWN = HEAD + `
uniform sampler2D uTex; uniform float uBright; uniform vec2 uFrom;
vec3 g(vec2 d){ vec3 c=texture(uTex,uv+d/uFrom).rgb; return uBright>.5?c*smoothstep(.55,1.25,max(c.r,max(c.g,c.b))):c; }
void main(){ o=vec4(g(vec2(0.))*.3+(g(vec2(1.5,1.5))+g(vec2(-1.5,1.5))+g(vec2(1.5,-1.5))+g(vec2(-1.5,-1.5)))*.175,1.); }`
export const UP = HEAD + `
uniform sampler2D uTex,uBase; uniform float uWide; uniform vec2 uFrom;
vec3 g(float x,float y){ return texture(uTex,uv+vec2(x,y)/uFrom).rgb; }
void main(){ vec3 c=g(0.,0.)*.25+(g(1.,0.)+g(-1.,0.)+g(0.,1.)+g(0.,-1.))*.125+(g(1.,1.)+g(-1.,1.)+g(1.,-1.)+g(-1.,-1.))*.0625;
  o=vec4(mix(texture(uBase,uv).rgb,c,uWide),1.); }`

export const GLASS = HEAD + REACT + `
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
vec3 drop[6];
void pourDrops(){ for(int i=0;i<6;i++){ float n=float(i), t=uTime*(.16+.05*n)+n*2.4+uPick; drop[i]=vec3(sin(t)*.68*wide(),cos(t*.83+n)*.34,(.11+.075*h1(n+uPick)+.06*uBass+.1*uKick*uAmount)*snug()); } }
float drops(vec2 q){ float d=9.; for(int i=0;i<6;i++) d=smin(d,length(q-drop[i].xy)-drop[i].z,.22); return d; }
float panes(vec2 q){ float d=9.; for(int i=0;i<3;i++){ float n=float(i); vec2 c=vec2(((n-1.)*.56+.06*sin(uTime*.3+n*2.))*wide(),.1*sin(uTime*.24+n*1.9+uPick));
    d=min(d,roundBox(q-c,vec2((.225+.03*uKick*uAmount*h1(n+uKickSeed))*min(wide(),1.9),.31+.05*sin(uTime*.2+n)),.075*snug())); } return d; }
void main(){
  vec2 p=react(uv); vec3 c; vec3 white=mix(vec3(1.),uInk[3],.5);
  if(uVariant==0){
    // Ribbed glass: each rib is a lens that bends what is behind it
    int k=int(uPick)%4; float n=k==0?9.:k==1?16.:k==2?26.:12.; vec2 q=p*asp(); if(k==3) q=turn(.42)*q;
    float x=q.x+(k==1?.05*sin(q.y*3.+uTime*.4):0.)+.6/n*h1(uKickSeed+4.)*min(1.,uAmount)+.03*uSnare*uAmount; float f=fract(x*n)-.5;
    float bend=f*(.13+.12*uKick*uAmount+.06*uBass); vec2 dir=(k==3?turn(-.42)*vec2(1.,0.):vec2(1.,0.))/asp();
    c=prism(p+dir*bend*2.*(1.2-abs(f)),dir*(.012+.05*abs(f)*(1.+uSnare)),.38);
    c*=.74+.42*smoothstep(-.5,.35,f); c+=white*pow(smoothstep(.2,.5,f),3.)*(.06+.5*luma(M(p)))*(1.-smoothstep(.47,.5,f));
    c*=1.-.55*smoothstep(.45,.5,abs(f));
  } else {
    // Liquid drops, or frosted panes: thick glass with a lit rim
    vec2 q=(p-.5)*asp(); bool wet=uVariant==1; vec2 e=vec2(.004,0.); if(wet) pourDrops();
    float d=wet?drops(q):panes(q); vec2 g=(wet?vec2(drops(q+e.xy),drops(q+e.yx)):vec2(panes(q+e.xy),panes(q+e.yx))); g=(g-d)/e.x;
    float in_=smoothstep(.0025,-.0025,d), deep=clamp(-d/(wet?.13:.05),0.,1.), curve=pow(1.-deep,2.6);
    vec3 out_=wet?mix(F(p),ramp(luma(M(p))*1.25),.35)*.72:S(p); out_*=1.-.45*exp(-max(d+.0,0.)*18.)*(1.-in_);
    vec2 by=-g/asp()*curve*(wet?.2:.1); vec2 at=wet?(p-.5)*.86+.5+by:p+by;
    vec3 body=prism(at,g/asp()*curve*(.07+.08*uSnare*uAmount),wet?0.:.55); if(!wet) body=mix(body,M(at),.55)*1.08+.05*white;
    float lit=dot(g,normalize(vec2(-.6,.8))); float rim=smoothstep(.014,.0,abs(d+.006));
    body+=white*(rim*(.18+.75*pow(max(lit,0.),2.)+.4*pow(max(-lit,0.),3.))+curve*.10*max(lit,0.));
    c=mix(out_,body,in_);
  }
  c=mix(vec3(luma(c)),c,1.12); o=vec4(max(c,0.),1.);
}`

export const GLOW = HEAD + REACT + `
void main(){
  vec2 p=react(uv); vec3 c; float g=h2(uv*uRes+fract(uTime)*71.)-.5;
  if(uVariant==0){
    // Aura: the picture becomes a gradient of light, dissolving into grain
    float s=luma(S(p)), f=luma(F(p)), m=luma(M(p)); float l=mix(s,f,.35)+(f-m)*.35;
    l=smoothstep(.03,.92,l)*.93+.1*uBass+.12*uKick*uAmount*f; c=ramp(l+g*(.13+.12*uHat*uAmount));
    c+=ramp(.62)*pow(m,1.4)*(.35+.6*uKick*uAmount);
  } else if(uVariant==1){
    // Halation: real colours, with light spilling out of the bright parts
    vec3 s=S(p), f=F(p), m=M(p); c=mix(s,f,.18); float y=luma(c); c=mix(vec3(y),c,.82); c=mix(ramp(y*.85),c,smoothstep(.0,.6,y)*.5+.05);
    vec3 spill=max(f-.32,0.)*.9+max(m-.2,0.)*1.1; c=c+(1.-min(c,1.))*spill*uInk[2]*(.95+.9*uKick*uAmount+.3*uBass);
  } else {
    // Light trails: bright parts drag through the frame like a long exposure
    float a=(int(uPick)%3==0?1.5708:int(uPick)%3==1?0.:.6)+.25*sin(uTime*.2); vec2 d=vec2(cos(a),sin(a))/asp(); float len=.09+.24*uBass*uAmount+.3*uKick*uAmount;
    vec3 sum=vec3(0.); float n=0.; for(int i=0;i<20;i++){ float t=(float(i)+g+.5)/20.; vec3 s=F(p+d*len*t); float l=luma(s); float w=(1.-t)*(.15+l*l*3.); sum+=ramp(l*1.1-.25*t)*w*(.35+l*1.2); n+=(1.-t); }
    vec3 s=S(p); c=sum/n*1.9; c+=mix(s,ramp(luma(s)),.6)*.55;
  }
  o=vec4(max(c,0.),1.);
}`

export const CHROME = HEAD + REACT + `
float hgt(vec2 p){ return luma(F(p))*.8+luma(M(p))*.35; }
void main(){
  vec2 p=react(uv); vec2 e=vec2(3.5/uRes.y,0.); 
  vec2 g=vec2(hgt(p+e.xy/asp())-hgt(p-e.xy/asp()),hgt(p+e.yx)-hgt(p-e.yx))/(2.*e.x);
  g+=(vec2(noise(p*4.+uTime*.25),noise(p*4.+30.-uTime*.22))-.5)*(.5+.9*uBass); float h=hgt(p), l=luma(S(p));
  vec3 n=normalize(vec3(-g*(.34+.3*uKick*uAmount),1.)); vec3 c;
  if(uVariant==0){
    // Liquid metal: soft studio lights reflected in a poured surface
    float y=n.y*1.6+n.x*.7+h*1.5+uTime*.05; float a=.5+.5*sin(y*4.2), b=.5+.5*sin(y*7.3+n.x*5.+1.);
    float v=.05+.62*pow(a,2.2)+.6*pow(b,9.)+.35*pow(max(n.x*.7+n.y*.7,0.),3.); v*=smoothstep(-.05,.45,h+l*.4)*.9+.12;
    c=mix(ramp(v*.98),vec3(v),.42); c+=vec3(1.)*pow(max(dot(n,normalize(vec3(-.45,.6,.66))),0.),38.)*(.35+.6*uSnare);
  } else if(uVariant==1){
    // Pearl: colour that shifts with the angle, like oil or a CD
    float t=n.x*.9+n.y*.7+h*1.15+uTime*.04+.25*uKick*uAmount; vec3 film=.5+.5*cos(6.2832*(t*vec3(1.,1.06,1.13)+vec3(0.,.28,.56)));
    film=mix(film,ramp(.5+.45*sin(t*3.6)),.5); film=mix(vec3(luma(film)),film,.72); float body=smoothstep(.02,.8,h*.7+l*.5); c=film*(.12+body*.95)+pow(1.-n.z,1.5)*.6*film;
    c+=pow(max(dot(n,normalize(vec3(-.4,.7,.6))),0.),30.)*.45;
  } else {
    // Contour: only the edges carry light, like glass in a dark room
    float r=1.-n.z; float fine=length(vec2(luma(S(p+e.xy))-luma(S(p-e.xy)),luma(S(p+e.yx))-luma(S(p-e.yx))));
    float k=smoothstep(.0,.42,r)*.8+fine*(1.1+1.4*uSnare*uAmount); c=ramp(k*.95+.04)*(.1+k*1.5)+ramp(.5)*pow(luma(M(p)),1.6)*(.3+uKick*uAmount*.6);
  }
  o=vec4(max(c,0.),1.);
}`

export const FILM = HEAD + REACT + `
void main(){
  vec2 p=react(uv); float g=h2(floor(uv*uRes)+fract(uTime)*53.)-.5; vec3 s=S(p),f=F(p),m=M(p); vec3 c;
  if(uVariant==0){
    // Noir: silver and black, with one colour of light leaking in
    float y=luma(mix(s,f,.22))*1.15; y+=(luma(s)-luma(f))*.6; y=smoothstep(.06,.86,y); y+=g*(.15+.18*uHat*uAmount)*(1.-abs(y-.5));
    c=vec3(y)*vec3(1.,.985,.96); float leak=smoothstep(.55,1.,noise(vec2(uv.x*1.4+uTime*.11,uTime*.13+uv.y*.6)));
    c+=uInk[2]*(leak*(.28+.6*uKick*uAmount)+pow(luma(m),1.5)*.35);
  } else if(uVariant==1){
    // Two inks on paper, blended by grain
    float y=smoothstep(.08,.82,luma(mix(s,f,.25))); float k=smoothstep(-.16,.16,y-.5+g*(.75+.3*uHat)); vec3 paper=mix(uInk[3],uInk[2],.35+.65*uv.y*.8), ink=uInk[0]*.8;
    c=blend(ink,paper,k); c=mix(c,ramp(y),.38+.3*uKick*uAmount);
  } else {
    // Slow shutter: true colour, soft and dragged
    c=mix(s,f,.3); float y=luma(c); c=mix(vec3(y),c,.9); c=mix(c,ramp(y),.3); c=c*1.12-.03+uInk[2]*pow(luma(m),1.6)*(.4+.6*uKick*uAmount);
  }
  o=vec4(max(c,0.),1.);
}`

/** Brings the performer back in front, then lets the drop melt and shatter it all. */
export const DESTROY = HEAD + `
uniform sampler2D uTex,uPrev,uScene,uMist; uniform float uEcho,uTone,uSharp; uniform int uWreck;
vec3 get(vec2 p){ vec2 q=mirrorUv(p); vec4 s=texture(uScene,q); vec3 c=s.rgb; float y=luma(c);
  c=mix(c*.94,ramp(smoothstep(.02,1.05,y)*.92),uTone); c=(c-.45)*1.1+.45;
  // Light from behind wraps around the edge, so the cut-out sits in the scene
  float wrap=s.a*(1.-s.a)*4.; c+=(texture(uMist,q).rgb*.9+uInk[2]*.25)*wrap*.7;
  return mix(texture(uTex,q).rgb,max(c,0.),smoothstep(0.,1.,s.a)*uSharp); }
void main(){
  float force=clamp(uBlast*1.15+smoothstep(.6,1.,uChaos)*(.2*uKick+.42*uSnare),0.,1.)*min(uAmount,1.2);
  vec2 p=uv, d=(uv-.5)*asp(); float r=length(d)+1e-4; vec2 split=vec2(0.); float shine=0.; bool all_=uBlast>.3;
  if(force>.02&&uWreck==1){ // Melt: the picture runs down like wax
    float run=noise(vec2(uv.x*7.,uSnareSeed))*.7+noise(vec2(uv.x*19.,uSnareSeed+5.))*.3; p.y+=pow(run,1.6)*force*(.35+.65*(1.-uv.y))*.8; split.y+=.03*force; }
  if(force>.02&&(uWreck==2||all_)){ // Shock wave through water
    float w=sin(r*26.-uTime*9.)*exp(-r*1.4); p+=d/r/asp()*w*.05*force; split+=d/r*w*.05*force; }
  if(force>.02&&uWreck==3&&!all_){ // Folded sheet of glass
    float a=h1(uSnareSeed)*3.14; vec2 n=vec2(cos(a),sin(a)); float x=dot(d,n)*3.2+h1(uSnareSeed+2.), f=fract(x)-.5; p+=n/asp()*f*.36*force; split+=n*f*.12*force; shine=pow(smoothstep(.25,.5,f),4.)*force*.35; }
  if(force>.02&&(uWreck==0||all_)){ // Thick shards of glass drifting apart
    float n=1.3+h1(uKickSeed+5.)*1.3; vec2 g=d*n+uKickSeed*.37, best=vec2(0.), to=vec2(0.); float d1=9.,d2=9.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=floor(g)+vec2(x,y); vec2 v=c+vec2(h2(c),h2(c+17.)); float l=length(g-v);
      if(l<d1){ d2=d1; d1=l; best=c; to=g-v; } else if(l<d2) d2=l; }
    float bevel=pow(1.-smoothstep(0.,.3,d2-d1),1.5); vec2 tilt=vec2(h2(best+41.),h2(best+43.))-.5;
    p+=(tilt*.42+to*.16+normalize(to+1e-4)*bevel*.09)*force/asp(); split+=(tilt*.09+normalize(to+1e-4)*bevel*.06)*force;
    shine+=bevel*max(dot(normalize(to+1e-4),vec2(-.5,.86)),0.)*force*.22; }
  split+=vec2(.004,0.)*uTension; vec3 c;
  if(dot(split,split)>4e-6){ vec3 n=vec3(0.); c=n; for(int i=0;i<7;i++){ float t=float(i)/6.; vec3 w=max(vec3(1.-abs(t-.1)*2.2,1.-abs(t-.5)*2.2,1.-abs(t-.9)*2.2),0.); c+=get(p+split/asp()*(t-.5))*w; n+=w; } c/=n; }
  else c=get(p);
  c+=shine*mix(uInk[3],vec3(1.),.5);
  // Mirror echo: a soft, darkening copy of the last picture recedes behind this one
  if(uEcho>.001){ vec2 q=d/asp()*(.93-.05*uKick*uAmount)+.5; vec3 back=texture(uPrev,q).rgb; back=mix(back,ramp(luma(back)),.12)*.8;
    c=mix(c,max(c,back),uEcho*(1.-smoothstep(.08,.5,luma(c)))); }
  o=vec4(clamp(c,0.,4.),1.);
}`

/** Exposure and glow. A flash overexposes the picture, as a camera would. */
export const GRADE = HEAD + `
uniform sampler2D uTex,uBloom; uniform float uDim;
void main(){ vec3 c=texture(uTex,uv).rgb, b=texture(uBloom,uv).rgb; vec2 d=uv-.5;
  c+=b*(.45+.45*uKick*uAmount+.5*uBlast+1.4*uFlash)*mix(vec3(1.),uInk[2]*1.3,.4);
  c*=1.+.7*uFlash+.3*uKick*uAmount; c+=uInk[2]*uFlash*.3*exp(-dot(d,d)*5.);
  // Roll off by the strongest channel: orange stays orange, it never turns yellow
  float m=max(c.r,max(c.g,c.b)); if(m>.66){ float s=.66+.34*(1.-exp(-(m-.66)/.42)); c*=s/m; c=mix(c,vec3(s),smoothstep(1.3,3.2,m)*.55); }
  c*=1.-dot(d,d)*.55; o=vec4(clamp(c,0.,1.)*(1.-uDim),1.); }`

/**
 * Flash limiter, step 1. The screen is split into 8x5 areas. Each may only
 * change brightness by a fixed amount per second, whatever effect caused it.
 */
export const LIMIT_CELLS = 8 * 5
export const LIMIT = HEAD + `
uniform sampler2D uTex,uShown,uState; uniform float uDt,uSafe,uFresh;
// A flash is two changes of at least 0.1, so this can never pass three a second
const float RATE=.33, BURST=.25;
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
  o=vec4(gain,budget,max(aim-want,0.),shown);
}`

/** The average colour of each area, for the afterglow in the next step. */
export const HAZE = HEAD + `
uniform sampler2D uTex;
void main(){ vec2 cell=floor(uv*uRes); vec3 s=vec3(0.); for(int y=0;y<8;y++) for(int x=0;x<8;x++) s+=pow(texture(uTex,(cell+(vec2(x,y)+.5)/8.)/uRes).rgb,vec3(2.2)); o=vec4(s/64.,1.); }`

/** Rounded blend between areas, so their edges never show. */
const SPREAD = `
uniform sampler2D uHaze,uState;
vec4 spread(sampler2D t,vec2 p){ vec2 n=vec2(8.,5.), f=fract(p*n), c=(f*(f-1.)+.5)/n, a=p-c, b=p+c;
  return (texture(t,a)+texture(t,b)+texture(t,vec2(a.x,b.y))+texture(t,vec2(b.x,a.y)))*.25; }
/** The finished picture, in linear light. */
vec3 finish(vec3 c,vec2 p){ vec4 s=spread(uState,p); c=pow(c,vec3(2.2))*s.r;
  if(s.b>.0003){ vec3 h=spread(uHaze,p).rgb+.004; c+=h/dot(h,vec3(.2126,.7152,.0722))*s.b; } return clamp(c,0.,1.); }
`

/**
 * Step 2: blending lets light leak between areas. Work out what each area would
 * really show, and correct it until it is within its limit. Runs a few times.
 */
export const SETTLE = HEAD + SPREAD + `
uniform sampler2D uTex; uniform float uSafe;
void main(){
  vec2 cell=floor(uv*uRes); vec4 s=texelFetch(uState,ivec2(cell),0); if(uSafe<.5){ o=s; return; }
  float sum=0.; for(int y=0;y<8;y++) for(int x=0;x<8;x++){ vec2 p=(cell+(vec2(x,y)+.5)/8.)/uRes; sum+=dot(finish(texture(uTex,p).rgb,p),vec3(.2126,.7152,.0722)); }
  float got=sum/64., room=max(s.g,0.), low=s.a-room, high=s.a+room;
  if(got>high){ float less=min(s.b,got-high); s.b-=less; s.r*=clamp((high+1e-4)/max(got-less,1e-4),0.,1.); }
  else if(got<low) s.b+=(low-got)*1.2;
  o=s;
}`

/**
 * Step 3: where an area would jump up too fast it is turned down, and the picture
 * stays sharp. Where it would go dark too fast, the missing light becomes a glow.
 */
export const OUTPUT = HEAD + SPREAD + `
uniform sampler2D uTex;
void main(){ o=vec4(pow(finish(texture(uTex,uv).rgb,uv),vec3(1./2.2)),1.); }`

/** Film grain goes on last, so it stays fine and even on every look. */
export const COPY = HEAD + `
uniform sampler2D uTex; uniform float uDim;
void main(){ vec3 c=texture(uTex,uv).rgb; vec2 px=uv*uRes; float t=fract(uTime)*97.; float y=luma(c);
  float g=h2(px+t)+h2(px*1.37+t+31.)-1.; float a=(.075+.05*uHat*uAmount)*(.22+1.5*sqrt(y)*(1.-y*.9))*(1.-uDim);
  o=vec4(clamp(c+g*a*mix(vec3(1.),vec3(1.04,.98,1.06),.5),0.,1.),1.); }`
