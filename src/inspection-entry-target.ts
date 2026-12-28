import {butcherPortalEligible} from "./butcher-portal.ts";
import {forgePortalEligible} from "./forge-portal.ts";
import {watchhousePortalEligible} from "./watchhouse-portal.ts";
import {farmsteadPortalFrame} from "./farmstead-portal.ts";
import type {ServiceEntrance} from "./settlement-service-entrance.ts";
import {beginInspection,INSPECTION_BODY,type InspectionCollision} from "./inspection-locomotion.ts";
import {inspectionHalo,inspectionTile} from "./inspection-view.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {featuresFor,tileAt,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {KEEP_PILOT,genericKeepDoorProjection} from "./keep-native-plan.ts";
import {certifiedChateauOwner,chateauDoorProjection} from "./chateau-native-plan.ts";

type SourcePoint=Readonly<{x:number;z:number}>;
type Shape={
  x:number; z:number; y:number; kind:string; code:string;
  yawRad?:number; widthM?:number; depthM?:number; entranceX?:number; entranceZ?:number; ownerId?:string;service?:string;serviceEntrance?:ServiceEntrance;fpsSupplement?:boolean;
};
type Footprint=Readonly<{feature:Shape; widthM:number; depthM:number; yaw:number}>;
type HousePlan=Readonly<{
  kind:"door"; code:string; door:SourcePoint; doorMidM:number;
  candidates:readonly SourcePoint[]; tiles:readonly Tile[];
}>;
type EntryPlan=HousePlan|Readonly<{kind:"open";outside:(p:SourcePoint)=>boolean}>|Readonly<{kind:"unavailable"}>;

const outsideMarginM=INSPECTION_BODY.radiusM*Math.SQRT2+.02;
const buildingKinds=new Set(["residence","service","keep","guard-post"]);
// The largest current structure is the 34 x 28 m keep. Its circumscribed
// radius is <23 m. A front-door stance is at most 9 m from a residence
// centre, so include nearby exclusion geometry without scanning the city.
const queryRadiusM=34, footprintTileLevel=13, maxQueryTiles=12;

function metricPoint(p:SourcePoint,site:Footprint) {
  const {feature:f,yaw}=site,u=sourceUnitsPerMetreAt(f.z);
  const dx=wrapSourceX(p.x-f.x)/u.x,dz=(p.z-f.z)/u.z;
  return {across:dx*Math.cos(yaw)-dz*Math.sin(yaw),front:dx*Math.sin(yaw)+dz*Math.cos(yaw)};
}
function contains(p:SourcePoint,site:Footprint,margin=0) {
  const c=metricPoint(p,site);
  return Math.abs(c.across)<=site.widthM*.5+margin&&Math.abs(c.front)<=site.depthM*.5+margin;
}

export function planInspectionEntry(focus:SourcePoint, features:readonly Shape[]):EntryPlan {
  const footprints:Footprint[]=features.flatMap(f=>{
    const {widthM,depthM,yawRad}=f;
    if(!buildingKinds.has(f.kind)||widthM===undefined||depthM===undefined||yawRad===undefined||
      ![f.x,f.z,f.y,widthM,depthM,yawRad].every(Number.isFinite)||
      widthM<=0||depthM<=0)return [];
    return [{feature:f,widthM,depthM,yaw:yawRad}];
  });
  const outside=(p:SourcePoint)=>!footprints.some(f=>contains(p,f,outsideMarginM));
  const inside=footprints.filter(f=>contains(focus,f));
  if(inside.length===0)return {kind:"open",outside};
  if(inside.length!==1)return {kind:"unavailable"};
  const site=inside[0], f=site.feature, barn=farmsteadPortalFrame(f),genericKeep=genericKeepDoorProjection(WORLD_SEED,f);
  if((f.kind!=="residence"&&!barn&&!watchhousePortalEligible(f)&&!forgePortalEligible(f)&&!butcherPortalEligible(f)&&!(f.kind==="keep"&&(f.code===KEEP_PILOT.id||certifiedChateauOwner(f.code)!==undefined||genericKeep!==undefined)))||f.entranceX===undefined||f.entranceZ===undefined||
    !Number.isFinite(f.entranceX)||!Number.isFinite(f.entranceZ))return {kind:"unavailable"};

  // Admit only actual native residence or certified service portal coordinates;
  // unsupported service and guard-post vicinity markers must not create a guess.
  const projected=certifiedChateauOwner(f.code)!==undefined?chateauDoorProjection(f):genericKeep;
  if(certifiedChateauOwner(f.code)!==undefined&&!projected)return {kind:"unavailable"};
  const portalSite=barn?{...site,widthM:2*barn.halfWidthM,depthM:2*barn.halfDepthM,yaw:site.yaw+barn.wallYaw}:site;
  const door=projected?{x:projected.x,z:projected.z}:{x:f.entranceX,z:f.entranceZ}, local=metricPoint(door,portalSite);
  if((barn&&Math.abs(local.across-barn.across)>1e-5)||Math.abs(local.front-portalSite.depthM*.5)>.025||
    Math.abs(local.across)>portalSite.widthM*.5-outsideMarginM)return {kind:"unavailable"};
  const u=sourceUnitsPerMetreAt(f.z), ox=Math.sin(portalSite.yaw)*u.x, oz=Math.cos(portalSite.yaw)*u.z;
  const candidates:SourcePoint[]=[], tiles=new Map<string,Tile>();
  // Short, ordered candidates on the exact door axis. These are camera
  // clearances rather than a new entrance, route, or permission.
  for(const standOffM of [2,2.65,3.35]){
    const p={x:wrapSourceX(door.x+ox*standOffM),z:door.z+oz*standOffM};
    if(!outside(p))continue;
    const tile=inspectionTile(p.x,p.z),ring=tile&&inspectionHalo(tile);
    if(!ring)continue;
    candidates.push(p);
    for(const t of ring)tiles.set(t.key,t);
  }
  return candidates.length
    ? {kind:"door",code:f.code,door,doorMidM:f.y+1.05,candidates,tiles:[...tiles.values()]}
    : {kind:"unavailable"};
}

