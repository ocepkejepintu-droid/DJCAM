/**
 * Scenes decide what is on screen; looks decide what it is made of.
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
uniform sampler2D uLive,uCrowd; uniform sampler2DArray uPast;
uniform float uHead,uFilled,uAgo,uHasCrowd,uTravel; uniform vec2 uCrowdFit,uFace; uniform float uCrowdGain;
const float N=${HISTORY}.;
float inside(vec2 p){ vec2 s=step(vec2(0.),p)*step(p,vec2(1.)); return s.x*s.y; }
vec4 layer(vec2 p,float back){ return texture(uPast,vec3(clamp(p,0.,1.),mod(uHead-back+N,N))); }
vec4 past(vec2 p,float seconds){ float b=clamp(seconds*30.,0.,max(uFilled-2.,0.)), i=floor(b);
  vec4 c=mix(layer(p,i),layer(p,i+1.),b-i); c.a*=inside(p); return c; }
vec4 me(vec2 p){ if(uAgo>.02) return past(p,uAgo); vec4 c=texture(uLive,clamp(p,0.,1.)); c.a*=inside(p); return c; }
vec4 meAgo(vec2 p,float s){ return s+uAgo<.02?me(p):past(p,s+uAgo); }
vec3 crowd(vec2 p){ vec2 q=(mirrorUv(p)-.5)*uCrowdFit+.5; vec3 c=texture(uCrowd,mirrorUv(q)).rgb*uCrowdGain; return clamp((c-.5)*1.08+.5,0.,1.); }
vec3 room(vec2 p){ return me(mirrorUv(p)).rgb; }
float cut(float a){ return smoothstep(.3,.72,a); }
/** Scale and move a cut-out while its feet stay on the bottom edge. */
vec2 stand(vec2 p,float x,float size){ return vec2((p.x-.5-x)/size+.5,p.y/size); }
void over(inout vec4 o,vec3 c,float a,float keep){ o.rgb=mix(o.rgb,c,a); o.a=mix(o.a,keep,a); }
vec3 stage(vec2 p){ return uHasCrowd>.5?crowd(p):mesh(p,uTravel+uPick); }
/** Light around the performer. The scattered samples are what makes it grainy. */
vec2 halo(vec2 p,float r){ float s=0., n=0., near=0., w=0., j=h2(p*uRes+fract(uTime)*43.), at=floor(min(uAgo*30.,max(uFilled-1.,0.)));
  for(int i=0;i<9;i++){ float k=(float(i)+j)/9., a=float(i)*2.4+j*6.28; vec2 q=p+vec2(cos(a),sin(a))*sqrt(k)*r/asp(); float m=layer(q,at).a*inside(q); s+=m; if(i<3){ near+=m; } } return vec2(s/9.,near/3.); }
/** What the kick does to the whole picture. Changes from scene to scene. */
vec2 moved(vec2 p){ float k=uKick*uAmount; float side=h1(uKickSeed)>.5?1.:-1.; vec2 q=p-.5;
  if(uMove==0) q*=1.-.27*k; else if(uMove==1){ q.x+=side*.17*k*k; q*=1.-.12*k; } else if(uMove==2){ q.y-=.12*k*k; q*=1.-.16*k; }
  else q=(q-(uFace-.5))*(1.-.34*k)+(uFace-.5);
  return q+.5; }
`

export const SCENES: Scene[] = [
  {
    name: 'Full camera', person: false, energy: 'any',
    code: `vec4 scene(vec2 p){ p=(p-.5)*(.94+.05*sin(uTravel*.3))+.5; return vec4(room(p),0.); }`,
  },
  {
    // The performer lit from behind by a grainy glow
    name: 'Halo', person: true, energy: 'any',
    code: `
vec4 scene(vec2 p){
  vec2 q=stand(p,0.,1.06+.1*uKick*uAmount); vec4 m=me(q); float a=cut(m.a); if(a>.99) return vec4(m.rgb,1.);
  vec3 back=stage((p-.5)*(.9-.1*uBass)+.5)*(uHasCrowd>.5?.42:.75); vec2 hh=halo(q,.24+.26*uKick*uAmount+.08*uBass); float h=hh.x, near=hh.y; vec4 o=vec4(back,0.);
  o.rgb+=ramp(.35+.62*h)*h*(.85+1.3*uKick*uAmount)+uInk[3]*near*near*.3;
  over(o,m.rgb,a,1.); return o;
}`,
  },
  {
    // A huge soft close-up behind the sharp performer
    name: 'Double', person: true, energy: 'slow',
    code: `
