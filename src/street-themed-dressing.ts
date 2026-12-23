import { roadDistanceAt, type Road } from "./geography.ts";
import { marketPropRecipe, type MarketPropKind } from "./market-prop-art.ts";
import { MEDIEVAL_WORLD_PROP_RECIPES } from "./medieval-world-prop-recipes.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as M, wrapSourceX } from "./planet.ts";
import { metresToSource, sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { PROP_PHYSICS_PROFILES } from "./prop-physics-profile.ts";
import { ROAD_SHOULDER_M, roadWidthM } from "./road-dimensions.ts";
import type { SettlementExteriorPlan } from "./settlement-exterior.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, GENERATOR_VERSION, type featuresFor, type Tile } from "./world.ts";
import { planWorldPropOwner,type WorldPropAnchor,type WorldPropKind,type WorldPropRecipe } from "./world-prop-placement.ts";

type Feature=ReturnType<typeof featuresFor>[number];
type TileExtent=Pick<Tile,"key"|"minX"|"minZ"|"size">;
type Point=Readonly<{x:number;z:number}>;
type SupportedService="blacksmith"|"butcher";
type Model=Readonly<
 {family:"market";kind:MarketPropKind;variant:0|1}|
 {family:"medieval";kind:"barrel";variant:0|1}|
 {family:"natural";kind:"mine-ore-crate";variant:0|1}>;
const FORGE_ORE="mine-ore-crate",FORGE_SLOT="verge/left/0/delivery-crate";
const ore=MEDIEVAL_WORLD_PROP_RECIPES[FORGE_ORE];
export function streetDressingModelSize(art:Model):readonly [number,number,number]{
 switch(art.family){
  case "market":return marketPropRecipe(art.kind,art.variant).sizeM;
  case "medieval":return PROP_PHYSICS_PROFILES.barrel.sizeM;
  case "natural":return [ore.footprintM[0],ore.heightM,ore.footprintM[1]];
 }
}
export type StreetDressingReceipt=Readonly<Point & {id:string;ownerCode:string;routeCode:string;kind:WorldPropKind;
 model:Model; y:number; yaw:number; physics:"static-dressing"}>;
export type StreetDressingInput=Readonly<{
 seed:string; ownerCode:string; plan:SettlementExteriorPlan;
 /** Complete close-detail features for this exact tile (not a visible subset).
  * The pilot rejects any footprint near its edge instead of speculating
  * about a neighboring owner's pending geometry. */
 survey:{tile:TileExtent; features:readonly Feature[]};
 /** Existing canonical intersettlement road authority, not new route work. */
 roads:readonly Road[];
 /** Optional additional installed support veto (wet, unsupported or blocked).
  * For stable art use canonical conditions, never per-frame weather or camera. */
 vetoSupport?:(x:number,z:number)=>boolean;
}>;
const market={
 "delivery-crate":"stacked-goods","basket":"woven-basket","street-bench":"street-bench","signpost":"street-sign"
} as const satisfies Partial<Record<WorldPropKind,MarketPropKind>>;
type SupportedKind=keyof typeof market|"barrel";
const KINDS=["delivery-crate","barrel","signpost","street-bench","basket"] as const;
const recipes=Object.fromEntries(KINDS.map(k=>{
 const size=k==="barrel"?PROP_PHYSICS_PROFILES.barrel.sizeM:marketPropRecipe(market[k],0).sizeM;
 return [k,{width:size[0],depth:size[2],slopeMax:.15,variants:2} satisfies WorldPropRecipe];
})) as Record<SupportedKind,WorldPropRecipe>;
const model=(kind:SupportedKind,variant:0|1):Model=>kind==="barrel"?{family:"medieval",kind,variant}:{family:"market",kind:market[kind],variant};
const SERVICE:readonly SupportedService[]=["blacksmith","butcher"];
const CAP=5,NEIGHBOUR_METRES=12,PAVEMENT_METRES=1.8,BASE_PAD=.1;
const finite=(...n:number[])=>n.every(Number.isFinite);
const wrapDelta=(x:number,z:number)=>wrapSourceX(x-z);
const distance=(p:Point,a:Point,b:Point)=>{
 const dx=b.x-a.x,dz=b.z-a.z,v=dx*dx+dz*dz,t=v?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/v)):0;
 return Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);
};
function frame(origin:Point,heading:number){
 const metric=sourceUnitsPerMetreAt(origin.z),c=Math.cos(heading),s=Math.sin(heading);
 return {
  local(p:Point):Point{const e=wrapDelta(p.x,origin.x)/metric.x,n=(p.z-origin.z)/metric.z;return {x:e*c-n*s,z:e*s+n*c};},
  source(u:number,v:number):Point{return {x:wrapSourceX(origin.x+(u*c+v*s)*metric.x),z:origin.z+(-u*s+v*c)*metric.z};},
  metric,
 };
}
function rectDistance(p:Point,feature:Feature,width:number,depth:number,margin:number){
 const at=frame(feature,feature.yawRad??0).local(p);
 return Math.hypot(Math.max(0,Math.abs(at.x)-width/2-margin),Math.max(0,Math.abs(at.z)-depth/2-margin));
}
function blocks(p:Point,radius:number,f:Feature){
 if(f.kind==="street"||f.kind==="tree"||f.kind==="roadside-tree"||f.kind==="field"||f.kind==="garden"){
  // Street segments are reserved independently in full, including beyond
  // this tile. Plants/fields occupy only their actual emitted footing below.
  if(f.kind==="street")return false;
  if(f.kind==="field"||f.kind==="garden")return rectDistance(p,f,f.widthM??1,f.depthM??1,.25)<=radius;
 }
 const metric=sourceUnitsPerMetreAt(p.z),dx=wrapDelta(p.x,f.x)/metric.x,dz=(p.z-f.z)/metric.z;
 if(Math.hypot(dx,dz)>50)return false;
 if(f.kind==="street-joint")return Math.hypot(dx,dz)<=
  (Math.max((f.footprintWidth??0)*M,2.8)/2+(f.pavementWidth??0)*M+.32+radius);
 if(f.kind==="path")return rectDistance(p,f,f.widthM??(f.footprintWidth??0)*M,(f.length??0)*M,.40)<=radius;
 if(f.kind==="gate")return Math.hypot(dx,dz)<=8+radius;
 if(f.kind==="service"||f.kind==="residence"||f.kind==="guard-post"||f.kind==="keep"||f.kind==="park"){
  // Existing inn terraces, house cafes and service appendages are not
  // dressed over. No matching art is duplicated behind their facade.
  const margin=f.service==="inn"?5:f.shop?4:f.service==="guard-office"||f.service==="headman"?2:.65;
  return rectDistance(p,f,f.widthM??(f.footprintWidth??0)*M,f.depthM??(f.footprintDepth??0)*M,margin)<=radius;
 }
 if(f.kind==="tree"||f.kind==="roadside-tree")return Math.hypot(dx,dz)<=radius+.68;
 const w=f.widthM??(f.footprintWidth??0)*M,d=f.depthM??(f.footprintDepth??0)*M;
 return w>0&&d>0?rectDistance(p,f,w,d,.3)<=radius:Math.hypot(dx,dz)<=radius+1.4;
}

