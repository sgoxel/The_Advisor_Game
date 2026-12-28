import {householdFrontageArt} from "./household-frontage-art.ts";
import {places,roadDistanceAt,roads} from "./geography.ts";
import {marketPropRecipe} from "./market-prop-art.ts";
import {MEDIEVAL_POI_DRESSING_ART} from "./medieval-poi-dressing-art.ts";
import {sourceUnitsPerMetreAt,metresToSource} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import {residenceDressingRecipe} from "./residence-dressing-art.ts";
import {ROAD_SHOULDER_M,roadWidthM} from "./road-dimensions.ts";
import {settlementExteriorFor,settlementShopFor} from "./settlement-exterior.ts";
import {GLAZED_BASIN_ART_SIZE_M} from "./themed-art-metadata.ts";
import type {ThemedArtKey} from "./themed-art-geometry.ts";
import {featuresFor,finalSurfaceAt,finalSurfaceLocalSlopeAt,GENERATOR_VERSION,MAX_LEVEL,tileAt,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";

type Feature=ReturnType<typeof featuresFor>[number];
type Point=Readonly<{x:number;z:number}>;
type Season="spring"|"summer"|"autumn"|"winter";
type Stamp=Readonly<{tile:Tile;workerSeed:string;serial:number}>;
type Model="wood-crates"|"fuel-carrier"|"glazed-basin"|"woven-basket"|"water-barrel";
const BASIN=MEDIEVAL_POI_DRESSING_ART["offering-vessel"];
const RECIPES={
 "wood-crates":{family:"market",kind:"stacked-goods",sizeM:marketPropRecipe("stacked-goods",0).sizeM},
 "fuel-carrier":{family:"residence",kind:"hearth-tool-basket",sizeM:residenceDressingRecipe("hearth-tool-basket","worn").sizeM},
 "glazed-basin":{family:"poi",kind:"offering-vessel",sizeM:[BASIN.footprintM[0],BASIN.heightM,BASIN.footprintM[1]]},
 "woven-basket":{family:"market",kind:"woven-basket",sizeM:marketPropRecipe("woven-basket",0).sizeM},
 "water-barrel":{family:"medieval",kind:"barrel",sizeM:PROP_PHYSICS_PROFILES.barrel.sizeM},
} as const;
/** Visual-only household substitution after native owner, route and support
 * admission. SEED, season, side, location and resident identity never choose
 * whether an otherwise eligible domestic basin gets the matching art. */
export function domesticGlazedBasinArt(model:string,sizeM:readonly number[],variant:number):ThemedArtKey|undefined{
 if(model!=="glazed-basin"||(variant!==0&&variant!==1)||sizeM.length!==3||
    !GLAZED_BASIN_ART_SIZE_M.every((m,i)=>m===sizeM[i]))return;
 return {family:"medieval",kind:"wash-basin",variant};
}
const ALL=Object.keys(RECIPES) as Model[];
const SEASONS=["spring","summer","autumn","winter"] as const;
const OWNER_CAP=3, TILE_CAP=18, SURVEY_LEVEL=MAX_LEVEL-2, MAX_SURVEY_ROWS=18_000;
const PATH_HALF_M=.60, STREET_PAVEMENT_M=1.80, EDGE_PAD_M=.11, DOOR_HALF_CLEAR_M=1.16;
const MAX_NATIVE_REACH_M=50, PEER_REACH_M=22, MAX_SLOT_DEPTH_M=1.07, FLOOR_DELTA_M=.045;
export function residenceFrontageCurrent(row:ResidenceFrontageReceipt, stamp:Stamp|undefined){
 return Boolean(stamp&&stamp.workerSeed===WORLD_SEED&&stamp.workerSeed===row.workerSeed&&stamp.serial===row.serial&&
  stamp.tile.key===row.tileKey&&trueTile(stamp.tile,MAX_LEVEL)&&finite(row.x,row.z)&&
  row.x>=stamp.tile.minX&&row.x<stamp.tile.minX+stamp.tile.size&&row.z>=stamp.tile.minZ&&row.z<stamp.tile.minZ+stamp.tile.size);
}
const nativeRows=new Map<string,readonly Feature[]>();
const byPlace=new Map(places.map(p=>[p.code,p]));
const tol=.004;
export type ResidenceFrontageReceipt=Readonly<Point & {
 id:string;ownerCode:string;residentId:string;routeCode:string;tileKey:string;ownerTileKey:string;routeTileKey:string;serial:number;workerSeed:string;
 slot:string;model:Model;art:ThemedArtKey;season:Season;anchorYM:number;y:number;yaw:number;
 sizeM:readonly [number,number,number];physics:"static-dressing";
}>;
export type NativeResidenceFrontage=Omit<ResidenceFrontageReceipt,"serial">;
const finite=(...n:number[])=>n.every(Number.isFinite);
function h(...keys:string[]){
 const s=JSON.stringify(keys);let v=2166136261;
 for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);
 v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);
 return (v^(v>>>16))>>>0;
}
function frame(p:Point,yaw:number){
 const metric=sourceUnitsPerMetreAt(p.z),c=Math.cos(yaw),s=Math.sin(yaw);
 return {
  metric,
  local(q:Point):Point{const e=wrapSourceX(q.x-p.x)/metric.x,n=(q.z-p.z)/metric.z;return {x:e*c-n*s,z:e*s+n*c};},
  source(x:number,z:number):Point{return {x:wrapSourceX(p.x+(x*c+z*s)*metric.x),z:p.z+(-x*s+z*c)*metric.z};},
 };
}
function segmentDistance(p:Point,a:Point,b:Point){
 const x=b.x-a.x,z=b.z-a.z,l=x*x+z*z,t=l?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/l)):0;
 return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z);
}
function rectClear(p:Point,f:Feature,halfW:number,halfD:number,radius:number){
 const q=frame(f,f.yawRad??0).local(p);
 return Math.hypot(Math.max(0,Math.abs(q.x)-halfW),Math.max(0,Math.abs(q.z)-halfD))>radius;
}
function groundFixtureClear(p:Point,radius:number,f:Feature){
 switch(f.kind){
  case "street":return true; // Reserved independently along whole canonical curves.
  case "gate":return rectClear(p,f,0,0,8+radius);
  case "street-joint":return rectClear(p,f,0,0,((f.footprintWidth??0)*M)/2+(f.pavementWidth??0)*M+.3+radius);
  case "path":return rectClear(p,f,(f.widthM??(f.footprintWidth??0)*M)/2||PATH_HALF_M,(f.length??f.footprintDepth??0)*M/2,radius+.30);
  case "tree":case "roadside-tree":case "rock":return rectClear(p,f,0,0,radius+1.2);
  default:{
   const w=f.widthM??(f.footprintWidth??0)*M,d=f.depthM??(f.footprintDepth??0)*M;
   const keepout=f.shop||f.service==="inn"?5:(f.kind==="park"||f.service==="market"||f.service==="merchant")?1.5:.30;
   return w>0&&d>0?rectClear(p,f,w/2,d/2,radius+keepout):rectClear(p,f,0,0,radius+1.4);
  }
 }
}
function trueTile(t:Tile,wanted:number){
 if(t.level!==wanted||!Number.isInteger(t.x)||!Number.isInteger(t.z))return false;
 try{const q=tileAt(wanted,t.x,t.z);return q.key===t.key&&q.size===t.size&&q.minX===t.minX&&q.minZ===t.minZ;}
 catch{return false;}
}
function canonicalSurvey(parent:Tile):readonly Feature[]|undefined{
 const max=2**parent.level;
 if(parent.z<=0||parent.z+1>=max)return;
 const output=new Map<string,Feature>();
 for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  const t=tileAt(parent.level,(parent.x+i+max)%max,parent.z+j);
  let rows=nativeRows.get(t.key);
  if(!rows){
   rows=featuresFor(t,true);
   nativeRows.set(t.key,rows);
   if(nativeRows.size>27)nativeRows.delete(nativeRows.keys().next().value!);
  }
  for(const row of rows){
   if(output.has(row.code)||!finite(row.x,row.y,row.z))return;
   output.set(row.code,row);
  }
  if(output.size>MAX_SURVEY_ROWS)return;
 }
 return [...output.values()];
}
function ownerMark(row:Feature){
 if(row.kind!=="residence"||row.fpsSupplement||row.shop||!row.ownerId||!row.house||
    !finite(row.widthM??NaN,row.depthM??NaN,row.yawRad??NaN,row.entranceX??NaN,row.entranceZ??NaN)||
    row.widthM!<4||row.widthM!>16||row.depthM!<4||row.depthM!>18)return;
 const match=/^(.*)\/RESIDENT\/([0-9]+)$/.exec(row.ownerId);
 if(!match)return;
 const place=byPlace.get(match[1]),index=Number(match[2]),plot=match[1]+"/RESIDENCE/"+match[2];
 if(!place||!Number.isSafeInteger(index)||settlementShopFor(place,index)||
    row.code!==[WORLD_SEED,GENERATOR_VERSION,"F",place.id,plot].join("/"))return;
 const expected=frame(row,row.yawRad!).source(0,row.depthM!/2);
 if(Math.hypot(wrapSourceX(row.entranceX!-expected.x),(row.entranceZ!-expected.z))*M>tol)return;
 return {place,route:[WORLD_SEED,GENERATOR_VERSION,"F",place.id,"path",plot].join("/")};
}