vec4 scene(vec2 p){
  float side=int(uPick)%2==0?1.:-1.; vec2 b=(p-.5)*(.42-.05*uKick*uAmount)+uFace+vec2(side*.1+.03*sin(uTravel*.4),0.); vec3 s=vec3(0.);
  float j=h2(p*uRes+fract(uTime)*19.); for(int i=0;i<8;i++){ float a=float(i)*2.4+j*6.28; s+=meAgo(mirrorUv(b+vec2(cos(a),sin(a))*sqrt((float(i)+j)/8.)*.012),.3).rgb; } s/=8.;
  vec4 o=vec4(ramp(smoothstep(.05,.9,luma(s))*.86)*.85,0.); vec2 q=stand(p,side*.17,.84+.06*uKick*uAmount);
  o.rgb*=1.-.6*halo(q+vec2(.02*side,.02),.1).x; vec4 m=me(q); over(o,m.rgb,cut(m.a),1.); return o;
}`,
  },
  {
    // Rounded tiles, each a different moment and framing
    name: 'Bento', person: false, energy: 'fast',
    code: `
vec4 scene(vec2 p){
  float id=floor(float(uBeat)/4.)+uPick; vec2 q=p*asp(); float W=asp().x, gap=.012; float a=mix(.26,.44,h1(id+1.)), b=mix(.28,.4,h1(id+2.)); if(asp().x<.9) a=1.1; float x=p.x, col, x0, x1;
  if(x<a){ col=0.; x0=0.; x1=min(a,1.); } else if(x<a+b){ col=1.; x0=a; x1=a+b; } else { col=2.; x0=a+b; x1=1.; }
  float cutY=mix(.32,.68,h1(id+col*3.+4.)); bool two=h1(id+col*5.+6.)>.3; float y0=0.,y1=1.; if(two){ if(p.y<cutY) y1=cutY; else y0=cutY; }
  vec2 c=vec2(x0+x1,y0+y1)*.5, half_=vec2(x1-x0,y1-y0)*.5; float key=h2(vec2(col+id*3.,y0*7.+1.)); float d=roundBox((p-c)*asp(),half_*asp()-gap,.035);
  float zoom=mix(.34,.95,key)*(1.-.14*uKick*uAmount*h1(key+uKickSeed)); float big=max(half_.x,half_.y)*2.; vec2 at=(p-c)/big*zoom+mix(uFace,vec2(.5),smoothstep(.5,.95,zoom));
  vec3 v=meAgo(mirrorUv(at),floor(key*6.)*.16).rgb; if(uHasCrowd>.5&&key>.62) v=crowd(at); else if(key<.2) v=mesh(p*1.3+key*9.,uTravel+4.);
  else if(key<.42) v=ramp(smoothstep(.05,.9,luma(v)));
  float in_=smoothstep(.002,-.002,d); v+=uInk[3]*smoothstep(.008,0.,abs(d+.003))*.35*(.3+.7*p.y);
  return vec4(mix(uInk[0]*.35,v,in_),in_*.9);
}`,
  },
  {
    // Every movement leaves a fan of itself behind
    name: 'Trails', person: true, energy: 'any',
    code: `
vec4 scene(vec2 p){
  vec4 o=vec4(stage(p)*(uHasCrowd>.5?.3:.32),0.); float dir=int(uPick)%2==0?1.:-1., gap=.034+.035*uKick*uAmount+.012*uBass;
  for(int i=11;i>=1;i--){ float n=float(i); vec2 q=stand(p,dir*(n*gap-.12),1.04-.012*n); vec4 c=layer(q,min(floor((n*.075+uAgo)*30.),max(uFilled-1.,0.))); c.a*=inside(q); float a=cut(c.a), y=luma(c.rgb);
    o.rgb=mix(o.rgb,ramp(1.-n/12.5+(y-.5)*.45),a*.62*(1.-n/15.)); }
  vec4 m=me(stand(p,-dir*.12,1.05+.05*uKick*uAmount)); over(o,m.rgb,cut(m.a),1.); return o;
}`,
  },
  {
    // Different parts of the picture live at different times
    name: 'Time melt', person: false, energy: 'slow',
    code: `
vec4 scene(vec2 p){
  int k=int(uPick)%4; float d=k==0?p.y:k==1?abs(p.x-uFace.x)*1.6:k==2?length((p-uFace)*asp())*1.1:noise(p*2.5+uTravel*.3);
  float late=d*(.75+.6*uBass)+.12*uSnare*uAmount*(.5+.5*sin(p.y*12.)); vec4 c=meAgo(mirrorUv(p),late);
  return vec4(mix(c.rgb,ramp(luma(c.rgb)),clamp(d*.75,0.,.8)),.35);
}`,
  },
  {
    // The room seen through heavy glass spheres
    name: 'Orb', person: false, energy: 'any',
    code: `
