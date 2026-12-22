/**
 * Scenes decide what is on screen; looks decide how it is rendered.
 * Each one is a small shader with the live cut-out and two seconds of the past.
 */

export type Energy = 'slow' | 'any' | 'fast'
export interface Scene {
  name: string
  /** Needs a person to cut out, so it is skipped for crowd shots. */
  person: boolean
  energy: Energy
  code: string
}

export const HISTORY = 48

/** Shared by every scene. Alpha marks what stays sharp on top of the look. */
export const SCENE_HEAD = `
precision highp sampler2DArray;
uniform sampler2D uLive,uCrowd,uStickers; uniform sampler2DArray uPast;
uniform float uHead,uFilled,uAgo,uAge,uPick,uHasCrowd,uTravel; uniform vec2 uCrowdFit,uFace; uniform float uCrowdGain;
uniform int uBeat,uMove; uniform vec3 uSecond;
const float N=${HISTORY}.;
float inside(vec2 p){ vec2 s=step(vec2(0.),p)*step(p,vec2(1.)); return s.x*s.y; }
vec4 past(vec2 p,float seconds){ float back=clamp(seconds*30.,0.,max(uFilled-1.,0.));
  vec4 c=texture(uPast,vec3(clamp(p,0.,1.),mod(uHead-floor(back)+N,N))); c.a*=inside(p); return c; }
vec4 me(vec2 p){ if(uAgo>.02) return past(p,uAgo); vec4 c=texture(uLive,clamp(p,0.,1.)); c.a*=inside(p); return c; }
vec4 meAgo(vec2 p,float s){ return s+uAgo<.02?me(p):past(p,s+uAgo); }
vec3 crowd(vec2 p){ vec2 q=(mirrorUv(p)-.5)*uCrowdFit+.5; vec3 c=texture(uCrowd,q).rgb*uCrowdGain; return clamp((c-.5)*1.12+.5,0.,1.); }
vec3 room(vec2 p){ return me(mirrorUv(p)).rgb; }
float cut(float a){ return smoothstep(.35,.65,a); }
vec2 spin(vec2 p,float a){ return mat2(cos(a),-sin(a),sin(a),cos(a))*p; }
vec2 asp(){ return vec2(uRes.x/uRes.y,1.); }
/** Scale and move a cut-out while its feet stay on the bottom edge. */
vec2 stand(vec2 p,float x,float size){ return vec2((p.x-.5-x)/size+.5,p.y/size); }
float edge(vec2 p,float s,float r){ float m=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854;
  m=max(m,meAgo(p+vec2(cos(a),sin(a))*r/asp(),s).a); } return cut(m); }
void over(inout vec4 o,vec3 c,float a,float keep){ o.rgb=mix(o.rgb,c,a); o.a=mix(o.a,keep,a); }
/** What the kick does to the whole picture. Changes from scene to scene. */
vec2 moved(vec2 p){ float k=uKick*uAmount; float side=h1(uKickSeed)>.5?1.:-1.; vec2 q=p-.5;
  if(uMove==0) q*=1.-.17*k;
  else if(uMove==1) q.x+=side*.2*k*k;
  else if(uMove==2){ q.y-=.13*k*k; q*=1.-.06*k; }
  else if(uMove==3) q=spin(q*asp(),side*.2*k)/asp()*(1.-.12*k);
  else if(uMove==4) q*=vec2(1.-.24*k,1.+.1*k);
  else q=(q-(uFace-.5))*(1.-.32*k)+(uFace-.5);
  return q+.5; }
`

