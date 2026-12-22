/**
 * Built-in clips, drawn live instead of filmed: nothing to download, nothing to
 * license, and they move with the music. People can add real videos next to them.
 */
export const LOOPS = ['Speaker', 'Vinyl', 'Highway', 'Countdown', 'City', 'Liquid', 'Lasers', 'Test card'] as const

export const LOOP_CODE = `
uniform int uLoop,uBeat; uniform float uTravel; uniform vec3 uSecond;
const float PI=3.14159;
float ring(float r,float at,float w){ return smoothstep(w,0.,abs(r-at)); }
float box(vec2 p,vec2 b){ vec2 d=abs(p)-b; return max(d.x,d.y); }
float seg(vec2 p,int n){ // seven-segment number, drawn with boxes
  int m=n==0?63:n==1?6:n==2?91:n==3?79:n==4?102:n==5?109:n==6?125:n==7?7:n==8?127:111; float d=9.; vec2 h=vec2(.1,.024),v=vec2(.024,.1);
  if((m&1)>0) d=min(d,box(p-vec2(0.,.25),h)); if((m&2)>0) d=min(d,box(p-vec2(.125,.125),v));
  if((m&4)>0) d=min(d,box(p-vec2(.125,-.125),v)); if((m&8)>0) d=min(d,box(p+vec2(0.,.25),h));
  if((m&16)>0) d=min(d,box(p-vec2(-.125,-.125),v)); if((m&32)>0) d=min(d,box(p-vec2(-.125,.125),v));
  if((m&64)>0) d=min(d,box(p,h)); return smoothstep(.004,-.004,d); }
vec3 speaker(vec2 q){
  q-=vec2(.12*sin(uTime*.23),0.); float r=length(q)*1.05, a=atan(q.y,q.x), k=uKick*.05+uBass*.012; vec3 c=vec3(.035)+.02*noise(q*240.);
  float light=.5+.5*sin(a+.9); c=mix(c,vec3(.13)+.1*light,smoothstep(.485,.48,r));
  for(int i=0;i<8;i++){ float s=float(i)*PI/4.+.39; c=mix(c,vec3(.5*light+.1),smoothstep(.013,.009,length(q*1.05-vec2(cos(s),sin(s))*.455))); }
  float rr=r-k; c=mix(c,vec3(.03),smoothstep(.43,.425,r)); float roll=sqrt(max(0.,1.-pow((r-.385)/.038,2.)));
  c+=roll*(.07+.35*pow(light,3.)); float cone=smoothstep(.35,.345,rr);
  c=mix(c,mix(uAccent*.5,uAccent,rr/.35)*(.2+.75*pow(.5+.5*sin(a*1.+2.6+rr*3.),1.5))*(.85+.15*sin(rr*170.)),cone);
  float cap=smoothstep(.125,.12,r-k*1.6); vec2 n=q/.13; c=mix(c,vec3(.06)+.8*pow(max(0.,dot(normalize(vec3(n,.8)),normalize(vec3(-.5,.7,.7)))),9.),cap);
  return c; }
vec3 vinyl(vec2 q){
  q=(q+vec2(.22,-.05))*.72; float r=length(q), a=atan(q.y,q.x), t=uTravel*1.6; vec3 c=mix(vec3(.09,.085,.08),vec3(.03),smoothstep(-.4,.5,q.x));
  float disc=smoothstep(.47,.467,r); float groove=.5+.5*sin(r*640.+sin(a*3.+t)*.8); float track=smoothstep(.0,.006,abs(fract(r*11.)-.5)*.09);
  float shine=pow(abs(cos(a-.7)),26.)+.6*pow(abs(cos(a+.9)),50.); vec3 v=vec3(.02)+shine*(.18+.5*groove*track)*mix(vec3(1.),uAccent,.35)+.03*groove;
  c=mix(c,v,disc); float label=smoothstep(.165,.163,r); vec2 l=mat2(cos(t),sin(t),-sin(t),cos(t))*q;
  vec3 paper=mix(uAccent,uSecond*1.4,step(.0,l.y)*step(.05,r)); paper=mix(paper,vec3(.95),step(abs(l.x),.09)*step(abs(l.y+.09),.012)+step(abs(l.x),.05)*step(abs(l.y+.115),.006));
  c=mix(c,paper,label); c=mix(c,vec3(0.),smoothstep(.009,.007,r));
  vec2 from=vec2(.62,.36),to=vec2(.27+.02*sin(uTime*2.),-.05+uKick*.012), d=to-from; float h=clamp(dot(q-from,d)/dot(d,d),0.,1.);
  float arm=length(q-from-d*h); c=mix(c,vec3(.75)*(.5+.5*h),smoothstep(.011,.008,arm)); c=mix(c,vec3(.85),smoothstep(.03,.027,length(q-to))*.9);
  return c; }
vec3 highway(vec2 q){
  q.y+=.02*uKick*sin(uTime*40.); float y=q.y-.08; vec3 c=mix(vec3(.01,.01,.03),uSecond*.7,exp(-abs(y)*7.));
  if(y<0.){ float z=.12/-y; float x=q.x*z; float go=uTravel*5.; c=vec3(.03)+.015*noise(vec2(x*40.,z*8.+go*4.));
    float lane=step(abs(abs(x)-.13),.012)*step(.5,fract(z*.8+go*.5)); lane+=step(abs(abs(x)-.42),.01); c+=lane*.75*exp(-z*.12); }
  for(int i=0;i<14;i++){ float f=fract(float(i)/14.+uTravel*.22), z=mix(9.,.35,f*f); float s=mod(float(i),2.)*2.-1.; float w=s*(.28+.05*h1(float(i)));
    vec2 at=vec2(w,-.1)/z*1.; float d1=length(q-vec2(0.,.08)-at-vec2(.035,0.)/z), d2=length(q-vec2(0.,.08)-at+vec2(.035,0.)/z); vec3 col=s>0.?vec3(1.,.08,.04):vec3(1.,.95,.8);
    c+=col*(.0011/z)/(d1*d1+.00006)*.05*(1.+uKick); c+=col*(.0011/z)/(d2*d2+.00006)*.05*(1.+uKick);
    vec2 lamp=vec2(s*.55,.34)/z; float g=length(q-vec2(0.,.08)-lamp); c+=uAccent*(.0016/z)/(g*g+.0001)*.05; }
  return c; }
vec3 countdown(vec2 q){
  float r=length(q), a=atan(q.x,q.y)/(2.*PI)+.5; float n=float(uBeat); vec3 paper=vec3(.78,.76,.7)*(.86+.14*noise(uv*9.+n)); 
  vec3 c=paper*mix(1.,.62,step(a,fract(uTravel*.7))); float ink=max(ring(r,.4,.005),ring(r,.34,.005)); ink=max(ink,step(abs(q.x),.002)+step(abs(q.y),.002));
  c=mix(c,vec3(.07),clamp(ink,0.,1.)); c=mix(c,vec3(.05),seg(q*(1.05-.2*uKick),8-uBeat%8+0));
  float hair=step(.9965,noise(vec2(uv.x*260.+floor(uTime*12.)*7.,uv.y*2.+floor(uTime*12.)))); c*=1.-.7*hair; c+=(h2(uv*uRes+uTime)-.5)*.12; return c; }
vec3 city(vec2 q){
  vec3 c=vec3(.01,.012,.03)+uSecond*.25*(q.y+.5);
  for(int l=3;l>=1;l--){ float d=float(l), s=1.6+d*1.3; vec2 g=q*s; g.x+=uTravel*.5/d+d*7.; float b=floor(g.x), hgt=(.1+.75*h2(vec2(b,d)))*s*.62;
    if(g.y<hgt-.42*s){ vec2 w=vec2(fract(g.x)*7.,g.y*9.), id=floor(w), f=fract(w); float lit=step(.62-.18*uBass,h2(id+b*31.+d+floor(uSnareSeed*step(.8,h2(id+b))))); 
      float pane=step(.18,f.x)*step(f.x,.82)*step(.25,f.y)*step(f.y,.8)*step(.06,fract(g.x))*step(fract(g.x),.94);
      c=vec3(.012,.014,.03)/d+pane*lit*mix(uAccent,vec3(1.,.93,.8),h2(id+b+4.))*(1.15/d)*(.75+.6*uKick*step(.7,h2(id+uKickSeed))); } }
  return c; }
vec3 liquid(vec2 q){
  vec2 p=q*1.7; float t=uTravel*.35; for(int i=1;i<5;i++){ float n=float(i); p+=vec2(.62/n*sin(n*p.y*1.7+t+n*2.1),.55/n*cos(n*p.x*1.9+t*1.2)); }
  float v=.5+.5*sin(p.x*2.2+p.y*1.3+uKick*1.6); float e=pow(abs(sin(p.x*3.+p.y*2.)),18.); vec3 c=mix(uSecond*.6,uAccent,smoothstep(.35,.95,v)); c=mix(c,vec3(.01),smoothstep(.4,.05,v)); return c+e*.75*v; }
vec3 lasers(vec2 q){
  vec3 c=uSecond*.16*(.4+noise(q*3.+vec2(uTravel*.3,0.))); for(int s=0;s<2;s++){ vec2 o=vec2(s==0?-.62:.62,.52), d=q-o; float a=atan(d.x*(s==0?1.:-1.),-d.y), r=length(d);
    float fan=.11+.05*uBass; float sway=sin(uTravel*.9+float(s))*.35+.6; float x=(a-sway)/fan; float id=floor(x+.5); float b=smoothstep(.055,.0,abs(x-id)*fan*r*6.)*step(abs(id),4.);
    b*=step(.35,h2(vec2(id+float(s)*9.,uKickSeed))); vec3 col=mod(id,2.)==0.?uAccent:vec3(.95); c+=col*b*(.45+.55*noise(d*7.+vec2(uTime,0.)))*(.65+.8*uKick); c+=col*.0009/(r*r+.0012); }
  return c; }
vec3 card(vec2 q){
  float x=uv.x*8.; float i=floor(x+uKick*1.5*step(.5,h1(uKickSeed+floor(uv.y*6.)))); vec3 c=vec3(mod(floor(i/2.),2.)<1.,mod(floor(i/4.),2.)<1.,mod(i,2.)<1.)*.75;
  if(uv.y<.26) c=vec3(floor(uv.x*10.)/9.); float r=length(q); vec3 disc=mix(uSecond,uAccent,step(.5,fract(q.y*14.+uTravel*.5))); disc=mix(disc,vec3(.95),step(abs(q.y),.055)); 
  disc=mix(disc,vec3(.04),step(abs(q.y),.035)*step(fract(q.x*(9.+20.*uBass)),.5)); c=mix(c,disc,smoothstep(.37,.367,r)); return c+ring(r,.375,.006); }
void main(){ vec2 q=(uv-.5)*vec2(uRes.x/uRes.y,1.); vec3 c;
  if(uLoop==0) c=speaker(q); else if(uLoop==1) c=vinyl(q); else if(uLoop==2) c=highway(q); else if(uLoop==3) c=countdown(q);
  else if(uLoop==4) c=city(q); else if(uLoop==5) c=liquid(q); else if(uLoop==6) c=lasers(q); else c=card(q);
  o=vec4(clamp(c,0.,1.),0.); }`