/** Query the same settlement features as the tile emitter. This is called
 * only for the final zoom gesture, not for map pans or every rendered frame.
 * Include neighboring parent tiles if a footprint can cross their edge. */
export function inspectionEntryPlanAt(focus:SourcePoint):EntryPlan {
  if(!inspectionTile(focus.x,focus.z))return {kind:"unavailable"};
  const centre=tileForPosition(focus.x,focus.z,footprintTileLevel), side=2**centre.level,
    metric=sourceUnitsPerMetreAt(focus.z),
    minX=Math.floor((focus.x-centre.minX-queryRadiusM*metric.x)/centre.size),
    maxX=Math.floor((focus.x-centre.minX+queryRadiusM*metric.x)/centre.size),
    minZ=Math.floor((focus.z-centre.minZ-queryRadiusM*metric.z)/centre.size),
    maxZ=Math.floor((focus.z-centre.minZ+queryRadiusM*metric.z)/centre.size);
  if((maxX-minX+1)*(maxZ-minZ+1)>maxQueryTiles)return {kind:"unavailable"};
  const found=new Map<string,Shape>();
  for(let dz=minZ;dz<=maxZ;dz++)for(let dx=minX;dx<=maxX;dx++){
    if(centre.z+dz<0||centre.z+dz>=side)continue;
    const tile=tileAt(centre.level,(centre.x+dx+side)%side,centre.z+dz);
    for(const f of featuresFor(tile))if(buildingKinds.has(f.kind))found.set(f.code,f);
  }
  return planInspectionEntry(focus,[...found.values()]);
}

export type InspectionDoorCandidateReceipt = Readonly<{point:SourcePoint;footing:ReturnType<InspectionCollision["ground"]>|null;
  clearance:ReturnType<InspectionCollision["clear"]>|null;accepted:boolean}>;

export function beginDoorInspection(plan:HousePlan,frame:LocalRenderFrame,world:InspectionCollision,
  record?:(r:InspectionDoorCandidateReceipt)=>void) {
  const door=frame.sourceToRender(plan.door.x,plan.door.z);
  for(const p of plan.candidates){
    const stance=frame.sourceToRender(p.x,p.z),dx=(door.x-stance.x)*SCALE,dz=(door.z-stance.z)*SCALE;
    let footing:InspectionDoorCandidateReceipt["footing"]=null,clearance:InspectionDoorCandidateReceipt["clearance"]=null;
    const observed:InspectionCollision=record?{
      ground(...args){return footing=world.ground(...args);},
      clear(...args){return clearance=world.clear(...args);},
    }:world;
    const pose=beginInspection(stance.x*SCALE,stance.z*SCALE,Math.atan2(dx,-dz),observed);
    record?.({point:p,footing,clearance,accepted:Boolean(pose)});
    if(pose)return {...pose,pitch:Math.atan2(plan.doorMidM-pose.feet.y-INSPECTION_BODY.eyeHeightM,Math.hypot(dx,dz))};
  }
}
