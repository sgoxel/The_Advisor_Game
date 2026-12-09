import { EAGLE_HORIZONTAL_CLEARANCE_M, eagleRidgeLoop } from "./highland-eagle.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE, wrapSourceX } from "./planet.ts";
import { LocalRenderFrame } from "./render-frame.ts";
import { tileForPosition, type Tile } from "./world.ts";
import type { SeededEagleCliffCandidate } from "./world-eagle-cliff.ts";

type SourcePoint=Readonly<{x:number;z:number}>;
type RoadAllows=(from:SourcePoint,to:SourcePoint,footprintM:number)=>boolean;
const tileLimit=32, toleranceM=.05, pad=EAGLE_HORIZONTAL_CLEARANCE_M+toleranceM;
/** The established flight sweep is rectangular; a radius reaching all its
 * corners is conservative for the shared ground-projected road test. */
export const EAGLE_ROAD_PROJECTION_MARGIN_M=Math.SQRT2*EAGLE_HORIZONTAL_CLEARANCE_M+toleranceM;

function sourceFor(frame:LocalRenderFrame,east:number,north:number){
  return frame.renderToSource(east/SCALE,-north/SCALE);
}

/** Exact fixed authored segments, not a camera-window approximation. Callers
 * must supply the canonical wildlife road tester; missing authority fails closed. */
export function eagleProjectedFlightHasRoadClearance(cliff:SeededEagleCliffCandidate, permits:RoadAllows): boolean {
  if(typeof permits!=="function"||!validRim(cliff))return false;
  const frame=new LocalRenderFrame(cliff.rim.x,cliff.rim.z);
  const points=eagleRidgeLoop(cliff.openBearing).map(p=>sourceFor(frame,p.east,p.north));
  return points.slice(1).every((p,i)=>permits(points[i],p,EAGLE_ROAD_PROJECTION_MARGIN_M)===true);
}

function validRim(cliff:SeededEagleCliffCandidate){
  return !!cliff?.rim&&[cliff.rim.x,cliff.rim.z,cliff.rim.position.lat,cliff.openBearing].every(Number.isFinite)
    && Math.abs(cliff.rim.position.lat)<75*Math.PI/180;
}

/** Enumerate per-leg padded tiles in the terrain maker's coordinates, with a
 * small curvature allowance on this <100 m, non-polar fixed loop. Unwrap
 * local source X at the rim so a planet seam cannot request the whole world. */
export function requiredEagleFlightTiles(cliff:SeededEagleCliffCandidate):readonly Tile[] {
  if(!validRim(cliff))return [];
  const frame=new LocalRenderFrame(cliff.rim.x,cliff.rim.z), route=eagleRidgeLoop(cliff.openBearing),
    tiles=new Map<string,Tile>(), localX=(x:number)=>cliff.rim.x+wrapSourceX(x-cliff.rim.x);
  for(let i=1;i<route.length;i++){
    const a=route[i-1], b=route[i], corners=[];
    for(const e of [Math.min(a.east,b.east)-pad,Math.max(a.east,b.east)+pad]){
      for(const n of [Math.min(a.north,b.north)-pad,Math.max(a.north,b.north)+pad])corners.push(sourceFor(frame,e,n));
    }
    const xs=corners.map(p=>localX(p.x)),zs=corners.map(p=>p.z),
      first=tileForPosition(wrapSourceX(Math.min(...xs)),Math.min(...zs)),lastX=Math.max(...xs),lastZ=Math.max(...zs);
    for(let z=first.minZ;z<=lastZ;z+=first.size)for(let x=localX(first.minX);x<=lastX;x+=first.size){
      const tile=tileForPosition(wrapSourceX(x+first.size/2),z+first.size/2);
      tiles.set(tile.key,tile);
      if(tiles.size>tileLimit)return [];
    }
  }
  return [...tiles.values()];
}

type GroundReceipt=Readonly<{tile:Tile;kind:"detail";terrain:Readonly<{positions:Float32Array;indices:Uint32Array}>}>;
/** Verify all essential page addresses, not the outer extent of delivered
 * pages. This is a receipt gate only: it never certifies empty air or replaces
 * physical terrain/scenery checks. Take receipts from the native tile worker. */
export function eagleFlightTerrainReceiptsComplete(cliff:SeededEagleCliffCandidate, delivered:readonly GroundReceipt[]){
  const required=requiredEagleFlightTiles(cliff);
  if(!required.length||delivered.length!==required.length)return false;
  const available=new Map(delivered.map(r=>[r.tile.key,r]));
  if(available.size!==delivered.length)return false;
  return required.every(t=>{
    const r=available.get(t.key), g=r?.terrain;
    return !!r&&!!g&&r.kind==="detail"&&r.tile.size===t.size&&r.tile.level===t.level&&
      r.tile.minX===t.minX&&r.tile.minZ===t.minZ&&g.positions instanceof Float32Array&&
      g.indices instanceof Uint32Array&&g.positions.length>0&&g.positions.length%3===0&&
      g.indices.length>0&&g.indices.length%3===0;
  });
}
