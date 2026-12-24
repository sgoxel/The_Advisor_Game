import {WORLD_SEED,type Tile} from "./world.ts";
import {wrapSourceX} from "./planet.ts";
import {pilotBorderWatchtowerSource} from "./border-watchtower-source.ts";

const PILOT_OWNER="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1430836/815679/PATCH";
const PILOT_EDGE="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1430893/815675/PATCH";
type Block=(x:number,z:number,pad:number)=>boolean;
/** Decorative coverage exclusion matching the exact native tower plan
 * admitted by appendNativeBorderTower. Only the actual footprint and
 * overlapping card radii are blocked; surrounding terrain is unmodified.
 * The second native patch is needed only for cards reaching over the seam.
 * No source plan is loaded for any other tile. */
export function borderWatchtowerGrassGuard(tile:Tile,blocked:Block):Block{
 if(WORLD_SEED!=="ADVISOR-0126-ALDERWICK"||tile.size!==2||![PILOT_OWNER,PILOT_EDGE].includes(tile.key))return blocked;
 const p=pilotBorderWatchtowerSource();
 if(!p||p.nativeOwner!==PILOT_OWNER||p.storeys!==2)return blocked;
 return (x,z,pad)=>{
  if(blocked(x,z,pad))return true;
  if(![x,z,pad].every(Number.isFinite)||pad<0||pad>3.3)return false;
  const a=wrapSourceX(x-p.centre.x)/p.unitsX,b=(z-p.centre.z)/p.unitsZ,
    lx=a*p.axisAlong.x+b*p.axisAlong.z,lz=a*p.axisInward.x+b*p.axisInward.z;
  // Exact Euclidean distance to the physical outer footprint: no blanket
  // removal from the neighboring road, forest, or whole tile.
  const dx=Math.max(0,Math.abs(lx)-p.widthM*.5),dz=Math.max(0,Math.abs(lz)-p.depthM*.5);
  return Math.hypot(dx,dz)<=pad+.05;
 };
}
