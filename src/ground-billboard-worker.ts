import {borderWatchtowerGrassGuard} from "./border-watchtower-grass.ts";
import {marshReleaseOwner,fungalForestReleaseOwner} from "./forest-biome-release.ts";
/** Decorative billboard placements and biome tint. No tile, fauna or resident
 * simulation writes. Never use these sprites as solid features. */
import {WORLD_SEED} from "./config.ts";
import {terrainTint} from "./geometry-core.ts";
import {makeBillboardPlacementGuard} from "./billboard-placement-guard.ts";
import {billboardFitsGround,heroGroundCoverForTile} from "./hero-ground-cover.ts";
import {billboardGuardRadius,paletteBillboardRoots,wideGrassGuardRadius,type BillboardGround} from "./ground-billboard-data.ts";
import {tileForPosition,type Tile} from "./world.ts";
import {tilePatchOrigin} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,positionToEnu,sourceToLonLat} from "./planet.ts";
import {createForestBillboardWorkerCache,type ForestBillboardWork,type ForestBillboardReply} from "./forest-billboard-work.ts";

export type GroundBillboardResult=ReturnType<typeof paletteBillboardRoots>;
export type GroundBillboardRequest=Readonly<{id:number;serial:number;tile:Tile;terrain:BillboardGround;speculative?:true}>;
export type GroundBillboardReply=Readonly<{
 id:number;serial:number;key:string;seed:string;result:GroundBillboardResult|null;
}>;
// Only render receipts from current, actual detail terrain.
function build(q:GroundBillboardRequest):GroundBillboardResult|null{
 const t=q.tile,{positions,indices,colors}=q.terrain;
 if(t.size!==2||t.level!==17||!Number.isSafeInteger(t.minX)||!Number.isSafeInteger(t.minZ)||
   !(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||!(colors instanceof Uint8Array)||
   !indices.length||indices.length%3||positions.length%3||colors.length*3!==positions.length*4||
   positions.byteLength+indices.byteLength+colors.byteLength>512*1024)return null;
 const native=tileForPosition(t.minX+t.size/2,t.minZ+t.size/2);
 if(native.key!==t.key||native.minX!==t.minX||native.minZ!==t.minZ)return null;
 const guard=makeBillboardPlacementGuard(t),blocked=borderWatchtowerGrassGuard(t,guard.blocked);
 const roots=heroGroundCoverForTile(t,undefined,blocked,guard.settlementCoverAt).plants.slice(0,720)
  .map(plant=>{
   const rgb=terrainTint(plant.x,plant.z,t.size,plant.y,0,true);
   if(plant.kind!=="grass")return {...plant,rgb};
   const radius=wideGrassGuardRadius(plant);
   const wideGrassSafe=radius<=billboardGuardRadius(plant)||
    billboardFitsGround(plant,undefined,blocked,guard.settlementCoverAt,undefined,radius);
   return {...plant,rgb,wideGrassSafe};
  });
 const origin=tilePatchOrigin(t);
 return paletteBillboardRoots(roots,t,q.terrain,root=>{
  const ll=sourceToLonLat(root.x,root.z), enu=positionToEnu({...ll,elevation:0},origin);
  return [enu.east/M,-enu.north/M];
 },M);
}
const forestCache=createForestBillboardWorkerCache(WORLD_SEED);
let forestSources:Promise<Parameters<typeof forestCache.run>[1]>|undefined;
function nativeForestSources(){
 return forestSources??=Promise.all([import("./forest-dressing-native.ts"),import("./forest-cover.ts"),import("./marsh-driftwood-placement.ts"),import("./forest-fungal-runtime.ts")])
  .then(([native,{forestCoverForTile},marsh,fungal])=>({capture:native.captureNativeForestShrubs,plan:(tile,source)=>{
    const rows=native.planNativeForestThemedDressing(tile,source,"native-stand",true),candidate=marshReleaseOwner(WORLD_SEED,tile)?marsh.prepareMarshDriftwoodCandidate(tile,source,rows):undefined;
    return candidate?rows.map(r=>r.id===candidate.id?{...r,marsh:candidate}:r):rows;},
    fungal:(tile,source,rows)=>fungalForestReleaseOwner(WORLD_SEED,tile)?fungal.prepareForestFungal(tile,source,rows):undefined,targetHasTree:tile=>forestCoverForTile(tile).patches.length>0}));
}
self.onmessage=async(event:MessageEvent<GroundBillboardRequest|ForestBillboardWork>)=>{
 const q=event.data;
 if("kind" in q){
  try{self.postMessage(forestCache.run(q,await nativeForestSources()));}
  catch{self.postMessage({kind:"forest",id:q.id,seed:WORLD_SEED,key:q.tile.key,serial:q.serial,stamp:q.stamp,
    status:"unavailable"} satisfies ForestBillboardReply);}
  return;
 }
 let result:GroundBillboardResult|null;
 try{result=build(q);}catch{result=null;}
 if(result&&!q.speculative)forestCache.remember(WORLD_SEED,q,result.roots);
 self.postMessage({id:q.id,serial:q.serial,seed:WORLD_SEED,key:q.tile.key,result} satisfies GroundBillboardReply);
};
