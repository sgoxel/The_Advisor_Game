/** WP-S010-009-007 / #1379: presentation-only original wolf lunge.
 * +Z forward, metres; native actor root, health, hit and collision are unchanged.
 * Caller must provide an actual hostile attack opportunity, not camera proximity.
 */
import {wildWolfModel,type WolfTier} from "./wild-wolf-model.ts";
import {WOLF_ATTACK_WINDOW_TICKS} from "./wildlife-player-proximity.ts";
export const WOLF_ATTACK_POSES=["attack-crouch","attack-open","attack-leap","attack-bite","attack-land","attack-reset"] as const;
export type WolfAttackPose=typeof WOLF_ATTACK_POSES[number];
export const WOLF_ATTACK_CYCLE_TICKS=WOLF_ATTACK_WINDOW_TICKS;
export function wolfAttackPoseForState(tier:WolfTier,action:string,attackActive:boolean,elapsedAttackTicks:number):WolfAttackPose|undefined{
  if(tier!=="hero"||!attackActive||action!=="attack"||
    !Number.isSafeInteger(elapsedAttackTicks)||elapsedAttackTicks<0||elapsedAttackTicks>=WOLF_ATTACK_CYCLE_TICKS)return;
  // Six finite samples within one actual admitted native attack. Never wrap
  // a stale event: the next contact gets a new authoritative start tick.
  const t=elapsedAttackTicks;
  return t<1?"attack-crouch":t<3?"attack-open":t<5?"attack-leap":t<7?"attack-bite":t<9?"attack-land":"attack-reset";
}
type V=readonly [number,number,number];
type RGB=readonly [number,number,number];
type Ring=readonly [z:number,y:number,w:number,h:number];
const coat:RGB=[168,162,150],cream:RGB=[191,181,158],nose:RGB=[53,51,47],mouth:RGB=[45,34,34],teeth:RGB=[231,220,184],shadow:RGB=[102,100,94];
const sin=Math.sin,cos=Math.cos;
const shapes:Readonly<Record<WolfAttackPose,Readonly<{gape:number;lift:number;body:number;fore:number;hind:number}>>>={
  "attack-crouch":{gape:.04,lift:0,body:-.064,fore:0,hind:0},
  "attack-open":{gape:.28,lift:0,body:-.030,fore:0,hind:0},
  "attack-leap":{gape:.55,lift:.030,body:0,fore:.100,hind:.048},
  "attack-bite":{gape:.075,lift:.022,body:-.018,fore:.073,hind:.025},
  "attack-land":{gape:.02,lift:0,body:-.045,fore:0,hind:0},
  "attack-reset":{gape:.02,lift:0,body:0,fore:0,hind:0},
};
const cache=new Map<WolfAttackPose,ReturnType<typeof wildWolfModel>>();
function smooth(v:number){const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);}
export function wolfAttackModel(pose:WolfAttackPose):ReturnType<typeof wildWolfModel>{
  const cached=cache.get(pose);if(cached)return cached;
  const opt=shapes[pose];
  if(!opt)throw RangeError("Unknown attack pose");
  const stock=wildWolfModel("hero","stand");
  const p:number[]=[],colors:number[]=[];
  // Stock body/ears/eyes/tail/legs survive. Only the closed head loft is
  // replaced (stock 120 body tris, 120 head tris, then tail/ears/legs).
  const ground=(v:V):V=>{
    const [x,y,z]=v,upper=smooth(y/.48),paw=1-smooth(y/.34);
    // Actual actor/root does not move. Four paw contacts are elevated only
    // on the two cosmetic leap/bite poses; landing and crouch reach y=0.
    return [x,y+opt.lift+opt.body*upper+paw*(z>0?opt.fore:opt.hind),z];
  };
  function tri(a:V,b:V,c:V,color:RGB){
    for(const v of [a,b,c]){p.push(...ground(v));colors.push(...color,255);}
  }
  for(let t=0;t<stock.triangles;t++){
    if(t>=120&&t<240)continue;
    const i=t*9,o=t*12;
    tri([stock.positions[i],stock.positions[i+1],stock.positions[i+2]],
      [stock.positions[i+3],stock.positions[i+4],stock.positions[i+5]],
      [stock.positions[i+6],stock.positions[i+7],stock.positions[i+8]],
      [stock.colors[o],stock.colors[o+1],stock.colors[o+2]]);
  }
  // Closed low-poly head pieces, same original neck and eye arrangement.
  // A separate lower jaw overlaps the rear cranium at the hinge; the
  // genuine negative-space opening is between upper and lower muzzle.
  const jaw=(v:V):V=>{
    const [x,y,z]=v,dz=z-.329,dy=y-.606,c=cos(opt.gape),s=sin(opt.gape);
    return [x,.606+c*dy-s*dz,.329+s*dy+c*dz];
  };
  function loft(rings:readonly Ring[],material:(r:number,a:number)=>RGB,transform:(v:V)=>V=v=>v,sides=10){
    const point=([z,y,w,h]:Ring,i:number):V=>transform([w*cos((i%sides)*2*Math.PI/sides),y+h*sin((i%sides)*2*Math.PI/sides),z]);
    for(let r=0;r<rings.length-1;r++)for(let i=0;i<sides;i++){
      const a=point(rings[r],i),b=point(rings[r],i+1),c=point(rings[r+1],i+1),d=point(rings[r+1],i),col=material(r,(i+.5)*2*Math.PI/sides);
      tri(a,b,c,col);tri(a,c,d,col);
    }
    const a=rings[0],b=rings[rings.length-1];
    for(let i=0;i<sides;i++){
      tri(transform([0,a[1],a[0]]),point(a,i+1),point(a,i),material(0,0));
      tri(transform([0,b[1],b[0]]),point(b,i),point(b,i+1),material(rings.length-2,0));
    }
  }
  // Skull: original rear/head rings, terminating just behind mouth hinge.
  loft([[.212,.653,.064,.057],[.284,.665,.097,.075],[.348,.647,.076,.057]],
      (_,a)=>sin(a)<-.24?cream:sin(a)>.53?shadow:coat);
  // Upper muzzle and dark palate. Real muzzle including the dark stock nose.
  loft([[.327,.634,.059,.028],[.403,.627,.048,.026],[.477,.622,.038,.021],[.499,.617,.034,.018]],
      (r,a)=>r===2&&sin(a)>-.15?nose:sin(a)<-.25?mouth:coat);
  // Lower jaw remains connected at hinge in every key, including the lunge.
  loft([[.316,.606,.048,.022],[.374,.588,.052,.015],[.463,.581,.035,.012],[.485,.582,.026,.010]],
      (_,a)=>sin(a)>.20?mouth:cream,jaw,8);
  // Short triangular canine cones attached to palate/jaw, not floating.
  function fang(side:number,z:number,y:number,length:number,lower:boolean){
    const x=side*.027,base:V[]=[[x-.005,y,z-.005],[x+.005,y,z-.005],[x+.004,y,z+.005],[x-.004,y,z+.005]],
      tip:V=[x,y+length,z-.005],tr=lower?jaw:(v:V)=>v;
    // Winding is opposite for upper vs lower teeth.
    for(let i=0;i<4;i++){
      const a=tr(base[i]),b=tr(base[(i+1)%4]),c=tr(tip);
      if(lower)tri(a,c,b,teeth);else tri(a,b,c,teeth);
    }
  }
  for(const side of [-1,1]){
    fang(side,.446,.618,-.024,false);fang(side,.411,.589,.019,true);
  }
  const paws=stock.paws.map(ground);
  const m={positions:new Float32Array(p),colors:new Uint8Array(colors),triangles:p.length/9,paws};
  cache.set(pose,m);return m;
}
export const wolfAttackCacheSize=()=>cache.size;