export const SCENES: Scene[] = [
  {
    name: 'Full camera', person: false, energy: 'any',
    code: `vec4 scene(vec2 p){ return vec4(room(p),0.); }`,
  },
  {
    name: 'Cut-out', person: true, energy: 'any',
    code: `
vec4 scene(vec2 p){
  int spot=(uBeat/4+int(uPick))%3; float x=spot==0?0.:spot==1?-.17:.17;
  vec2 b=(p-.5)*(.8-.12*uBass)+.5; b.x+=uTravel*.05;
  vec3 back=uHasCrowd>.5?crowd(b)*.8:past(mirrorUv(b),.5).rgb*mix(uSecond*1.6+.1,uAccent,.35)*1.1;
  vec4 o=vec4(back,0.); float size=1.08+.12*uKick*uAmount; vec2 q=stand(p,x,size);
  vec2 s=stand(p,x+.03+.07*uSnare*uAmount,size); over(o,uAccent,cut(me(s).a),.8);
  over(o,vec3(.97),edge(q,0.,.009+.012*uKick),1.);
  vec4 m=me(q); over(o,m.rgb,cut(m.a),1.); return o;
}`,
  },
  {
    name: 'Crew', person: true, energy: 'any',
    code: `
vec4 scene(vec2 p){
  vec3 back=uHasCrowd>.5?crowd(p)*.45:mix(uSecond*.5,uSecond*1.1,p.y);
  vec4 o=vec4(back,0.); float gap=.13+.09*uKick*uAmount+.03*uBass; int each=2+(uBeat/8)%3;
  for(int i=4;i>=1;i--){ if(i>each) continue; float n=float(i);
    for(int s=-1;s<=1;s+=2){ float late=n*.13+(s>0?.06:0.);
      vec2 q=stand(p,float(s)*n*gap,1.-n*.11); vec4 c=meAgo(q,late); float a=cut(c.a);
      vec3 ink=mix(uSecond,(i+uBeat)%2==0?uAccent:vec3(.95),smoothstep(.15,.7,luma(c.rgb)));
      over(o,mix(c.rgb,ink,.8),a,.55); } }
  vec4 m=me(stand(p,0.,1.05+.08*uKick*uAmount)); over(o,m.rgb,cut(m.a),1.); return o;
}`,
  },
  {
    name: 'Stickers', person: true, energy: 'fast',
    code: `
vec4 scene(vec2 p){
  vec3 back=uHasCrowd>.5?crowd(p)*.5:uSecond*(.7+.3*step(.5,fract((p.x*asp().x+p.y)*9.+uTravel)));
  vec4 o=vec4(back,0.); vec4 s=texture(uStickers,p); over(o,s.rgb,s.a,.75);
  vec2 q=stand(p,0.,.92+.12*uKick*uAmount); over(o,vec3(.98),edge(q,0.,.012),1.);
  vec4 m=me(q); over(o,m.rgb,cut(m.a),1.); return o;
}`,
  },
  {
    name: 'Screens', person: false, energy: 'fast',
    code: `
vec4 scene(vec2 p){
  int k=(uBeat/2+int(uPick))%4; float n=k==0?2.:k==1?3.:k==2?4.:3.; vec2 g=p*n, id=floor(g), f=fract(g);
  float big=step(.8,h2(floor(id/2.)+uPick+float(uBeat/4))); if(big>.5&&n>2.){ g=p*n/2.; id=floor(g)+40.; f=fract(g); }
  float r=h2(id+float(uBeat/2)*1.7), z=mix(1.,.38,h2(id+5.+uPick)); 
  vec2 q=(f-.5)*z+mix(vec2(.5),uFace,1.-smoothstep(.4,1.,z)); 
  vec4 c=meAgo(mirrorUv(q),floor(r*7.)*.17); vec3 x=c.rgb;
  if(uHasCrowd>.5&&h2(id+9.+float(uBeat/2))>.6) x=crowd(q);
  float ink=h2(id+uSnareSeed); if(ink>.72) x=mix(uSecond,uAccent,smoothstep(.2,.65,luma(x)));
  else if(ink<.12) x=1.-x;
  vec2 b=smoothstep(vec2(0.),vec2(.012*n)/asp(),f)*smoothstep(vec2(0.),vec2(.012*n)/asp(),1.-f);
  return vec4(x*b.x*b.y,step(.5,h2(id+3.+uPick))*.8);
}`,
  },
  {
    name: 'Time smear', person: false, energy: 'slow',
    code: `
vec4 scene(vec2 p){
  int k=int(uPick)%4; float d=k==0?p.y:k==1?abs(p.x-uFace.x)*1.6:k==2?length((p-uFace)*asp())*1.1:noise(p*3.+uTravel*.3);
  float late=d*(.7+.7*uBass)+.25*uSnare*uAmount*step(.5,fract(p.y*8.));
  float w=.012*uKick*uAmount; vec2 q=mirrorUv(p);
  vec3 c=vec3(meAgo(q,late).r,meAgo(q,late+.05+w).g,meAgo(q,late+.1+w*3.).b); return vec4(c,.35);
}`,
  },
  {
    name: 'Endless', person: true, energy: 'slow',
    code: `
vec4 scene(vec2 p){
  vec4 o=vec4(uHasCrowd>.5?crowd(p)*.3:uSecond*.45,0.); float t=uTravel*.55, f=fract(t); vec2 c=vec2(uFace.x*.5+.25,.42);
  for(int i=8;i>=0;i--){ float d=float(i)-f; float size=2.6*pow(.66,d); if(size>2.6||size<.06) continue;
    vec2 q=spin((p-c)*asp(),sin(t*.7)*.12*d)/asp()/size+vec2(uFace.x,uFace.y-.12);
    vec4 m=meAgo(q,max(0.,d)*.11); float a=cut(m.a)*smoothstep(2.6,1.7,size); float id=float(i)+floor(t);
    vec3 ink=mod(id,3.)<1.?mix(uSecond,uAccent,smoothstep(.1,.6,luma(m.rgb))):m.rgb;
    over(o,vec3(.96),edge(q,max(0.,d)*.11,.008)*smoothstep(2.,1.2,size),.8); over(o,ink*mix(1.,.55,d/9.),a,.8); }
  return o;
}`,
  },
  {
    name: 'Kaleidoscope', person: false, energy: 'any',
    code: `
vec4 scene(vec2 p){
  float n=float(3+(uBeat/4+int(uPick))%4); vec2 q=(p-.5)*asp(); float r=length(q), a=atan(q.y,q.x)+uTravel*.25;
  float s=6.28318/n; a=abs(mod(a,s)-s*.5); r=r*(.75-.2*uKick*uAmount)+.03*sin(uTravel);
  vec2 w=vec2(cos(a),sin(a))*r/asp()+uFace-vec2(.12,.1); vec4 c=meAgo(mirrorUv(w),r*.5);
  return vec4(c.rgb,.45);
}`,
  },
  {
    name: 'Strips', person: false, energy: 'fast',
    code: `
vec4 scene(vec2 p){
  float n=float(3+(uBeat/4+int(uPick))%4); float lean=(h1(uPick)-.5)*.7; bool flat_=int(uPick)%3==0;
  float d=flat_?p.y+p.x*lean*.4:p.x+p.y*lean*.5; float id=floor(d*n), f=fract(d*n);
  float r=h2(vec2(id,uSnareSeed)), z=mix(.22,.75,h2(vec2(id,uSnareSeed+4.)));
  vec2 at=uFace+vec2(h2(vec2(id,uSnareSeed+7.))-.5,-h2(vec2(id,uSnareSeed+8.))*.8)*.42;
  vec2 q=(p-.5)*z+at; if(flat_) q.x+=uTravel*.06*(mod(id,2.)*2.-1.); else q.y+=uTravel*.05*(mod(id,2.)*2.-1.);
  vec3 c=meAgo(mirrorUv(q),r*.7).rgb; if(uHasCrowd>.5&&r>.68) c=crowd(q);
  if(h2(vec2(id,uKickSeed))>.74) c=mix(uSecond,uAccent,smoothstep(.15,.6,luma(c)));
  float w=.014*n; return vec4(c*smoothstep(0.,w,f)*smoothstep(0.,w,1.-f),mod(id,2.)*.85);
}`,
  },
  {
    name: 'Poster', person: true, energy: 'any',
    code: `
vec4 scene(vec2 p){
  bool swap_=(uBeat/4)%2==1; vec3 paper=swap_?uAccent*.85:uSecond*1.3+.04, ink=swap_?uSecond*.5:uAccent;
  float ray=step(.5,fract(atan(p.y-.35,(p.x-.5)*asp().x)*3.8197+uTravel*.4)); vec4 o=vec4(mix(paper,paper*.72,ray),1.);
  float size=1.2+.14*uKick*uAmount;
  for(int i=3;i>=1;i--){ vec2 q=stand(p,float(i)*(.035+.06*uSnare*uAmount)*(swap_?-1.:1.),size); over(o,mix(ink,vec3(.96),float(i-1)*.45),cut(meAgo(q,float(i)*.05).a),1.); }
  vec2 q=stand(p,0.,size); vec4 m=me(q); float l=luma(m.rgb);
  vec3 c=mix(vec3(.04),vec3(.98),smoothstep(.36,.4,l+(h2(floor(p*uRes/3.))-.5)*.22));
  if(uHasCrowd>.5&&(uBeat/8)%2==1) c=crowd(p)*1.1; over(o,c,cut(m.a),1.); return o;
}`,
  },
]

/** Drops one cut-out onto the pile, like slapping a sticker on a wall. */
export const STICK = `
uniform sampler2D uPile; uniform float uStamp,uWipe;
void main(){
  vec4 pile=texture(uPile,uv)*(1.-uWipe);
  if(uStamp>.5){
    vec2 at=vec2(.1+.8*h1(uStamp*3.1),.15+.7*h1(uStamp*5.7)); float size=mix(.32,.75,h1(uStamp*7.3)), a=(h1(uStamp*9.1)-.5)*1.1;
    vec2 q=spin((uv-at)*asp(),a)/asp()/size+vec2(uFace.x,uFace.y-.15);
    float rim=edge(q,0.,.022/size*.6); vec4 m=me(q); float c=cut(m.a);
    vec3 ink=h1(uStamp*2.3)>.5?m.rgb:mix(uSecond,h1(uStamp*4.9)>.5?uAccent:vec3(.95),smoothstep(.12,.62,luma(m.rgb)));
    pile=mix(pile,vec4(.97,.97,.97,1.),rim); pile=mix(pile,vec4(ink,1.),c);
  }
  o=pile;
}`
