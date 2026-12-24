import type {Geometry,StructureSurfaceRange,TileGeometry} from "./geometry-core.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
import type {UndergroundMouthKind} from "./cave-open-packet.ts";
import type {UndergroundDressingKeepout,UndergroundDressingReceipt} from "./underground-themed-dressing.ts";
import type {MineTimberBox} from "./mine-shell-geometry.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";

type PortalLocal=(x:number,z:number)=>Readonly<{acrossM:number;inwardM:number}>;
type ToSource=(x:number,z:number)=>Readonly<{x:number;z:number}>;
type FixtureKind="rail"|"stair";

/** Validated exact current draw/contact selection, supplied after installation.
 * ownerSerial remains the source tile generation; nativeSerial identifies the
 * committed underground section/fixture revision within that generation. */
export type CaveDressingCommit=Readonly<{
  interiorId:string;outsideSurfaceKey:string;
  ownerSerial:number;displaySerial:number;collisionSerial:number;nativeSerial:number;
  sectionId:string;loadedSectionKey:string;
  open:boolean;side:"surface"|"underground";
  /** Complete snapshot from the current section's installed owners. Unknown
   * extra lights/structures select no dressing rather than an empty list. */
  fixtures:Readonly<{complete:boolean;nativeSerial:number;rects:readonly UndergroundDressingKeepout[]}>;
}>;
export type CaveDressingWorldReceipt=Omit<UndergroundDressingReceipt,"floorYM">&Readonly<{
  y:number;mineLightTier?:number;
}>;
export type CaveDressingNativeFixtures=Readonly<{
  shell:"stock-cave"|"stock-mine";
  /** A recognized emitter seals its own fixture footprints in rects; any
   * independent runtime owner must still report its fixtures separately. */
  stockLights:"none"|"kerran-baked"|"mine-baked";
  timber:readonly MineTimberBox[];
  rects:readonly UndergroundDressingKeepout[];
}>;

const SAFE_NO_CAVE_PROPS:readonly CaveDressingWorldReceipt[]=Object.freeze([]);
export const noCaveDressingReceipts=()=>SAFE_NO_CAVE_PROPS;

function rangesToBoxes(layer:Geometry,ranges:readonly StructureSurfaceRange[],local:PortalLocal,kind:FixtureKind){
  const boxes:UndergroundDressingKeepout[]=[];
  if(ranges.length>32||layer.positions.length%3||layer.indices.length%3)return undefined;
  for(const [start,end] of ranges){
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>layer.indices.length||
       start%3||end%3||end-start<3||end-start>4096)return undefined;
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(let j=start;j<end;j++){
      const i=layer.indices[j]*3;
      if(i>=layer.positions.length)return undefined;
      const p=local(layer.positions[i]*SCALE,layer.positions[i+2]*SCALE);
      if(![p.acrossM,p.inwardM].every(Number.isFinite))return undefined;
      x0=Math.min(x0,p.acrossM);x1=Math.max(x1,p.acrossM);
      z0=Math.min(z0,p.inwardM);z1=Math.max(z1,p.inwardM);
    }
    if(x1<=x0||z1<=z0)return undefined;
    boxes.push({kind,x0,z0,x1,z1});
  }
  return boxes;
}

/** The cave packet has the original detail layer and the post-leaf structure
 * indexes. Derive keepouts from those exact tagged triangles, not a generic
 * mine angle or a nearby decorative track. Keep even overlapping exterior marks;
 * the underground planner already keeps the raised props behind the entrance. */
export function caveNativeDressingKeepouts(kind:UndergroundMouthKind,data:TileGeometry,
  local:PortalLocal,opening:Readonly<{halfWidth:number;depth:number}>){
  if(kind==="sunken-stair"||![opening.halfWidth,opening.depth].every(Number.isFinite)||
     opening.halfWidth<=0||opening.depth<=0)return undefined;
  const rails=rangesToBoxes(data.detail,data.inspectionRailTreads??[],local,"rail");
  const stairs=rangesToBoxes(data.structures,data.inspectionStairTreads??[],local,"stair");
  if(!rails||!stairs||rails.length+stairs.length>=32)return undefined;
  const boxes:UndergroundDressingKeepout[]=[
    {kind:"portal",x0:-opening.halfWidth,z0:-2.5,x1:opening.halfWidth,z1:opening.depth},
    ...rails,...stairs,
  ];
  return boxes;
}
export function certifyCaveDressingNativeFixtures(shell:CaveDressingNativeFixtures["shell"],
  roster:readonly string[],mouthFixtures:readonly UndergroundDressingKeepout[],
  timber:readonly MineTimberBox[],stockLights:CaveDressingNativeFixtures["stockLights"]="none",confirmedMineWallLight=false):CaveDressingNativeFixtures|undefined {
  if(timber.length>24||timber.length%3||mouthFixtures.length+timber.length>32||
     (stockLights==="kerran-baked"&&(shell!=="stock-cave"||!mouthFixtures.some(r=>r.kind==="light")))||
     (stockLights==="mine-baked"&&(shell!=="stock-mine"||(!timber.length&&!confirmedMineWallLight)||!mouthFixtures.some(r=>r.kind==="light")))||
     timber.some(q=>!roster.includes(q.sectionId)||!q.frameId||
       ![q.x0,q.y0,q.z0,q.x1,q.y1,q.z1].every(Number.isFinite)||q.x0>=q.x1||q.y0>=q.y1||q.z0>=q.z1))return;
  // Conservatively reserve the real footprint of each member, including
  // the overhead crosspiece; supports near a work rim are not decorative.
  const rects:UndergroundDressingKeepout[]=[...mouthFixtures,...timber.map(q=>({
    kind:"structure" as const,x0:q.x0,z0:q.z0,x1:q.x1,z1:q.z1,
  }))];
  return Object.freeze({shell,stockLights,timber,rects:Object.freeze(rects.map(q=>Object.freeze(q)))});
}
export function matchesCaveDressingCommit(mouth:CaveMouthReceipt,commit:CaveDressingCommit,
    loadedSectionKey:string, sectionIds:readonly string[]){
  return commit.open&&commit.side==="underground"&&commit.interiorId===mouth.interiorId&&
    commit.outsideSurfaceKey===mouth.tileKey&&commit.loadedSectionKey===loadedSectionKey&&sectionIds.includes(commit.sectionId)&&
    Number.isSafeInteger(commit.ownerSerial)&&commit.ownerSerial>0&&commit.ownerSerial===commit.displaySerial&&
    commit.ownerSerial===commit.collisionSerial&&Number.isSafeInteger(commit.nativeSerial)&&commit.nativeSerial>0&&
    commit.fixtures.complete&&commit.fixtures.nativeSerial===commit.nativeSerial;
}

/** Common world prop batches consume source x/z and absolute foot y. Cave
 * portal projection rotates local axes the opposite way to world +Y yaw.
 * A renderer computes its final ENU orientation from this absolute yaw. */
export function caveDressingToWorld(mouth:CaveMouthReceipt,toSource:ToSource,p:UndergroundDressingReceipt):CaveDressingWorldReceipt{
  const {floorYM,...rest}=p,{x,z}=toSource(p.x,p.z);
  return {...rest,x,z,y:mouth.thresholdHeightM+floorYM,yaw:p.yaw-mouth.yawRad};
}
