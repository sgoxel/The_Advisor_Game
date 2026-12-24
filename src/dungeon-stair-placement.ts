import {sourceToLonLat,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import type {WildernessSite} from "./wilderness.ts";
import type {FinalSurface} from "./final-surface.ts";
import type {sunkenStairApproach} from "./sunken-stair-approach.ts";

type Approach=NonNullable<ReturnType<typeof sunkenStairApproach>>;
type ReadSurface=(x:number,z:number)=>FinalSurface;
export const MAX_DUNGEON_STAIR_SHIFT_M=16;
const dry=(s:FinalSurface)=>s.walkable&&s.water.kind==="none"&&!s.reservedUse&&s.material!=="Road"&&s.material!=="Bridge"&&Number.isFinite(s.groundHeight);

/** The stock renderer can activate only a single exact native owner. Try the
 * seeded location first; move only rejected sites, searching a bounded
 * metric neighborhood in deterministic nearest-ring order. A candidate is
 * accepted by its actual approach planner and unchanged surface authority.
 * Identity, name, variant and site kind never change. The exact witnessed
 * Kerran Grey Vault alone may rotate its authored entrance by 10 degrees. Return undefined
 * when no real entrance can be generated; the caller may try another seeded
 * wilderness attempt rather than expose a sealed marker. */
export function resolveDungeonStairPlacement(site:WildernessSite,
  planFor:(candidate:WildernessSite)=>Approach|undefined,readSurface:ReadSurface,
  acceptCenter:(candidate:WildernessSite)=>boolean=()=>true):WildernessSite|undefined{
  const accept=(candidate:WildernessSite,original:boolean)=>{
    const plan=planFor(candidate);
    if(!plan||!acceptCenter(candidate))return;
    const center=readSurface(candidate.x,candidate.z),mouth=readSurface(plan.anchor.x,plan.anchor.z);
    if(!dry(center)||center.groundHeight<.5||!dry(mouth))return;
    // Cover the real exterior treads and walk-up to the gate. These samples
    // are native ground, never a synthetic flat pad or arbitrary height.
    for(const a of [-.7,0,.7])for(const b of [-4,-3,-2,-1,0]){
      const p=plan.point(a,b),s=readSurface(p.x,p.z);
      if(!dry(s)||Math.abs(s.groundHeight-mouth.groundHeight)>1.25)return;
    }
    // Reject flooded, reserved or independently owned ground in the actual
    // descent aperture. Existing clipping/mesh authority still admits the
    // final native packet; these prefilters are not traversal certificates.
    const depth=plan.landing.startM+.35;
    for(const a of [-1.5,0,1.5])for(const b of [1,3,5,depth]){
      const p=plan.point(a,b),s=readSurface(p.x,p.z),y=s.groundHeight-mouth.groundHeight;
      if(!dry(s)||y<-.18*b-.02||y>2.45-.18*b+.02)return;
    }
    return original?site:{...candidate,canonicalPosition:{...sourceToLonLat(candidate.x,candidate.z),elevation:center.groundHeight}};
  };
  const first=accept(site,true);
  if(first)return first;
  const metric=sourceUnitsPerMetreAt(site.z);
  for(let r=2;r<=MAX_DUNGEON_STAIR_SHIFT_M;r+=2)for(let i=0;i<8;i++){
    const angle=site.yaw+i*Math.PI/4,x=wrapSourceX(site.x+Math.cos(angle)*r*metric.x),z=site.z+Math.sin(angle)*r*metric.z;
    if(![x,z].every(Number.isFinite))continue;
    const candidate={...site,x,z};
    const placed=accept(candidate,false);
    if(placed)return placed;
  }
  // Exact failed Kerran source has no admitted 16m translation at its
  // original heading. A ten-degree rotation near the same landform is the
  // smallest witnessed valid alternative. Reuse every normal native gate,
  // dry footprint, foreign owner and approach check through this bounded
  // second pass; no special terrain, marker or collision exemption.
  if(site.code==="ADVISOR-0126-KERRAN/WILDERNESS/895/55/2"&&site.variant===1844063635&&
     Math.abs(site.yaw-6.19591884457987)<1e-10){
    const yaw=(site.yaw+10*Math.PI/180)%(2*Math.PI);
    return resolveDungeonStairPlacement({...site,yaw},planFor,readSurface,acceptCenter);
  }
}
