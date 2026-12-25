import type {Geometry,TileGeometry} from "./geometry-core.ts";
import {WORLD_SEED,finalSurfaceAt,tileForPosition,type Tile} from "./world.ts";

/** Negative physical authority from the exact detail worker. No water surface,
 * skirt, proxy or guessed terrain can become player footing. */
export type InspectionEmptyOceanReceipt=Readonly<{kind:"ocean-empty-v1";tileKey:string;seed:string}>;
function validLayer(g:Geometry|undefined){
  return !!g&&g.positions instanceof Float32Array&&g.indices instanceof Uint32Array&&
    g.positions.length%3===0&&g.indices.length%3===0&&
    g.positions.every(Number.isFinite)&&g.indices.every(i=>i*3+2<g.positions.length);
}
export function hasOnlyOceanPresentation(data:TileGeometry){
  if(data.inspectionTerrainTops?.length||!validLayer(data.terrain)||!data.terrain.indices.length||!validLayer(data.structures)||!validLayer(data.detail))return false;
  if([data.structures,data.detail,data.closeDetail,data.residenceGlass].some(g=>g&&
    (!validLayer(g)||g.indices.length||g.positions.length)))return false;
  return !(data.inspectionStairTreads?.length||data.inspectionRailTreads?.length||data.inspectionBridgeTops?.length||
    data.inspectionTowerTops?.length||data.inspectionBridgeShell?.length||data.inspectionGroundOverlays?.length||
    data.inspectionCloseGroundOverlays?.length||data.inspectionRing14Contact||data.inspectionCornGroundCrateContact||
    data.residenceInteriorSources?.length||data.caveMouthReceipts?.length||data.mineMouthReceipts?.length||data.sunkenStairMouthReceipts?.length);
}
/** Only finest native unmodified, non-walkable open ocean; query the full
 * canonical authority at the bounded quarter-unit grid after final geometry. */
export function issueInspectionEmptyOceanReceipt(tile:Tile,data:TileGeometry,topVertices:number,naturalReplaced:boolean):InspectionEmptyOceanReceipt|undefined{
  if(tile.size!==2||naturalReplaced||topVertices!==0||!Number.isFinite(tile.minX)||!Number.isFinite(tile.minZ)||!hasOnlyOceanPresentation(data))return;
  const owner=tileForPosition(tile.minX+1,tile.minZ+1);
  if(owner.key!==tile.key||owner.level!==tile.level||owner.x!==tile.x||owner.z!==tile.z||owner.minX!==tile.minX||owner.minZ!==tile.minZ)return;
  for(let j=0;j<=8;j++)for(let i=0;i<=8;i++){
    const g=finalSurfaceAt(tile.minX+i*.25,tile.minZ+j*.25);
    if(g.water.kind!=="ocean"||g.walkable||g.groundHeight>0||g.deckHeight!==null||g.reservedUse!==null||g.contributingModifierIds.length)return;
  }
  return {kind:"ocean-empty-v1",tileKey:tile.key,seed:WORLD_SEED};
}
export function currentEmptyOceanReceipt(data:TileGeometry,topVertices:number,key:string|undefined){
  const r=data.inspectionEmptyOcean;
  return topVertices===0&&key!==undefined&&r?.kind==="ocean-empty-v1"&&r.tileKey===key&&r.seed===WORLD_SEED&&hasOnlyOceanPresentation(data)?r:undefined;
}
