/** Native village perimeter admission for the existing bounded FPS fringe.
 * City variant 1 has no stock border mesh; do not invent a wall or change
 * collision here. The existing retained village pieces are the only owners. */
import {nearbyPlaces,type Place} from "./geography.ts";
import {settlementExteriorFor} from "./settlement-exterior.ts";
import {settlementGateWallLayout} from "./settlement-gate-geometry.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import {finalSurfaceAt,type Tile} from "./world.ts";

const MAX_SETTLEMENTS=2,MAX_PIECES_PER_VILLAGE=512;
const cached=new WeakMap<Place,readonly {x:number;z:number}[]>();
function nativePerimeter(place:Place){
 let row=cached.get(place);if(row)return row;
 const plan=settlementExteriorFor(place),layout=settlementGateWallLayout(plan);
 if(layout.pieces.length>MAX_PIECES_PER_VILLAGE)return [];
 // Same source/ground admission as world.featuresFor, without materializing
 // every house, street, vegetation or full tile to classify its wall owner.
 row=layout.pieces.flatMap(p=>{
  if(p.omitFor)return [];
  const s=finalSurfaceAt(p.x,p.z);
  return s.water.kind==="none"&&s.walkable?[{x:p.x,z:p.z}]:[];
 });
 cached.set(place,row);return row;
}
export function fpsVillageWallPriority(focus:{x:number;z:number},farM:number){
 if(![focus.x,focus.z,farM].every(Number.isFinite)||farM<=150)return (_:Tile)=>false;
 const m=sourceUnitsPerMetreAt(focus.z);
 const nearest=nearbyPlaces(focus.x,focus.z).filter(p=>p.kind==="village")
  .map(p=>({p,d:Math.hypot(wrapSourceX(p.x-focus.x)/m.x,(p.z-focus.z)/m.z)}))
  .filter(r=>r.d<=farM+650).sort((a,b)=>a.d-b.d||a.p.code.localeCompare(b.p.code)).slice(0,MAX_SETTLEMENTS);
 const points=nearest.flatMap(r=>nativePerimeter(r.p));
 return (tile:Tile)=>points.some(p=>{
  const x=wrapSourceX(p.x-(tile.minX+tile.size*.5))+tile.size*.5;
  return x>=0&&x<tile.size&&p.z>=tile.minZ&&p.z<tile.minZ+tile.size;
 });
}
