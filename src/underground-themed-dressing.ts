import type {CaveMouthFootprint} from "./cave-mouth-approach.ts";
import {planCaveInterior, type CaveInteriorPlan} from "./cave-room-plan.ts";
import {planMineInterior} from "./mine-route-plan.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES,medievalWorldPropVariant,type MedievalWorldPropKind} from "./medieval-world-prop-recipes.ts";
import {fitMineGradePlane,MOSS_GRADE_RACK,SHALLOW_ORE_TUB,SHALLOW_WATER_PAIL} from "./mine-grade-rack.ts";
import {fitMossChockedCart,MOSS_CHOCKED_CART} from "./mine-chocked-handcart.ts";
import {planWorldPropOwner, type WorldPropAnchor, type WorldPropKind, type WorldPropRecipe} from "./world-prop-placement.ts";

export const UNDERGROUND_DRESSING_ZONE_LIMIT=3;
const RIM_SLOTS=12,ENTRY_DEPTH_M=6,EDGE_PAD_M=.12,MAX_PATH_PAD_M=.65;
type Point=readonly [x:number,z:number];
type Rect=Readonly<{x0:number;z0:number;x1:number;z1:number}>;
type Floor=Readonly<{owner:string;heightM:number;slope:number}>;

export type UndergroundDressingKeepout=Rect&Readonly<{
  kind:"rail"|"walking-lane"|"stair"|"light"|"portal"|"structure";
}>;
export type UndergroundDressingNativeSection=Readonly<{
  kind:"installed-underground-section"; interiorId:string; sectionId:string; outsideSurfaceKey:string; serial:number;
  /** Authoritative installed shell.ground in entrance-local metres. No exterior
   * terrain or generated centreline-only estimate should be wrapped here. */
  ground(x:number,z:number,enteredCaveId:string):Floor|undefined;
}>;
export type UndergroundDressingInput=Readonly<{
  seed:string; kind:"cave"|"mine"; mouth:CaveMouthFootprint; native:UndergroundDressingNativeSection;
  /** The same installed section revision certifies all known native fixtures.
   * Do not pass complete=true if rails/stairs/lights/route occupancy is unknown. */
  keepouts:Readonly<{
    interiorId:string;sectionId:string;serial:number;complete:boolean;rects:readonly UndergroundDressingKeepout[];
  }>;
}>;

const MODELS={
  "stone-cluster":"cave-nodule", "small-stalagmite":"cave-stalagmite", "gravel-fan":"cave-scree",
  "limestone-ridge":"cave-flowstone", "loose-boulder":"cave-split-rock",
  "handcart":"mine-handcart", "tool-rack":"mine-tool-rack", "ore-crate":"mine-ore-crate",
  "wood-support-offcut":"mine-workbench", "debris-pile":"mine-tailings",
} as const satisfies Partial<Record<WorldPropKind,MedievalWorldPropKind>>;
type Kind=keyof typeof MODELS;
type Model=typeof MODELS[Kind]|typeof MOSS_GRADE_RACK.model|typeof SHALLOW_ORE_TUB.model|typeof SHALLOW_WATER_PAIL.model|typeof MOSS_CHOCKED_CART.model;
export type UndergroundDressingReceipt=Readonly<{
  id:string;anchorKey:string;interiorId:string;sectionId:string;theme:"cave-natural"|"mine-worked";
  model:Model;variant:number;x:number;z:number;floorYM:number;yaw:number;
}>;
const CAVE=["stone-cluster","small-stalagmite","gravel-fan","limestone-ridge","loose-boulder"] as const satisfies readonly Kind[];
const MINE=["handcart","tool-rack","ore-crate","wood-support-offcut","debris-pile"] as const satisfies readonly Kind[];
const recipes=Object.fromEntries(Object.entries(MODELS).map(([k,m])=>{
  const authored=MEDIEVAL_WORLD_PROP_RECIPES[m], [width,depth]=authored.footprintM;
  return [k,{width,depth,slopeMax:Math.tan(authored.maxSlopeDeg*Math.PI/180),variants:authored.variants} satisfies WorldPropRecipe];
})) as Readonly<Record<Kind,WorldPropRecipe>>;
const KEEPOUT_KINDS=new Set(["rail","walking-lane","stair","light","portal","structure"]);
const unit=(h:number)=>(h+.5)/4294967296;
function hash(seed:string,id:string,tag:string){
  const s=JSON.stringify([seed,id,tag]);let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  h=Math.imul(h^h>>>16,0x7feb352d);h=Math.imul(h^h>>>15,0x846ca68b);
  return (h^h>>>16)>>>0;
}
function segmentDistance(p:Point,a:Point,b:Point){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz;
  if(len<=0)return Math.hypot(p[0]-a[0],p[1]-a[1]);
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len));
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
}
const hitsRect=(x:number,z:number,r:number,q:Rect)=>x+r>q.x0&&x-r<q.x1&&z+r>q.z0&&z-r<q.z1;
const validRect=(q:UndergroundDressingKeepout)=>KEEPOUT_KINDS.has(q.kind)&&
  [q.x0,q.x1,q.z0,q.z1].every(Number.isFinite)&&q.x0<q.x1&&q.z0<q.z1;

