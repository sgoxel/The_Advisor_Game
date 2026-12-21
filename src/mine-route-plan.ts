import {caveFloorAtDepth,type CaveInteriorPlan,type CaveRoom,type CaveLink,nearbyCaveSections} from "./cave-room-plan.ts";
import type {CaveMouthFootprint} from "./cave-mouth-approach.ts";

export const MINE_ENTRY_VERSION="mine-mouth-v1";
export type MineZone="entry chamber"|"timber tunnel"|"work chamber";
export type MineBrace=Readonly<{id:string;section:string;z:number;clearHalfWidthM:number;clearanceM:number}>;
export type MinePlan=Readonly<{
 shell:CaveInteriorPlan;
 variant:"shallow-braced"|"deep-braced";
 entryChamber:string;
 tunnelSections:readonly string[];
 workChamber:string;
 braces:readonly MineBrace[];
}>;

const mix=(word:string)=>{
 let v=2166136261;
 for(let i=0;i<word.length;i++)v=Math.imul(v^word.charCodeAt(i),16777619);
 return v>>>0;
};

/** An authored mine is not a cave-shaped landmark. It has a continuous
 * straight haul path, repeated timber frames and a wider work face. The
 * existing bounded shell implementation supplies the same grade and contact
 * representation used by the exact portal, without inheriting cave presets. */
export function planMineInterior(seed:string,mouth:CaveMouthFootprint):MinePlan|undefined {
 if(!seed||!mouth.interiorId||!mouth.outsideSurfaceKey||mouth.kind!=="installed-surface-mouth"||
    !Number.isFinite(mouth.widthM)||mouth.widthM<2.5)return;
 const bits=mix(JSON.stringify([seed,mouth.interiorId,MINE_ENTRY_VERSION]));
 const deep=Boolean((bits>>>25)&1),stride=deep?6.3:4.7;
 const prefix=mouth.interiorId+"/MINE/";
 const room=(name:string,z:number,radiusM:number,clearanceM:number,role:CaveRoom["role"]):CaveRoom=>
  ({id:prefix+name,role,point:[0,z,caveFloorAtDepth(z)],radiusM,clearanceM});
 const mouthRoom=room("THRESHOLD",0,Math.min(1.5,mouth.widthM*.5),2.2,"threshold");
 const entry=room("ENTRY",4.2,2.15,3.0,"hall");
 const first=room("TIMBER-A",8,1.55,2.45,"turn");
 const second=room("TIMBER-B",8+stride,1.55,2.45,"turn");
 const third=room("TIMBER-C",8+2*stride,1.55,2.45,"turn");
 const work=room("WORK",third.point[1]+5.2,deep?3.5:2.85,deep?3.75:3.30,"hall");
 const rooms=[mouthRoom,entry,first,second,third,work];
 const links:CaveLink[]=rooms.slice(1).map((r,i)=>({
  id:prefix+"LINK/"+i,from:rooms[i].id,to:r.id,widthM:i<2?3:2.85,grade:-.18
 }));
 const braces:MineBrace[]=[];
 for(const centre of [first,second,third]){
  for(const d of [-1.05,1.05]){
   const z=centre.point[1]+d;
   braces.push({id:centre.id+"/FRAMING/"+z,section:centre.id,z,clearHalfWidthM:1.24,clearanceM:2.16});
  }
 }
 return {shell:{interiorId:mouth.interiorId,recipeVersion:MINE_ENTRY_VERSION,shape:"s-corridor",entranceId:mouthRoom.id,rooms,links},
  variant:deep?"deep-braced":"shallow-braced",entryChamber:entry.id,tunnelSections:[first.id,second.id,third.id],
  workChamber:work.id,braces};
}

export function mineSectionZone(plan:MinePlan,id:string):MineZone|undefined {
 if(id===plan.entryChamber||id===plan.shell.entranceId)return "entry chamber";
 if(plan.tunnelSections.includes(id))return "timber tunnel";
 if(id===plan.workChamber)return "work chamber";
}
export function nearbyMineSections(plan:MinePlan,sectionId:string){
 return nearbyCaveSections(plan.shell,sectionId);
}

