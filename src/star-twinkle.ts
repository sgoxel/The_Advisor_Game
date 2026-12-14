/** View-independent brightness variation on the existing celestial panorama.
 * Keep the procedural selection in RA/dec texture coordinates, not screen pixels. */
const GRID_X = 128, GRID_Y = 64, HASH_PERIOD = 97;
const DAYLESS_PERIOD_S = 60, STRENGTH = .24, TAU = Math.PI * 2;
const LOW = .30, HIGH = .66, SELECTED = 31;
const EDGE0 = .04, EDGE1 = .20;
const wrap = (n:number,m:number) => ((n % m) + m) % m;
const fract = (n:number) => n - Math.floor(n);
const smooth=(a:number,b:number,x:number)=>{
 const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);
};
export function starTwinklePhase(realEquivalentSeconds:number):number {
 return Number.isFinite(realEquivalentSeconds) ? wrap(realEquivalentSeconds,DAYLESS_PERIOD_S)/DAYLESS_PERIOD_S : 0;
}
export function starTwinkleUniform(tick:number,timeScale:number,reducedMotion:boolean):readonly [number, number] {
 return [starTwinklePhase(tick/Math.max(1,timeScale)),reducedMotion?0:STRENGTH] as const;
}
export function starTwinkleGain(u:number,v:number,peak:number,phase:number,amount:number):number {
 if(amount<=0||peak<=LOW)return 1;
 const x=fract(u)*GRID_X, y=Math.min(Math.max(v,0),.999999)*GRID_Y;
 const i=Math.floor(x), j=Math.floor(y);
 const k=(i*17+j*41+i*j*7)%HASH_PERIOD;
 if(k>=SELECTED)return 1;
 const fx=fract(x),fy=fract(y),edge=Math.min(fx,1-fx,fy,1-fy);
 const s=.5+.5*Math.sin(TAU*(phase*(9+k%6)+k/HASH_PERIOD));
 return 1+amount*s*s*smooth(LOW,HIGH,peak)*smooth(EDGE0,EDGE1,edge);
}
export const starTwinkleGLSL=`
float starTwinkleGain(vec2 uv,float peak,vec2 clock){
 if(clock.y<=0.||peak<=${LOW})return 1.;
 vec2 p=vec2(fract(uv.x),clamp(uv.y,0.,.999999))*vec2(${GRID_X}.,${GRID_Y}.);
 vec2 i=floor(p),f=fract(p);
 float k=mod(i.x*17.+i.y*41.+i.x*i.y*7.,${HASH_PERIOD}.);
 if(k>=${SELECTED}.)return 1.;
 float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));
 float s=.5+.5*sin(6.28318530718*(clock.x*(9.+mod(k,6.))+k/${HASH_PERIOD}.));
 return 1.+clock.y*s*s*smoothstep(${LOW},${HIGH},peak)*smoothstep(${EDGE0},${EDGE1},e);
}`;
export const starTwinkleWGSL=`
fn starTwinkleGain(uv:vec2f,peak:f32,clock:vec2f)->f32{
 if(clock.y<=0.||peak<=${LOW}){return 1.;}
 let p=vec2f(fract(uv.x),clamp(uv.y,0.,.999999))*vec2f(${GRID_X}.,${GRID_Y}.);
 let i=floor(p);let f=fract(p);
 let k=f32((i32(i.x)*17+i32(i.y)*41+i32(i.x)*i32(i.y)*7)%${HASH_PERIOD});
 if(k>=${SELECTED}.){return 1.;}
 let e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));
 let s=.5+.5*sin(6.28318530718*(clock.x*(9.+f32(i32(k)%6))+k/${HASH_PERIOD}.));
 return 1.+clock.y*s*s*smoothstep(${LOW},${HIGH},peak)*smoothstep(${EDGE0},${EDGE1},e);
}`;