function sideRecipe(service:SupportedService,side:-1|1,row:number):SupportedKind{
 // Purpose-selected slots, then SEED-selected model variants in the owner
 // planner. Do not let a single RNG produce a street of identical crates.
 if(service==="blacksmith")return row===0?(side<0?"delivery-crate":"barrel"):row===1?(side<0?"basket":"signpost"):"street-bench";
 return row===0?(side<0?"basket":"delivery-crate"):row===1?(side<0?"barrel":"signpost"):"street-bench";
}

/** One exact, survey-bounded blacksmith/butcher frontage. No input structures
 * are changed, no new road/door, no movable bodies, and no camera dependence.
 * Missing route, attached owner or final support yields fewer props or none. */
export function streetDressingReceipts(input:StreetDressingInput):readonly StreetDressingReceipt[]{
 const {seed,ownerCode,plan,roads,vetoSupport,survey:{tile,features}}=input;
 if(!seed||seed!==plan.placeCode.split("/")[0]||!plan.placeId||!tile.key||!finite(tile.minX,tile.minZ,tile.size)||
   tile.size<=0||tile.size>8||features.length>2400||!plan.streets.length||!roads.length||plan.streets.some(street=>!Number.isFinite(street.width)||street.width<=0||street.points.length<2||street.points.some(p=>!finite(p.x,p.z))))return [];
 const possible=SERVICE.find(s=>ownerCode===`${seed}/${GENERATOR_VERSION}/F/${plan.placeId}/${plan.placeCode}/PLOT/${s.toUpperCase()}`);
 if(!possible)return [];
 const routeCode=`${seed}/${GENERATOR_VERSION}/F/${plan.placeId}/path/${plan.placeCode}/PLOT/${possible.toUpperCase()}`;
 const ownerMatches=features.filter(f=>f.code===ownerCode),pathMatches=features.filter(f=>f.code===routeCode);
 if(ownerMatches.length!==1||pathMatches.length!==1)return [];
 const [f]=ownerMatches,[route]=pathMatches;
 const entry=f.serviceEntrance;
 if(f.kind!=="service"||f.service!==possible||f.fpsSupplement||!entry||route.kind!=="path"||route.serviceEntrancePath!==true||
   !finite(f.x,f.y,f.z,f.widthM??NaN,f.depthM??NaN,f.yawRad??NaN,f.entranceX??NaN,f.entranceZ??NaN,
   entry.x,entry.z,entry.wallYaw,entry.width,entry.height,route.x,route.y,route.z,route.yawRad??NaN,route.length??NaN)||
   f.widthM!<4||f.depthM!<4||entry.width<.65||route.widthM!==1.2||
   route.footprintWidth!==metresToSource(1.2)||route.footprintDepth!==route.length)return [];
 const wall=frame(f,f.yawRad!),door={x:f.entranceX!,z:f.entranceZ!},expected=wall.source(entry.x,entry.z);
 const local=frame(door,route.yawRad!),axis=local.local(route),pathLength=route.length!*M;
 if(Math.hypot(wrapDelta(door.x,expected.x)/wall.metric.x,(door.z-expected.z)/wall.metric.z)>.006||
   Math.abs(axis.x)>.01||Math.abs(axis.z-pathLength/2)>.01||
   Math.cos(route.yawRad!-f.yawRad!-entry.wallYaw)<.65||pathLength<3.5||pathLength>=40)return [];
 const surveyContains=(p:Point,margin=0)=>{
  const cx=tile.minX+tile.size/2,dx=Math.abs(wrapDelta(p.x,cx)),u=local.metric;
  return dx+margin*u.x<tile.size/2&&p.z-margin*u.z>=tile.minZ&&p.z+margin*u.z<tile.minZ+tile.size;
 };
 if(!surveyContains(f)||!surveyContains(route))return [];
 const streetLanes=plan.streets.flatMap((street,index)=>{
  const width=Math.max(street.width*M,2.8)/2+(plan.kind==="city"||index===0?PAVEMENT_METRES:0)+.33;
  return street.points.slice(1).map((b,i)=>({a:local.local(street.points[i]),b:local.local(b),width}))
   .filter(({a,b,width})=>finite(a.x,a.z,b.x,b.z,width)&&width>0);
 });
 if(!streetLanes.length)return [];
 const roadCandidates=roads.filter(r=>!(r.maxZ<door.z-metresToSource(pathLength+16)||r.minZ>door.z+metresToSource(pathLength+16)));
 const nearby=features.filter(q=>q.code!==ownerCode&&finite(q.x,q.z)&&
  Math.hypot(wrapDelta(q.x,door.x)/local.metric.x,(q.z-door.z)/local.metric.z)<50);
 // Keep neighboring qualifying owners' frontage sectors apart. Both calls
 // exclude the other's broad path reserve, independent of tile/load order.
 const peerPaths=nearby.filter(q=>q.kind==="path"&&q.code!==routeCode&&q.serviceEntrancePath===true&&
   SERVICE.some(s=>q.code===`${seed}/${GENERATOR_VERSION}/F/${plan.placeId}/path/${plan.placeCode}/PLOT/${s.toUpperCase()}`));
 const anchorSpan=(Math.abs(Math.sin(entry.wallYaw))>.5?f.depthM!:f.widthM!)/2-.35,anchors:WorldPropAnchor[]=[];
 for(const side of [-1,1] as const)for(let row=0;row<3;row++){
  const kind=sideRecipe(possible,side,row),r=recipes[kind];
  const radius=Math.hypot(r.width/2+BASE_PAD,r.depth/2+BASE_PAD);
  const x=side*(1.78+row*1.15),z=pathLength*(.32+row*.10),point={x,z},world=local.source(x,z);
  if(Math.abs(x)+radius>anchorSpan||!surveyContains(world,NEIGHBOUR_METRES+radius)||Math.abs(x)-radius<.96||
    streetLanes.some(({a,b,width})=>distance(point,a,b)<width+radius)||
    roadCandidates.some(road=>roadDistanceAt(world.x,world.z,road,metresToSource(roadWidthM(road)/2+ROAD_SHOULDER_M+radius+.45))<
      metresToSource(roadWidthM(road)/2+ROAD_SHOULDER_M+radius+.45))||
    blocks(world,radius,f)||nearby.some(q=>blocks(world,radius,q))||
    peerPaths.some(q=>rectDistance(world,q,10,(q.length??0)*M,.55)<=radius))continue;
  anchors.push({key:`verge/${side<0?"left":"right"}/${row}/${kind}`,theme:"street",use:"frontage",
   x,z,heading:0,priority:3-row,allowed:[kind],alternatives:[[0,0]]});
 }
 const ground=(x:number,z:number)=>{
  const p=local.source(x,z);
  if(vetoSupport?.(p.x,p.z))return;
  const s=finalSurfaceAt(p.x,p.z),slope=finalSurfaceLocalSlopeAt(p.x,p.z);
  if(!s.walkable||s.water.kind!=="none"||s.deckHeight!==null||s.traversal!=="open"||
    s.reservedUse!==plan.placeCode||!finite(s.groundHeight,slope))return;
  return {y:s.groundHeight,slope,wet:false};
 };
 const placed=planWorldPropOwner({seed,owner:ownerCode,anchors,recipes,limit:CAP,ground,
  ownerBounds:{x0:-anchorSpan,z0:0,x1:anchorSpan,z1:pathLength},
  exclusions:[{x0:-.96,z0:0,x1:.96,z1:pathLength}]});
 // Replace one visual only after the entire original frontage passes.
 const forge=possible==="blacksmith"?plan.plots.find(p=>p.kind==="service"&&p.service==="blacksmith"&&
  ownerCode===`${seed}/${GENERATOR_VERSION}/F/${plan.placeId}/${p.id}`):undefined;
 const nativeForge=!!forge?.ownerId&&forge.ownerId.startsWith(plan.placeCode+"/RESIDENT/")&&
   f.ownerId===forge.ownerId&&route.ownerId===forge.ownerId&&placed.length===CAP&&
   new Set(placed.map(p=>p.kind)).size===CAP;
 const usesOre=(row:typeof placed[number])=>{
  if(!nativeForge||row.anchorKey!==FORGE_SLOT||row.kind!=="delivery-crate"||row.yaw!==0||
    !Number.isInteger(row.variant)||row.variant<0||row.variant>=ore.variants)return false;
  const source=recipes["delivery-crate"],[w,d]=ore.footprintM;
  if(w>source.width||d>source.depth||ore.heightM>marketPropRecipe("stacked-goods",0).sizeM[1])return false;
  const hx=w*.5+.08,hz=d*.5+.08;
  // Stay inside the stock reservation and require five fresh contacts for
  // the smaller solid bottom. Failure does not remove the stock crate.
  if(row.x-hx<row.bounds.x0||row.x+hx>row.bounds.x1||row.z-hz<row.bounds.z0||row.z+hz>row.bounds.z1||
    Math.abs(row.x)-hx<.96||row.z-hz<=0||row.z+hz>=pathLength)return false;
  const maxSlope=Math.min(.04,Math.tan(ore.maxSlopeDeg*Math.PI/180));
  return [[0,0],[-hx,-hz],[-hx,hz],[hx,-hz],[hx,hz]].every(([x,z])=>{
   const p=ground(row.x+x,row.z+z);
   return !!p&&p.slope>=0&&p.slope<=maxSlope&&Math.abs(p.y-row.y)<=.008;
  });
 };
 return placed.map(row=>{
  const variant=row.variant as 0|1;
  const visual:Model=usesOre(row)?{family:"natural",kind:FORGE_ORE,variant}:model(row.kind as SupportedKind,variant);
  return {...local.source(row.x,row.z),id:row.id,ownerCode,routeCode,kind:row.kind,
   model:visual,y:row.y,yaw:route.yawRad!,physics:"static-dressing"};
 });
}
