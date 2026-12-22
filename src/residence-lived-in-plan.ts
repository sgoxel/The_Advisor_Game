import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidenceEntryPlan} from "./residence-entry-plan.ts";
import type {ResidenceRoomPlan} from "./residence-room-plan.ts";

export const MILLWELL_PILOT_SEED="ADVISOR-0126-KERRAN";
export const MILLWELL_PILOT_ID="ADVISOR-0126-KERRAN/v5/F/0/0/0/0/ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENCE/1";
export type FurnitureBox=readonly [left:number,near:number,right:number,far:number,height:number];
export type ResidenceLivedInPlan=Readonly<{
  halfWidthM:number; nearM:number; farM:number;
  material:"masonry-and-timber"; condition:"maintained"|"worn";
  table:FurnitureBox; stool:FurnitureBox;
}>;

export function residenceCondition(interiorId:string):"maintained"|"worn" {
  // Decoration condition is stable from house identity, never from ownership,
  // renderer, or the plan's unrelated structural material selection.
  let hash=5281;
  for(const char of interiorId+"|condition-v1")hash=Math.imul(hash,31)^char.charCodeAt(0);
  return ((hash>>>3)&1) ? "worn" : "maintained";
}

export function planMillwellLivedIn(seed:string,source:ResidenceInteriorSource,base:ResidenceEntryPlan,rooms?:ResidenceRoomPlan):ResidenceLivedInPlan|undefined{
  if(seed!==MILLWELL_PILOT_SEED||source.interiorId!==MILLWELL_PILOT_ID||source.authoredStoreys!==1||source.hasWindowOpenings!==true)return;
  const width=base.floor.halfWidthM, room=rooms?.rooms[0], far=Math.min(base.floor.depthM,room?.far??base.floor.depthM);
  const near=Math.max(0,room?.near??0);
  if(![width,near,far].every(Number.isFinite)||width<2.45||far-near<2.70)return;
  const back=near+Math.min(far-near-.23,3.34);
  const table=[-width+.36,back-.62,-width+1.51,back,.76] as const;
  const stool=[-width+.72,back-1.24,-width+1.17,back-.79,.46] as const;
  if(table[2]>-.91||stool[1]<near+.65)return;
  return {halfWidthM:width,nearM:near,farM:far,material:"masonry-and-timber",
    condition:residenceCondition(source.interiorId),table,stool};
}
