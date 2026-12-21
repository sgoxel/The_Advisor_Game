import type {CaveMouthFootprint} from "./cave-mouth-approach.ts";

type Pose=Readonly<{acrossM:number;inwardM:number;feetHeightM:number}>;
export type CavePortalSide="surface"|"underground";
export type CavePortalReadiness=Readonly<{
  interiorId:string;
  leafOpen:boolean;
  ownerSerial:number;
  displaySerial:number;
  collisionSerial:number;
  outsideSupportKey:string;
  readyEntryAndExit:boolean;
}>;

/** For one incremental swept camera step. This selects the next support
 * ownership without modifying a pose, opening a leaf or preparing a recipe.
 * A renderer/collision version mismatch never turns into an open passage. */
export function selectCaveThresholdSide(
  mouth:CaveMouthFootprint, ready:CavePortalReadiness|undefined,
  side:CavePortalSide, from:Pose, to:Pose, bodyRadiusM:number, stepM:number,
):CavePortalSide|undefined {
  const {acrossM:x,inwardM:z,feetHeightM:y}=from,{acrossM:X,inwardM:Z,feetHeightM:Y}=to;
  if(![x,z,y,X,Z,Y,bodyRadiusM,stepM,mouth.widthM,mouth.thresholdHeightM].every(Number.isFinite)||
     bodyRadiusM<=0||stepM<=0||mouth.widthM<=2*bodyRadiusM)return;
  if((side==="surface")!==(z<=0))return; // all terrain under another active layer is unrelated.
  if((side==="surface")===(Z<=0))return side;
  if(!ready?.leafOpen||!ready.readyEntryAndExit||ready.interiorId!==mouth.interiorId||
     ready.outsideSupportKey!==mouth.outsideSurfaceKey||
     !Number.isSafeInteger(ready.ownerSerial)||ready.ownerSerial<1||
     ready.displaySerial!==ready.ownerSerial||ready.collisionSerial!==ready.ownerSerial)return;
  // Use the crossing itself, not the target centre or a landmark radius.
  // Ordinary movement must hand off at the same dry physical threshold.
  if(Math.max(Math.abs(z),Math.abs(Z))>1.1||Math.abs(Y-y)>stepM)return;
  const t=-z/(Z-z),crossX=x+(X-x)*t,crossY=y+(Y-y)*t;
  if(Math.abs(crossX)+bodyRadiusM>mouth.widthM*.5||
     Math.abs(crossY-mouth.thresholdHeightM)>stepM)return;
  return side==="surface"?"underground":"surface";
}
