import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import type {Tile} from "./world.ts";

type SourcePoint={x:number;z:number};
const FOREST_HALO_EDGE_HOLD_M=2;
export function holdLeafyForestHalo(previous:Tile|undefined,current:Tile|undefined,point:SourcePoint|undefined):Tile|undefined{
  if(!previous||!current||!point||previous.key===current.key)return current;
  // A small distance-based dead band at a tile edge leaves the same nine
  // candidate tiles in place while the camera moves across that edge. Never
  // keep a previous session's center if the viewport/size is different.
  if(previous.size!==current.size)return current;
  const half=previous.size/2,cx=previous.minX+half,cz=previous.minZ+half;
  const x=wrapSourceX(point.x-cx),z=point.z-cz;
  const clamp=(v:number)=>Math.max(-half,Math.min(half,v));
  const metric=sourceUnitsPerMetreAt(point.z);
  return Math.hypot((x-clamp(x))/metric.x,(z-clamp(z))/metric.z)<=FOREST_HALO_EDGE_HOLD_M?previous:current;
}
