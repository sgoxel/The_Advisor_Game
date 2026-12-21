import {inspectionCollision} from "./inspection-contact.ts";
import {INSPECTION_BODY,type InspectionCollision,type InspectionGround,type InspectionPoint} from "./inspection-locomotion.ts";
import {caveSeamGround} from "./cave-mouth-seam.ts";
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
  // Constituent samples use the same loaded, classified native terrain.
  nativeSurfacePoint?(x:number,z:number):InspectionGround|undefined;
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
  function nearSeam(p:InspectionPoint,r:number){
    const q=local(p);
    return Number.isFinite(q.acrossM)&&Number.isFinite(q.inwardM)&&Number.isFinite(q.feetHeightM)&&
      Math.abs(q.inwardM)<=r*Math.SQRT2+.02&&Math.abs(q.acrossM)+r*Math.SQRT2<=mouth.widthM*.5&&
      Math.abs(q.feetHeightM-mouth.thresholdHeightM)<=INSPECTION_BODY.maxStepM+1e-8;
  }
  function seamGround(p:InspectionPoint,r:number,reachYM:number){
    const outsidePoint=input.nativeSurfacePoint, contact=input.contact();
    if(!outsidePoint||!contact||!hasReady())return;
    // Uphill footprint samples can lie above the centre's reachable tread.
    // Check their real surfaces against the seam limit, then apply the
    // movement's stricter reach only to the selected centre.
    const floor=caveSeamGround(p,r,INSPECTION_BODY.maxStepM,mouth.thresholdHeightM,mouth.widthM,local,outsidePoint,
      (x,z)=>contact.ground(x,z,mouth.interiorId,mouth.thresholdHeightM+INSPECTION_BODY.maxStepM));
    return floor&&floor.heightM<=reachYM+1e-8?floor:undefined;
  }
  const world:InspectionCollision={
    ground(x,z,radius,reachYM){
      if(input.nativeSurfacePoint&&reachYM!==undefined&&hasReady()){
        const p={x,y:reachYM,z},q=local(p);
        if((q.inwardM<=0)===(side==="surface")&&nearSeam(p,radius))return seamGround(p,radius,reachYM);
      }
      return caveWalkGround(side==="surface"?{side}:{side,interiorId:mouth.interiorId},
        x,z,reachYM,()=>outside.ground(x,z,radius,reachYM),hasReady()?input.contact():undefined);
    },
    clear(a,b,body){return side==="underground"?internalClear(a,b,body):outside.clear(a,b,body);},
    prepareStep(from,destination,body,rise){
      const a=local(from),b=local(destination);
      if(![a.acrossM,a.inwardM,a.feetHeightM,b.acrossM,b.inwardM,b.feetHeightM].every(Number.isFinite))
        return side==="surface"?undefined:null;
      const reachYM=from.y+rise;
      if((a.inwardM<=0)===(b.inwardM<=0)){
        // The reach ceiling can sit above the true foot position on a
        // slightly uphill outside lip. Qualify the seam with the actual feet.
        if(input.nativeSurfacePoint&&hasReady()&&(b.inwardM<=0)===(side==="surface")&&nearSeam(destination,body.radiusM))
          return {ground:seamGround(destination,body.radiusM,reachYM)};
        return;
      }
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
      const ground=input.nativeSurfacePoint?seamGround(destination,body.radiusM,reachYM):
        next==="surface"?outside.ground(destination.x,destination.z,body.radiusM,reachYM):
        input.contact()?.ground(destination.x,destination.z,mouth.interiorId,reachYM);
      return {ground,clear:internalClear,accept(){side=next;}};
    },
  };
  return {world,currentSide:()=>side};
}
