import {cavePortalFrame} from "./cave-runtime-packet.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
import type {CaveInteriorPlan} from "./cave-room-plan.ts";
import {MINE_ENTRY_VERSION} from "./mine-route-plan.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {inspectionHalo,inspectionTile} from "./inspection-view.ts";
import {undergroundEntranceEnd} from "./underground-surface-presentation.ts";
import {wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import type {Tile} from "./world.ts";

/** Exact photographed shallow mine. Its real fine aperture is unobstructed;
 * the 128-unit coverage interpolates an exterior false hill in front of it.
 * Do not turn this narrow verified backdrop correction into a global cut. */
export const LOOKOUT_MINE_ID="ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-194/30/0/ENTRANCE";
export const LOOKOUT_BOUNDS=Object.freeze({halfWidth:3.2,minDepth:-4.5,maxDepth:.25});
export type MineLookoutScope={mouth:CaveMouthReceipt;entranceEndM:number;requiredFineKeys:readonly string[]};
export function prepareMineLookoutScope(mouth:CaveMouthReceipt,plan:CaveInteriorPlan,owner:Tile):MineLookoutScope|undefined{
  if(mouth.interiorId!==LOOKOUT_MINE_ID||mouth.tileKey!==owner.key||owner.size!==2||
     plan.recipeVersion!==MINE_ENTRY_VERSION||plan.interiorId!==mouth.interiorId||
     mouth.widthM!==3.3||mouth.heightM!==3.1)return;
  const hall=undergroundEntranceEnd(plan),ring=inspectionHalo(owner);
  const frame=new LocalRenderFrame(owner.minX+owner.size/2,owner.minZ+owner.size/2),basis=cavePortalFrame(mouth,frame);
  if(hall===undefined||Math.abs(hall-6.35)>1e-7||!basis||!ring)return;
  const keys=new Set(ring.map(t=>t.key));
  // The signed rectangle extends across the actual exterior tile seam.
  // Require the entire already pinned native nine-tile ring before masking.
  for(let i=0;i<=16;i++)for(let j=0;j<=12;j++){
    const p=basis.toSource(-LOOKOUT_BOUNDS.halfWidth+i*LOOKOUT_BOUNDS.halfWidth/8,
      LOOKOUT_BOUNDS.minDepth+j*(LOOKOUT_BOUNDS.maxDepth-LOOKOUT_BOUNDS.minDepth)/12);
    const tile=inspectionTile(p.x,p.z);
    if(!tile||!keys.has(tile.key))return;
  }
  return {mouth,entranceEndM:hall,requiredFineKeys:[...keys]};
}
export function mineLookoutNearHall(scope:MineLookoutScope|undefined,open:boolean,side:string|undefined,
  local:{acrossM:number;inwardM:number}|undefined):boolean{
  return Boolean(scope&&open&&side==="underground"&&local&&[local.acrossM,local.inwardM].every(Number.isFinite)&&
    Math.abs(local.acrossM)<=2.2&&local.inwardM>=0&&local.inwardM<=scope.entranceEndM);
}
export function mineLookoutUniforms(scope:MineLookoutScope,frame:LocalRenderFrame,allFineReady:(key:string)=>boolean){
  if(scope.requiredFineKeys.length!==9||!scope.requiredFineKeys.every(allFineReady))return;
  const basis=cavePortalFrame(scope.mouth,frame);
  if(!basis)return;
  const a=basis.project(0,0,0),u=basis.local(a.x+1,a.z),v=basis.local(a.x,a.z+1);
  return {origin:new Float32Array([a.x,a.y,a.z,1]),
    inverse:new Float32Array([u.acrossM,v.acrossM,u.inwardM,v.inwardM]),
    // Shared depth-disabled background shader interface (#1296).
    bounds:new Float32Array([LOOKOUT_BOUNDS.halfWidth,LOOKOUT_BOUNDS.minDepth,LOOKOUT_BOUNDS.maxDepth,0])};
}
export function mineLookoutMasksCoarse(u:NonNullable<ReturnType<typeof mineLookoutUniforms>>,p:{x:number;z:number}){
  const dx=p.x-u.origin[0],dz=p.z-u.origin[2];
  const a=u.inverse[0]*dx+u.inverse[1]*dz,b=u.inverse[2]*dx+u.inverse[3]*dz;
  return u.origin[3]>.5&&Math.abs(a)<=u.bounds[0]&&b>=u.bounds[1]&&b<=u.bounds[2];
}
/** Preserve only outside-facing real scenery receipts in the entrance hall;
 * no exterior rows from overhead/deep tunnel side compete with nearby props. */
export function mineLookoutExterior<T extends {props:readonly {x:number;z:number}[]}>(scope:MineLookoutScope,sources:readonly T[]):T[]{
  const {sourceX,sourceZ,yawRad}=scope.mouth,{x:mx,z:mz}=sourceUnitsPerMetreAt(sourceZ);
  const s=Math.sin(yawRad),c=Math.cos(yawRad);
  return sources.flatMap(source=>{
    const props=source.props.filter(p=>{
      const east=wrapSourceX(p.x-sourceX)/mx,south=(p.z-sourceZ)/mz;
      return Number.isFinite(east+south)&&-east*s+south*c<=0;
    });
    return props.length?[{...source,props}]:[];
  });
}
