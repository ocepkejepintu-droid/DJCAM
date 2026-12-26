/**
 * Built-in clips, drawn live instead of filmed: nothing to download, nothing to
 * license, and they move with the music. People can add real videos next to them.
 */
export const LOOPS = ['Aurora', 'Silk', 'Mercury', 'Spheres', 'Eclipse', 'Prism', 'Ribs', 'Embers'] as const

export const LOOP_CODE = `
uniform int uLoop; uniform float uTravel;
float gr(){ return h2(uv*uRes+fract(uTime)*29.)-.5; }
vec3 aurora(vec2 q){
  float v=0.; for(int i=0;i<4;i++){ float n=float(i); float x=q.x*1.1+.35*noise(vec2(q.y*1.6+n*4.,uTravel*.22+n)); float y=q.y-.32*sin(x*2.1+uTravel*(.2+.06*n)+n*1.8)+.1*n-.15;
    v+=exp(-y*y*mix(22.,7.,uBass))*(.3+.55*noise(vec2(x*3.+n*7.,uTravel*.3))); } return ramp(v*.42+.12*uKick+gr()*.05); }
vec3 silk(vec2 q){
  vec2 p=turn(.5)*q*1.5; float t=uTravel*.22; for(int i=1;i<4;i++){ float n=float(i); p.y+=.34/n*sin(p.x*1.5*n+t*1.4+n*1.9); p.x+=.2/n*sin(p.y*1.8*n-t+n); }
  float f=sin(p.y*5.2+uKick*.7), s=cos(p.y*5.2+uKick*.7); float lit=.5+.5*f; float fold=pow(max(s,0.),7.); return ramp(lit*lit*.7+gr()*.04)*(.25+.75*lit)+uInk[3]*fold*.28*lit; }
float pour(vec2 p){ float t=uTravel*.25; p+=.4*vec2(noise(p*1.4+t),noise(p*1.4-t+5.)); return noise(p*2.1+t*.5)+.45*noise(p*4.2-t)*(.6+uBass*.6); }
vec3 mercury(vec2 q){
  vec2 e=vec2(.012,0.); float h=pour(q); vec2 g=vec2(pour(q+e.xy)-pour(q-e.xy),pour(q+e.yx)-pour(q-e.yx))/.024; vec3 n=normalize(vec3(-g*(.42+.25*uKick),1.));
  float y=n.y*2.1+n.x*.9+h*.6; float v=.04+.55*pow(.5+.5*sin(y*3.6),3.)+.7*pow(.5+.5*sin(y*6.1+1.5),14.); vec3 c=mix(vec3(v),ramp(v),.5); return c+pow(max(dot(n,normalize(vec3(-.5,.6,.62))),0.),50.)*.8; }
vec3 spheres(vec2 q){
  vec3 c=mesh(uv,uTravel+20.)*.55; for(int i=0;i<6;i++){ float n=float(i), t=uTravel*(.16+.04*n)+n*1.7; vec2 at=vec2(sin(t)*.7*wide()/snug(),cos(t*.8+n)*.3/snug()); float R=(.09+.05*n*.55)*(1.+.22*uKick*h1(n+uKickSeed)); vec2 v=(q-at)/R; float r=length(v);
    c+=ramp(.65)*exp(-max(r-1.,0.)*5.)*.07*step(1.,r); if(r<1.02){ float z=sqrt(max(0.,1.-r*r)); vec2 b=uv-v*pow(r,3.)*.28; vec3 g=vec3(mesh(b*1.15,uTravel+20.).r,mesh(b,uTravel+20.).g,mesh(b*.87,uTravel+20.).b)*1.25; float f=pow(1.-z,2.4);
      g=g*(1.-.4*f)+ramp(.55+.4*v.y)*f*.85+pow(max(dot(vec3(v,z),normalize(vec3(-.5,.6,.62))),0.),70.); c=mix(c,g,smoothstep(1.,.985,r)); } } return c; }
vec3 eclipse(vec2 q){
  q-=vec2(.05*sin(uTravel*.2),-.02); float R=.29+.02*uKick, r=length(q), a=atan(q.y,q.x); float side=.5+.5*cos(a-1.1-uTravel*.12); float out_=max(r-R,0.);
  float ray=.75+.5*noise(vec2(a*3.,uTravel*.4))*noise(vec2(a*9.+4.,uTravel*.3)); float v=exp(-out_*(9.-3.5*uBass))*(.25+.85*side*side)*ray; vec3 c=ramp(v*(.86+.3*uKick)+gr()*.05)*(.15+v*1.1);
  float in_=smoothstep(R+.002,R-.003,r); vec3 body=uInk[0]*.25+ramp(.6)*pow(smoothstep(.6,1.,r/R),5.)*side*.7; c=mix(c,body,in_); return c+uInk[3]*smoothstep(.007,0.,abs(r-R))*pow(side,3.)*(.7+uKick*.6); }
vec3 prismatic(vec2 q){
  vec3 c=uInk[0]*.4; for(int i=0;i<5;i++){ float n=float(i); float a=-.5+n*.21+.12*sin(uTravel*.25+n*2.); vec2 d=turn(a)*(q-vec2(-.75,.42)); float w=(.02+.075*max(d.x,0.))*(1.+.7*uKick*h1(n+uKickSeed)); float b=exp(-d.y*d.y/(w*w))*smoothstep(-.1,.3,d.x);
    float t=.5+.5*d.y/w; vec3 spec=mix(ramp(.3+.7*t),.5+.5*cos(6.283*(t*.8+vec3(0.,.33,.67))),.35); c+=spec*b*(.2+.3*noise(vec2(d.x*2.-uTravel*.5,n)))*(.8+.6*uBass); } return c*2.6+gr()*.03; }
vec3 ribs(vec2 q){
  float n=11., f=fract(uv.x*n), id=floor(uv.x*n); float y=uv.y+.13*sin(id*.55+uTravel*.8)+.1*uKick*(h2(vec2(id,uKickSeed))-.3); float v=smoothstep(.0,1.,1.-abs(y-.5)*1.7)*(.45+.55*f)+.12*uBass;
  v*=.65+.5*noise(vec2(id*.35+uTravel*.3,y*1.5)); return ramp(v+gr()*.07)*(.7+.35*f)+uInk[3]*pow(f,14.)*v*.22; }
vec3 embers(vec2 q){
  vec3 c=mesh(uv*.8,uTravel*.7+50.)*.3; for(int l=0;l<4;l++){ float s=2.2+float(l)*1.6; vec2 g=q*s+vec2(uTravel*.12*float(l+1),-uTravel*(.18+.07*float(l))); vec2 id=floor(g); float r1=h2(id+float(l)*13.), r2=h2(id+7.+float(l)*5.);
    vec2 at=.5+.28*vec2(sin(uTravel*.6+r1*40.),cos(uTravel*.5+r2*40.)); float R=.03+.17*r1*r1, d=length(fract(g)-at); float on=step(.42,r2); float disc=smoothstep(R,R*(.72),d)*(.45+.55*smoothstep(0.,R,d));
    c+=ramp(.45+.5*r2)*disc*on*(.5+.9*uKick*step(.6,h2(id+uKickSeed))+.25*uBass)*(1.-R*3.); } return c; }
void main(){ vec2 q=(uv-.5)*asp()/snug(); vec3 c;
  if(uLoop==0) c=aurora(q); else if(uLoop==1) c=silk(q); else if(uLoop==2) c=mercury(q); else if(uLoop==3) c=spheres(q);
  else if(uLoop==4) c=eclipse(q); else if(uLoop==5) c=prismatic(q); else if(uLoop==6) c=ribs(q); else c=embers(q);
  o=vec4(clamp(c,0.,1.),0.); }`