function linksFor(plan:CaveInteriorPlan){
  const rooms=new Map(plan.rooms.map(q=>[q.id,q]));
  return plan.links.flatMap(link=>{
    const from=rooms.get(link.from),to=rooms.get(link.to);
    if(!from||!to)return [];
    return [{a:[from.point[0],from.point[1]] as Point,b:[to.point[0],to.point[1]] as Point,width:link.widthM,link}];
  });
}

/** Entrance-local static art receipts only. The installed mouth and native
 * shell contact supply all authority. Derive rim slots from the existing
 * centreline and chamber radius; never accept loose caller guesses, infer an
 * underground owner from x/z alone, or change contact/rail/terrain data. */
export function planUndergroundThemedDressing(input:UndergroundDressingInput):readonly UndergroundDressingReceipt[]{
  const {mouth,seed,native,keepouts}=input;
  if(!seed||!mouth.interiorId||!mouth.outsideSurfaceKey||mouth.kind!=="installed-surface-mouth"||
     ![mouth.widthM,mouth.approachDepthM,mouth.thresholdHeightM].every(Number.isFinite)||mouth.approachDepthM<=0||
     (input.kind!=="cave"&&input.kind!=="mine")||
     native.kind!=="installed-underground-section"||native.interiorId!==mouth.interiorId||
     native.outsideSurfaceKey!==mouth.outsideSurfaceKey||typeof native.ground!=="function"||!Number.isSafeInteger(native.serial)||native.serial<=0||
     !keepouts.complete||keepouts.interiorId!==native.interiorId||keepouts.sectionId!==native.sectionId||
     keepouts.serial!==native.serial||keepouts.rects.length>32||!keepouts.rects.every(validRect))return [];

  const mine=input.kind==="mine"?planMineInterior(seed,mouth):undefined,
    plan=input.kind==="mine"?mine?.shell:planCaveInterior(seed,mouth);
  const room=plan?.rooms.find(r=>r.id===native.sectionId);
  if(!plan||!room||room.id===plan.entranceId||room.role==="threshold"||room.point[1]<ENTRY_DEPTH_M||
     // The timber haul tunnels and entry chamber remain unchanged.
     (mine&&room.id!==mine.workChamber))return [];
  const [cx,cz]=room.point,r=room.radiusM,theme=mine?"mine-worked":"cave-natural",
    links=linksFor(plan),arrival=links.find(p=>p.link.to===room.id);
  if(!arrival||links.length!==plan.links.length)return [];
  const heading=Math.atan2(arrival.b[0]-arrival.a[0],arrival.b[1]-arrival.a[1]);
  const minDepth=Math.max(ENTRY_DEPTH_M,mouth.approachDepthM+2.50);
  const exclusions=keepouts.rects.map(q=>({x0:q.x0-MAX_PATH_PAD_M,z0:q.z0-MAX_PATH_PAD_M,
    x1:q.x1+MAX_PATH_PAD_M,z1:q.z1+MAX_PATH_PAD_M}));

  const floors=new Map<string,Floor|undefined>();
  function floorAt(x:number,z:number){
    if(z<minDepth||Math.hypot(x-cx,z-cz)>r-EDGE_PAD_M)return undefined;
    const key=x+"/"+z;
    if(floors.has(key))return floors.get(key);
    const f=native.ground(x,z,mouth.interiorId);
    // Stock underground y here is relative to threshold; do not accept a
    // surface/facade hit or adjacent section's floor instead.
    const valid=f&&f.owner===room!.id&&Number.isFinite(f.heightM)&&f.heightM<=-.40&&
      Number.isFinite(f.slope)&&f.slope>=0&&f.slope<=1?f:undefined;
    floors.set(key,valid);
    return valid;
  }
  const anchors:WorldPropAnchor[]=[];
  const phase=unit(hash(seed,room.id,"rim-rotation"))*Math.PI*2;
  function clearance(x:number,z:number,radius:number,pathBuffer:number){
    return z-radius>=minDepth&&Math.hypot(x-cx,z-cz)+radius<=r-EDGE_PAD_M&&
      Math.hypot(x-cx,z-cz)-radius>=.67+pathBuffer&&
      links.every(e=>segmentDistance([x,z],e.a,e.b)>=e.width*.5+radius+pathBuffer)&&
      exclusions.every(q=>!hitsRect(x,z,radius,q));
  }
  for(let i=0;i<RIM_SLOTS;i++){
    const key=room.id+"/dressing-rim-v1/"+i;
    const theta=phase+(i+.33*unit(hash(seed,key,"along-rim")))*Math.PI*2/RIM_SLOTS;
    const pool=(mine?MINE:CAVE).map(k=>({k,rank:-Math.log(unit(hash(seed,key,k)))/MEDIEVAL_WORLD_PROP_RECIPES[MODELS[k]].weight}))
      .sort((a,b)=>a.rank-b.rank||(a.k<b.k?-1:a.k>b.k?1:0));
    for(const {k} of pool){
      const spec=MEDIEVAL_WORLD_PROP_RECIPES[MODELS[k]], recipe=recipes[k];
      // Includes the shared planner's .08m clearance AABB plus worst yaw.
      const c=Math.abs(Math.cos(heading)),s=Math.abs(Math.sin(heading));
      const radius=mine?Math.hypot((recipe.width*c+recipe.depth*s)/2+.08,(recipe.width*s+recipe.depth*c)/2+.08):
        Math.hypot(recipe.width,recipe.depth)*Math.SQRT1_2+.114;
      const line=r-radius-EDGE_PAD_M-.015;
      if(line<=0)continue;
      const x=cx+line*Math.cos(theta),z=cz+line*Math.sin(theta);
      if(!clearance(x,z,radius,spec.minPathBufferM))continue;
      const floor=floorAt(x,z);
      if(!floor||floor.slope>recipe.slopeMax||spec.heightM+.26>=room.clearanceM)continue;
      anchors.push({key,theme,use:mine?"work-edge":"ground",x,z,heading,
        priority:unit(hash(seed,key,"priority")),allowed:[k],alternatives:[[0,0]]});
      break;
    }
  }
  const owner=JSON.stringify([mouth.interiorId,room.id]);
  const placed=planWorldPropOwner({seed,owner,ownerBounds:{x0:cx-r,z0:Math.max(cz-r,minDepth),x1:cx+r,z1:cz+r},
    anchors,limit:UNDERGROUND_DRESSING_ZONE_LIMIT,exclusions,recipes,
    ground(x,z){const floor=floorAt(x,z);if(floor)return {y:floor.heightM,slope:floor.slope,wet:false};},
  });
  const rows:UndergroundDressingReceipt[]=placed.map(p=>({id:p.id,anchorKey:p.anchorKey,interiorId:mouth.interiorId,sectionId:room.id,theme,
    model:MODELS[p.kind as Kind],variant:p.variant,x:p.x,z:p.z,floorYM:p.y,yaw:p.yaw}));
  const moss=mouth.interiorId===MOSS_GRADE_RACK.interiorId,
    pilot=moss?MOSS_GRADE_RACK:SHALLOW_ORE_TUB,{x,z,model}=pilot;
  if(!mine||seed!==pilot.seed||mouth.interiorId!==pilot.interiorId||mine.variant!==(moss?"deep-braced":"shallow-braced")||
     cx!==0||Math.abs(cz-(moss?25.8:22.6))>1e-8||r!==(moss?3.5:2.85)||
     room.clearanceM!==(moss?3.75:3.30)||Math.abs(heading)>1e-8||
     !keepouts.rects.some(q=>q.kind==="portal")||keepouts.rects.filter(q=>q.kind==="rail").length<2||
     keepouts.rects.filter(q=>q.kind==="structure").length<6)return rows;
  const {minPathBufferM}=MEDIEVAL_WORLD_PROP_RECIPES[model];
  const radius=Math.hypot(pilot.widthM/2+.08,pilot.depthM/2+.08);
  // Same route/rim/fixture guards as ordinary dressing, preserving *all*
  // admitted placements during overlap checking. Never evict an obstacle.
  if(!clearance(x,z,radius,minPathBufferM)||placed.some(p=>hitsRect(x,z,radius,p.bounds)))return rows;
  const support=fitMineGradePlane(pilot,room.id,floorAt);
  if(!support)return rows;
  if(rows.length>=UNDERGROUND_DRESSING_ZONE_LIMIT){
    const i=rows.map(p=>p.model).lastIndexOf("mine-tailings");
    if(i<0)return rows; // Do not replace a non-tailings authored dressing item.
    rows.splice(i,1);
  }
  const key=room.id+(moss?"/surveyed-tool-rack-grade18-v1":"/surveyed-sample-tub-grade18-v1");
  rows.push({id:JSON.stringify([seed,owner,"theme-prop-v1",key]),anchorKey:key,interiorId:mouth.interiorId,
    sectionId:room.id,theme:"mine-worked",model,variant:medievalWorldPropVariant(seed,owner,key,model),
    x,z,floorYM:support.floorYM,yaw:0});
  // Only the surveyed shallow work chamber gains this small new companion.
  // Existing grade-matched ore tub and generic objects remain unchanged.
  if(!moss){
    const pail=SHALLOW_WATER_PAIL,pr=Math.hypot(pail.widthM/2+.08,pail.depthM/2+.08);
    if(rows.length>=UNDERGROUND_DRESSING_ZONE_LIMIT||seed!==pail.seed||mouth.interiorId!==pail.interiorId||
      pail.heightM+.26>=room.clearanceM||!clearance(pail.x,pail.z,pr,MEDIEVAL_WORLD_PROP_RECIPES[pail.model].minPathBufferM)||
      placed.some(p=>hitsRect(pail.x,pail.z,pr,p.bounds))||Math.hypot(pail.x-x,pail.z-z)<pr+radius)return rows;
    const fitPail=fitMineGradePlane(pail,room.id,floorAt);
    if(!fitPail)return rows;
    const pk=room.id+"/surveyed-water-pail-grade18-v1";
    rows.push({id:JSON.stringify([seed,owner,"theme-prop-v1",pk]),anchorKey:pk,interiorId:mouth.interiorId,
      sectionId:room.id,theme:"mine-worked",model:pail.model,variant:medievalWorldPropVariant(seed,owner,pk,pail.model),
      x:pail.x,z:pail.z,floorYM:fitPail.floorYM,yaw:0});
    return rows;
  }
  // Preserve the real rack and /1 pile. This deep-braced WORK socket is
  // relative to the native chamber, opposite the installed Moss rack, not
  // a raw world point or an allowance for generic steep-floor carts.
  if(!moss||seed!==MOSS_CHOCKED_CART.seed||mouth.interiorId!==MOSS_CHOCKED_CART.interiorId||
     rows.length!==UNDERGROUND_DRESSING_ZONE_LIMIT||!rows.some(p=>p.anchorKey===room.id+"/dressing-rim-v1/1"&&p.model==="mine-tailings"))
    return rows;
  const replace=rows.findIndex(p=>p.model==="mine-tailings"&&p.anchorKey===room.id+"/dressing-rim-v1/7");
  if(replace<0)return rows;
  const cart=MOSS_CHOCKED_CART,centre={x:cx+.60*r,z:cz+.50*r},
    cartRadius=Math.hypot(cart.widthM/2+.08,cart.depthM/2+.08),
    rackRadius=Math.hypot(pilot.widthM/2+.08,pilot.depthM/2+.08);
  if(cart.heightM+.26>=room.clearanceM||
     !clearance(centre.x,centre.z,cartRadius,MEDIEVAL_WORLD_PROP_RECIPES[cart.model].minPathBufferM)||
     placed.some(p=>hitsRect(centre.x,centre.z,cartRadius,p.bounds))||
     Math.hypot(centre.x-x,centre.z-z)<cartRadius+rackRadius)return rows;
  const fit=fitMossChockedCart(room.id,centre,floorAt);
  if(!fit)return rows;
  const cartKey=room.id+"/surveyed-chocked-handcart-grade18-v1";
  rows[replace]={id:JSON.stringify([seed,owner,"theme-prop-v1",cartKey]),anchorKey:cartKey,interiorId:mouth.interiorId,
    sectionId:room.id,theme:"mine-worked",model:cart.model,variant:medievalWorldPropVariant(seed,owner,cartKey,cart.model),
    ...centre,floorYM:fit.floorYM,yaw:0};
  return rows;
}
