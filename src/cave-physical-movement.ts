import {inspectionCollision} from "./inspection-contact.ts";
import {INSPECTION_BODY,type InspectionCollision,type InspectionPoint} from "./inspection-locomotion.ts";
import {caveWalkGround} from "./cave-walk-ground.ts";
import {selectCaveThresholdSide,type CavePortalReadiness,type CavePortalSide} from "./cave-threshold-handoff.ts";
import type {CaveMouthFootprint} from "./cave-mouth-approach.ts";
import type {buildCaveContact} from "./cave-shell-contact.ts";

type Contact=NonNullable<ReturnType<typeof buildCaveContact>>;
type Input=Readonly<{
  mouth:CaveMouthFootprint;
  local(p:InspectionPoint):{acrossM:number;inwardM:number;feetHeightM:number};
  readiness():CavePortalReadiness|undefined;
  contact():Contact|undefined;
}>;

/** Locomotion adapter for one already-staged aperture. The ordinary outside
 * observer remains the authority until an accepted sweep actually crosses.
 * A failed diagonal cannot mutate the side used by the fallback axis sweep. */
export function cavePhysicalMovement(outside:InspectionCollision,input:Input){
  const {mouth,local}=input;
  let side:CavePortalSide="surface";
  const caveSolids=inspectionCollision({
    supports:()=>undefined,
    solids:bounds=>input.contact()?.solids(bounds,mouth.interiorId),
  });
  const hasReady=()=>{
    const r=input.readiness();
    return r?.leafOpen&&r.readyEntryAndExit&&r.interiorId===mouth.interiorId&&
      r.outsideSupportKey===mouth.outsideSurfaceKey&&Number.isSafeInteger(r.ownerSerial)&&r.ownerSerial>0&&
      r.ownerSerial===r.collisionSerial&&r.ownerSerial===r.displaySerial&&!!input.contact();
  };
  const internalClear:InspectionCollision["clear"]=(a,b,body)=>{
    const other=outside.clear(a,b,body);
    return other===true&&hasReady() ? caveSolids.clear(a,b,body) : other===false ? false : undefined;
  };
  const world:InspectionCollision={
    ground(x,z,radius,reachYM){
      return caveWalkGround(side==="surface"?{side}:{side,interiorId:mouth.interiorId},
        x,z,reachYM,()=>outside.ground(x,z,radius,reachYM),hasReady()?input.contact():undefined);
    },
    clear(a,b,body){return side==="underground"?internalClear(a,b,body):outside.clear(a,b,body);},
    prepareStep(from,destination,body,rise){
      const a=local(from),b=local(destination);
      if(![a.acrossM,a.inwardM,a.feetHeightM,b.acrossM,b.inwardM,b.feetHeightM].every(Number.isFinite))
        return side==="surface"?undefined:null;
      if((a.inwardM<=0)===(b.inwardM<=0))return;
      if(side==="surface"){
        // The mathematical doorway plane continues beyond the real opening.
        // Never route a walker on the hill or beside the cave into cave logic.
        const near=Math.max(Math.abs(a.inwardM),Math.abs(b.inwardM))<=1.1&&
          Math.abs(a.acrossM)<=mouth.widthM*.5+body.radiusM&&
          Math.abs(a.feetHeightM-mouth.thresholdHeightM)<=INSPECTION_BODY.maxStepM;
        if(!near)return;
      }
      const r=input.readiness();
      const next=selectCaveThresholdSide(mouth,r,side,a,b,body.radiusM*Math.SQRT2,INSPECTION_BODY.maxStepM);
      if(!next||next===side||!hasReady())return null;
      const reachYM=from.y+rise;
      const ground=next==="surface"?outside.ground(destination.x,destination.z,body.radiusM,reachYM):
        input.contact()?.ground(destination.x,destination.z,mouth.interiorId,reachYM);
      return {ground,clear:internalClear,accept(){side=next;}};
    },
  };
  return {world,currentSide:()=>side};
}
