/** Decorative billboard placements and biome tint. No tile, fauna or resident
 * simulation writes. Never use these sprites as solid features. */
import {BILLBOARD_REQUEST_MAX_BYTES,BILLBOARD_ROOT_LIMIT} from "./ground-billboard-worker-budget.ts";
import {WORLD_SEED} from "./config.ts";
import {terrainTint} from "./geometry-core.ts";
import {makeBillboardPlacementGuard} from "./billboard-placement-guard.ts";
import {heroGroundCoverForTile} from "./hero-ground-cover.ts";
import {paletteBillboardRoots,type BillboardGround} from "./ground-billboard-data.ts";
import {tileForPosition,type Tile} from "./world.ts";
import {tilePatchOrigin} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,positionToEnu,sourceToLonLat} from "./planet.ts";

export type GroundBillboardResult=ReturnType<typeof paletteBillboardRoots>;
export type GroundBillboardRequest=Readonly<{id:number;serial:number;tile:Tile;terrain:BillboardGround}>;
export type GroundBillboardReply=Readonly<{
 id:number;serial:number;key:string;seed:string;result:GroundBillboardResult|null;
}>;
// Only render receipts from current, actual detail terrain.
function build(q:GroundBillboardRequest):GroundBillboardResult|null{
 const t=q.tile,{positions,indices,colors}=q.terrain;
 if(t.size!==2||t.level!==17||!Number.isSafeInteger(t.minX)||!Number.isSafeInteger(t.minZ)||
   !(positions instanceof Float32Array)||!(indices instanceof Uint32Array)||!(colors instanceof Uint8Array)||
   !indices.length||indices.length%3||positions.length%3||colors.length*3!==positions.length*4||
   positions.byteLength+indices.byteLength+colors.byteLength>BILLBOARD_REQUEST_MAX_BYTES)return null;
 const native=tileForPosition(t.minX+t.size/2,t.minZ+t.size/2);
 if(native.key!==t.key||native.minX!==t.minX||native.minZ!==t.minZ)return null;
 const guard=makeBillboardPlacementGuard(t);
 const roots=heroGroundCoverForTile(t,undefined,guard.blocked,guard.settlementCoverAt).plants.slice(0,BILLBOARD_ROOT_LIMIT)
  .map(plant=>({...plant,rgb:terrainTint(plant.x,plant.z,t.size,plant.y,0,true)}));
 const origin=tilePatchOrigin(t);
 return paletteBillboardRoots(roots,t,q.terrain,root=>{
  const ll=sourceToLonLat(root.x,root.z), enu=positionToEnu({...ll,elevation:0},origin);
  return [enu.east/M,-enu.north/M];
 },M);
}
self.onmessage=(event:MessageEvent<GroundBillboardRequest>)=>{
 const q=event.data;
 let result:GroundBillboardResult|null;
 try{result=build(q);}catch{result=null;}
 self.postMessage({id:q.id,serial:q.serial,seed:WORLD_SEED,key:q.tile.key,result} satisfies GroundBillboardReply);
};
