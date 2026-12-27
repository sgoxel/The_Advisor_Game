import {butcherFixtures,type ButcherFixture} from "./butcher-portal.ts";
import {forgeFixtures,type ForgeFixture} from "./forge-portal.ts";
import {watchhouseFixtures,type WatchhouseFixture} from "./watchhouse-portal.ts";
import {farmsteadFixtures,type FarmsteadFixture} from "./farmstead-portal.ts";
import {planIronleyCompact,planResidenceRooms,type ResidenceRoomPlan,type RoomPartition} from "./residence-room-plan.ts";
import type {ResidenceEntryPlan} from "./residence-entry-plan.ts";
type Box = readonly [left:number,near:number,right:number,far:number];
export interface ResidenceFloorSection {
  level:number; yM:number; panels:readonly Box[]; stairOpening?:Box;
}
export interface ResidenceStairFlight {
  fromLevel:number; toLevel:number; opening:Box; startZM:number; endZM:number;
  clearWidthM:number; riseM:number; treadM:number;
  steps:readonly {yM:number; tread:Box}[];
}
const STAIR_WIDTH=.92, TREAD=.25, MAX_RISE=.19, LANDING=1.05, SLAB=.17;
function panels(width:number,depth:number,hole?:Box):readonly Box[]{
 if(!hole)return [[-width,0,width,depth]];
 const [x1,z1,x2,z2]=hole;
 return [[-width,0,width,z1],[-width,z2,width,depth],[-width,z1,x1,z2],[x2,z1,width,z2]] as const;
}
/** The physical room's load-bearing surfaces only. Door authority belongs to
 * the real facade; this shell never makes, unlocks or moves the exterior leaf. */
export function planResidenceShell(base:ResidenceEntryPlan, storeys:number, wallHeightM:number,roomProgram?:Readonly<{homeId:string;roomCount?:number;ironleyCompact?:true;watchhouse?:true;forge?:true;butcher?:true}>){
 if(!Number.isInteger(storeys)||storeys<1||storeys>3||!Number.isFinite(wallHeightM))return;
 const height=wallHeightM/storeys, {halfWidthM:w,depthM:d,lateral}=base.floor;
 const roomPanels=lateral?[[lateral[0],0,lateral[1],d] as Box]:undefined;
 if(lateral&&storeys!==1)return;
 if(height-SLAB<1.95||w<=0||d<=0)return;
 const floorSections:ResidenceFloorSection[]=[],stairs:ResidenceStairFlight[]=[];
 for(let level=0;level+1<storeys;level++){
   const risers=Math.ceil(height/MAX_RISE),rise=height/risers,run=(risers-1)*TREAD;
   const side=level%2===0?1:-1, x=side*(w-STAIR_WIDTH*.5-.30);
   const start=LANDING,end=start+run;
   // If the authoritative envelope cannot fit a straight flight and both
   // landings, refuse the bad shell; don't clip a stair through an exterior wall.
   if(w<STAIR_WIDTH+0.5||d<end+LANDING)return;
   const x1=x-STAIR_WIDTH/2,x2=x+STAIR_WIDTH/2,opening:Box=[x1,start,x2,end];
   const steps=Array.from({length:risers-1},(_,i)=>({
     yM:level*height+(i+1)*rise,
     tread:[x1,start+i*TREAD,x2,start+(i+1)*TREAD] as Box,
   }));
   stairs.push({fromLevel:level,toLevel:level+1,opening,startZM:start,endZM:end,
     clearWidthM:STAIR_WIDTH,riseM:rise,treadM:TREAD,steps});
 }
 for(let level=0;level<storeys;level++){
   const hole=level===0?undefined:stairs[level-1].opening;
   floorSections.push({level,yM:level*height,panels:roomPanels??panels(w,d,hole),...(hole?{stairOpening:hole}:{})});
 }
 return {portalKey:base.portalKey,storeys,clearHeightM:height-SLAB,
   slabThicknessM:SLAB,floors:floorSections,ceiling:{yM:wallHeightM-SLAB,panels:roomPanels??panels(w,d)},
   walls:base.wallRuns,opening:base.opening,stairs,
   upperRoomPlan:undefined as ResidenceRoomPlan|undefined,
   ...({} as {fortificationRoomPlans?:readonly ResidenceRoomPlan[]}),
   ...((lateral&&!roomProgram?.watchhouse&&!roomProgram?.forge&&!roomProgram?.butcher?{farmsteadFixtures:farmsteadFixtures(lateral[0],lateral[1],d,base.portalKey)}:{}) as {farmsteadFixtures?:readonly FarmsteadFixture[]}),
   ...((lateral&&roomProgram?.butcher?{butcherFixtures:butcherFixtures(lateral[0],lateral[1],d)}:{}) as {butcherFixtures?:readonly ButcherFixture[]}),
   ...((lateral&&roomProgram?.forge?{forgeFixtures:forgeFixtures(lateral[0],lateral[1],d)}:{}) as {forgeFixtures?:readonly ForgeFixture[]}),
   ...((lateral&&roomProgram?.watchhouse?{watchhouseFixtures:watchhouseFixtures(lateral[0],lateral[1],d)}:{}) as {watchhouseFixtures?:readonly WatchhouseFixture[]}),roomPlan:lateral&&roomProgram?{rooms:[{id:roomProgram.homeId+"/FLOOR/0/ROOM/0",near:0,far:d,lateral,purpose:roomProgram.watchhouse?"shared-living" as const:"tool-storage" as const}],partitions:[]}:roomProgram?
    (roomProgram.ironleyCompact?planIronleyCompact(roomProgram.homeId,storeys,roomProgram.roomCount,w,d,height-SLAB):undefined)
    ??planResidenceRooms(roomProgram.homeId,storeys,roomProgram.roomCount,w,d,height-SLAB):undefined};
}

export type ResidenceShell=NonNullable<ReturnType<typeof planResidenceShell>>;
export function residenceDoorPartitions(shell:ResidenceShell):readonly RoomPartition[]{
 return [...(shell.roomPlan?.partitions??[]),...(shell.upperRoomPlan?.partitions??[]),...(shell.fortificationRoomPlans??[]).flatMap(p=>p.partitions)];
}
export function residenceDoorFloorYM(shell:ResidenceShell,door:RoomPartition):number|undefined{
 const floor=shell.floors[door.floor];return floor?.level===door.floor?floor.yM:undefined;
}
export function residenceDoorsOnFloor(shell:ResidenceShell,aboveFloorM:number,tolerance=.10):readonly RoomPartition[]{
 if(!Number.isFinite(aboveFloorM))return [];
 return residenceDoorPartitions(shell).filter(d=>{const y=residenceDoorFloorYM(shell,d);return y!==undefined&&Math.abs(y-aboveFloorM)<=tolerance;});
}