vec4 scene(vec2 p){
  vec3 b=uHasCrowd>.5?crowd(p)*.35:mesh(p,uTravel+uPick)*.6; vec4 o=vec4(b,0.); vec2 q=(p-.5)*asp();
  for(int i=2;i>=0;i--){ float n=float(i), t=uTravel*(.35+.1*n)+n*2.6+uPick; vec2 c=i==0?vec2(.03*sin(t),.02*cos(t)):vec2(cos(t)*.62*wide(),sin(t*.8)*.27/snug());
    float R=snug()*(i==0?.37:.13+.03*n)*1.+snug()*((i==0?.05:.03)*uKick*uAmount+.015*uBass); vec2 v=(q-c)/R; float r=length(v); float in_=smoothstep(1.004,.99,r);
    o.rgb+=ramp(.7)*exp(-max(r-1.,0.)*7.)*(.16+.4*uKick*uAmount)*(1.-in_); if(r<1.01){ float z=sqrt(max(0.,1.-r*r)); vec2 lens=v*mix(.36,.62,pow(r,4.))*(i==0?1.:-1.2);
      vec2 at=lens/asp()*1.25+(i==0?uFace*.6+.2:vec2(.5)); float e=.05*pow(r,5.); vec3 g=vec3(meAgo(mirrorUv(at-v*e),n*.25).r,meAgo(mirrorUv(at),n*.25).g,meAgo(mirrorUv(at+v*e),n*.25).b);
      float fres=pow(1.-z,2.6); g=g*(1.-.55*fres)+ramp(.45+.5*(v.y*.5+.5))*fres*.8; g+=pow(max(dot(vec3(v,z),normalize(vec3(-.5,.65,.6))),0.),60.)*.8; over(o,g,in_,.9); } }
  return o;
}`,
  },
  {
    // One clean mirror line, slowly breathing
    name: 'Fold', person: false, energy: 'slow',
    code: `
vec4 scene(vec2 p){
  vec2 q=p; float w=.05*uBass*sin(p.y*6.+uTravel); q.x=.5-abs(p.x-.5+w*.4); float shift=uFace.x-.5+.17+.05*sin(uTravel*.4)-.07*uKick*uAmount;
  q=vec2(q.x*.8+shift,(p.y-.5)*.88+.5); vec4 c=meAgo(mirrorUv(q),abs(p.y-.5)*.35); return vec4(c.rgb,.5);
}`,
  },
  {
    // Tall glass columns sliding past each other
    name: 'Columns', person: false, energy: 'fast',
    code: `
vec4 scene(vec2 p){
  float n=max(2.,floor(float(3+int(uPick)%3)*wide()+.5)), id=floor(p.x*n), f=fract(p.x*n)-.5; float r=h2(vec2(id,uPick+floor(float(uBeat)/4.)));
  float slide=.05*sin(uTravel*.7+id*2.1)+.12*uKick*uAmount*(mod(id,2.)*2.-1.); vec2 h=vec2(.5/n*asp().x-.008,.47); float d=roundBox(vec2(f/n*asp().x,p.y-.5-slide*.35),h,.05);
  float z=mix(.4,.8,r); vec2 at=vec2(f/n*asp().x*z,(p.y-.5)*z)/asp()+uFace+vec2((r-.5)*.3,slide-.05); at.x+=f*f*f*.12;
  vec3 c=meAgo(mirrorUv(at),r*.6).rgb; if(uHasCrowd>.5&&r>.6) c=crowd(at); else if(r<.35) c=ramp(smoothstep(.05,.9,luma(c)));
  c*=.85+.3*smoothstep(-.5,.5,f); float in_=smoothstep(.002,-.002,d); c+=uInk[3]*smoothstep(.007,0.,abs(d+.003))*.3;
  vec3 b=mesh(p,uTravel+uPick)*.55; return vec4(mix(b,c,in_),in_*(r>.5?.9:.4));
}`,
  },
  {
    // A low sun behind the performer
    name: 'Sun', person: true, energy: 'any',
    code: `
vec4 scene(vec2 p){
  float g=h2(p*uRes+fract(uTime)*37.)-.5; vec2 q=(p-vec2(.5,.53))*asp(); float R=snug()*(.34+.05*uKick*uAmount+.02*uBass), r=length(q);
  vec3 back=uHasCrowd>.5?crowd(p)*.3:ramp((1.-p.y)*.36+g*.07); vec4 o=vec4(back,0.); float low=smoothstep(-R,R,q.y);
  o.rgb+=ramp(.6)*exp(-max(r-R,0.)*5.5)*(.32+.5*uKick*uAmount); over(o,ramp(.4+.62*low+g*.12),smoothstep(R+.002,R-.002,r)*smoothstep(-.1,.75,low+.25+g*.35),.35);
  vec2 s=stand(p,0.,1.1+.06*uKick*uAmount); vec4 m=me(s); float a=cut(m.a), y=smoothstep(.04,.9,luma(m.rgb)); over(o,mix(m.rgb,ramp(y*.9),.55),a,1.); return o;
}`,
  },
]