/** Source-only, bounded owner planning. Canonical survey is sampled internally,
 * never accepted from a camera, arbitrary coordinate, or partial fixture list.
 * Call after a fine tile's stock geometry capture; caller must retire stale rows
 * with that same tile/worker/serial, and require enabled stock geometry at both
 * ownerTileKey and routeTileKey. Heights are measured ground and mesh centre. */
type FrontageOptions=Readonly<{season?:Season;settlementCode?:string;vetoSupport?:(x:number,z:number)=>boolean}>;
export function residenceFrontageReceipts(input:FrontageOptions&Readonly<{stamp:Stamp}>):readonly ResidenceFrontageReceipt[]{
 const {stamp:{tile,workerSeed,serial},season,settlementCode,vetoSupport}=input;
 if(!Number.isSafeInteger(serial)||serial<1)return [];
 return nativeResidenceFrontage({tile,workerSeed,season,settlementCode,vetoSupport}).map(row=>({...row,serial}));
}
/** Detached worker rows are bound to the real installed serial only by the
 * accepting tile cache after the exact seed and native snapshot match. */
export function nativeResidenceFrontage(input:FrontageOptions&Readonly<{tile:Tile;workerSeed:string}>):readonly NativeResidenceFrontage[]{
 const {tile,workerSeed,season=SEASONS[h(WORLD_SEED,"residence-season")%4],settlementCode,vetoSupport}=input;
 if(workerSeed!==WORLD_SEED||!trueTile(tile,MAX_LEVEL)||!SEASONS.includes(season))return [];
 const parent=tileForPosition(tile.minX+1,tile.minZ+1,SURVEY_LEVEL),features=canonicalSurvey(parent);
 if(!features)return [];
 const byCode=new Map(features.map(f=>[f.code,f]));
 const localRoads=roads.filter(r=>r.maxZ>=tile.minZ-4&&r.minZ<=tile.minZ+tile.size+4);
 const output:NativeResidenceFrontage[]=[];
 for(const home of features.filter(f=>f.kind==="residence"&&f.x>=tile.minX-1.6&&f.x<=tile.minX+tile.size+1.6&&f.z>=tile.minZ-1.6&&f.z<=tile.minZ+tile.size+1.6)){
  const mark=ownerMark(home);
  if(!mark||(settlementCode!==undefined&&mark.place.code!==settlementCode))continue;
  const path=byCode.get(mark.route);
  if(!path||path.kind!=="path"||path.serviceEntrancePath||path.ownerId!==home.ownerId||
     !finite(path.yawRad??NaN,path.length??NaN)||path.length!*M<1.2||path.length!*M>=40||
     path.footprintWidth!==metresToSource(1.2)||path.footprintDepth!==path.length)continue;
  const door={x:home.entranceX!,z:home.entranceZ!},axis=frame(door,path.yawRad!),ap=axis.local(path),pathDepth=path.length!*M;
  if(Math.abs(ap.x)>.01||Math.abs(ap.z-pathDepth/2)>.01||Math.cos(path.yawRad!-home.yawRad!)<.65)continue;
  const plan=settlementExteriorFor(mark.place),local=frame(door,home.yawRad!),width=home.widthM!,near=local.metric;
  const candidates=features.filter(row=>row!==home&&Math.abs(wrapSourceX(row.x-door.x))<=MAX_NATIVE_REACH_M*near.x&&
    Math.abs(row.z-door.z)<=MAX_NATIVE_REACH_M*near.z);
  // Geometry-only peer reservation: no iteration-order dependency even when
  // the other resident's own choices or current worker upload are unknown.
  const peers=candidates.filter(r=>r.kind==="residence"&&finite(r.yawRad??NaN,r.entranceX??NaN,r.entranceZ??NaN,r.widthM??NaN)&&
    Math.hypot(wrapSourceX(r.x-home.x)/near.x,(r.z-home.z)/near.z)<PEER_REACH_M);
  const av=frame(door,0),streets=plan.streets.flatMap(s=>s.points.slice(1).map((end,i)=>({
    a:av.local(s.points[i]),b:av.local(end),half:Math.max(s.width*M,2.8)/2+STREET_PAVEMENT_M+.28,
  })));
  if(!streets.length)continue;
  const support=(p:Point)=>{if(vetoSupport?.(p.x,p.z))return;const s=finalSurfaceAt(p.x,p.z);
   return s.walkable&&s.water.kind==="none"&&s.deckHeight===null&&s.traversal==="open"&&s.reservedUse===mark.place.code&&
    finite(s.groundHeight)&&finalSurfaceLocalSlopeAt(p.x,p.z)<=.13?s.groundHeight:undefined;};
  const seasonOrder:Record<Season,readonly Model[]>={
   spring:["glazed-basin","woven-basket","wood-crates","fuel-carrier","water-barrel"],
   summer:["water-barrel","woven-basket","glazed-basin","wood-crates","fuel-carrier"],
   autumn:["wood-crates","woven-basket","fuel-carrier","water-barrel","glazed-basin"],
   winter:["fuel-carrier","wood-crates","water-barrel","woven-basket","glazed-basin"],
  };
  const used=new Set<Model>(),settled:{x:number;z:number;r:number}[]=[];
  const seedShift=h(WORLD_SEED,home.code,"frontage-side"),side=(seedShift&1)?1:-1;
  for(const [ordinal,[sign,inset]] of ([[side,.62],[-side,.62],[side,1.54],[-side,1.54]] as const).entries()){
   if(settled.length===OWNER_CAP)break;
   const options=seasonOrder[season];
   const lead=(h(WORLD_SEED,home.code,season,String(ordinal))+(ordinal<2?0:1))%(ordinal<2?3:ALL.length);
   for(let m=0;m<options.length;m++){
    const model=options[(lead+m)%options.length];if(used.has(model))continue;
    const r=RECIPES[model],sizeM=r.sizeM,[w,,d]=sizeM,rad=Math.hypot(w/2+EDGE_PAD_M,d/2+EDGE_PAD_M);
    const x=sign*(width/2-inset),z=.28+d/2,p=local.source(x,z),distance=av.local(p);
    if(Math.abs(x)-w/2<DOOR_HALF_CLEAR_M||Math.abs(x)+w/2>width/2-.07||z+d/2>MAX_SLOT_DEPTH_M||
       settled.some(other=>Math.hypot(x-other.x,z-other.z)<other.r+rad)||
       // 50 physical metres of complete neighboring coverage on every side.
       Math.abs(wrapSourceX(p.x-(parent.minX+parent.size/2)))+MAX_NATIVE_REACH_M*near.x>=parent.size*1.5||
       Math.abs(p.z-(parent.minZ+parent.size/2))+MAX_NATIVE_REACH_M*near.z>=parent.size*1.5||
       streets.some(s=>segmentDistance(distance,s.a,s.b)<s.half+rad)||
       plan.gates.some(g=>Math.hypot(wrapSourceX(g.x-p.x)/near.x,(g.z-p.z)/near.z)<8+rad)||
       localRoads.some(road=>{const clearance=metresToSource(roadWidthM(road)/2+ROAD_SHOULDER_M+rad+.40);
        return roadDistanceAt(p.x,p.z,road,clearance)<clearance;})||
       candidates.some(row=>!groundFixtureClear(p,rad,row))||
       peers.some(peer=>{
        const q=frame({x:peer.entranceX!,z:peer.entranceZ!},peer.yawRad!).local(p);
        return Math.abs(q.x)<=peer.widthM!/2+rad&&q.z>=-rad&&q.z<=MAX_SLOT_DEPTH_M+rad;
       }))continue;
    const ys=[x-w/2,x,x+w/2].flatMap(a=>[z-d/2,z,z+d/2].map(b=>support(local.source(a,b))));
    if(ys.some(y=>y===undefined))continue;
    const heights=ys as number[],anchorYM=heights[4];
    if(Math.max(...heights)-Math.min(...heights)>FLOOR_DELTA_M)continue;
    // Settle the owner's choices before fine-tile filtering; two adjacent
    // tiles compute the same slots/variants and each emits only its own centre.
    settled.push({x,z,r:rad});used.add(model);
    if(tileForPosition(p.x,p.z).key===tile.key){
     const slot=(sign>0?"right":"left")+"/"+inset,variant=(h(WORLD_SEED,home.code,slot,season)&1) as 0|1;
     // Only change art after the unchanged ownership, access and nine contacts.
     // Household art never changes a shrine offering or creates a new slot.
     const art:ThemedArtKey=domesticGlazedBasinArt(model,sizeM,variant)??
      householdFrontageArt(model,sizeM,variant)??({family:r.family,kind:r.kind,variant} as ThemedArtKey);
     output.push({...p,id:JSON.stringify([WORLD_SEED,home.code,"frontage-v1",slot]),ownerCode:home.code,residentId:home.ownerId!,
      routeCode:path.code,tileKey:tile.key,ownerTileKey:tileForPosition(home.x,home.z).key,routeTileKey:tileForPosition(path.x,path.z).key,
      workerSeed,slot,model,art,
      season,sizeM,anchorYM,y:anchorYM+sizeM[1]/2,yaw:home.yawRad!,physics:"static-dressing"});
    }
    break;
   }
  }
 }
 return output.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).slice(0,TILE_CAP);
}
