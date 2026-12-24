import { CAVE_ENTRY_VERSION,type CaveMouthFootprint } from "./cave-mouth-approach.ts";

type Point = readonly [acrossM:number, inwardM:number, relativeFloorM:number];
export type CaveRoom = Readonly<{
  id:string; role:"threshold"|"turn"|"junction"|"pocket"|"hall";
  point:Point; radiusM:number; clearanceM:number;
}>;
export type CaveLink = Readonly<{id:string; from:string; to:string; widthM:number; grade:number}>;
export type CaveInteriorPlan = Readonly<{
  interiorId:string; recipeVersion:string; shape:"s-corridor"|"branched-hall";
  topology?:"tree"|"loop";
  dungeonArchetype?:import("./sunken-stair-approach.ts").DungeonArchetype;
  entranceId:string; rooms:readonly CaveRoom[]; links:readonly CaveLink[];
}>;

export const CAVE_FLOOR_GRADE=.18;
export const caveFloorAtDepth=(inwardM:number)=>-CAVE_FLOOR_GRADE*Math.max(0,inwardM);

const idBits=(s:string)=>{
  let n=2166136261;
  for(let i=0;i<s.length;i++)n=Math.imul(n^s.charCodeAt(i),16777619);
  return n>>>0;
};

/** Compact centre-line and envelope recipe in the same authored mouth frame.
 * Terrain support, valid clearance and physically cut tunnel surfaces still
 * have to be certified by the active region before the door can open. */
export function planCaveInterior(seed:string,mouth:CaveMouthFootprint):CaveInteriorPlan|undefined{
  if(!seed||mouth.kind!=="installed-surface-mouth"||!mouth.interiorId||!mouth.outsideSurfaceKey
     ||!Number.isFinite(mouth.widthM)||mouth.widthM<1.65)return;
  const base=mouth.interiorId+"/INTERIOR", bits=idBits(JSON.stringify([seed,mouth.interiorId,CAVE_ENTRY_VERSION]));
  // Canonical terrain entrance identifiers have structured coordinate
  // parity. The least significant FNV bit preserved that parity and gave
  // every audited Alderwick cave the same branch choice. Use an upper bit
  // mixed across the whole recipe identity; the same SEED remains repeatable.
  const branch=((bits>>>25)&1)!==0, turn=(bits&2)?-1:1;
  const bend=2.55+((bits>>>2)&7)*.18, hallRadius=3.8+((bits>>>8)&3)*.35;
  const rooms:CaveRoom[]=[],links:CaveLink[]=[];
  function room(key:string,role:CaveRoom["role"],point:readonly [number,number],radiusM:number,clearanceM:number){
     const [x,z]=point;
     const value:CaveRoom={id:base+"/"+key,role,point:[x,z,z===0?0:caveFloorAtDepth(z)],radiusM,clearanceM};
     rooms.push(value);return value;
  }
  const link=(a:CaveRoom,b:CaveRoom,widthM:number)=>{
    const [x,z,y]=a.point,[X,Z,Y]=b.point,length=Math.hypot(X-x,Z-z);
    if(length<=0||Math.abs(Y-y)>length*.29)return false;
    links.push({id:base+"/LINK/"+links.length,from:a.id,to:b.id,widthM,grade:(Y-y)/length});
    return true;
  };
  const mouthWidth=Math.min(3,mouth.widthM);
  const entry=room("MOUTH","threshold",[0,0],mouthWidth/2,2.15);
  const a=room("A","turn",[0,6],1.35,2.65);
  const b=room("B","turn",[turn*bend,12],1.55,2.8);
  const c=room("C",branch?"junction":"turn",[-turn*bend,20],2.0,3);
  if(!link(entry,a,mouthWidth)||!link(a,b,2.65)||!link(b,c,2.6))return;
  if(branch){
    const hall=room("HALL","hall",[0,29],hallRadius,4.3);
    const pocket=room("POCKET-A","pocket",[turn*(bend+4.6),20],1.5,2.6);
    const branchEnd=room("POCKET-B","pocket",[-turn*(bend+5.9),36],1.75,2.9);
    if(!link(c,hall,3.3)||!link(c,pocket,1.8)||!link(hall,branchEnd,1.9))return;
    // The alternate path runs outside the centre-line bend, only after the
    // entrance rooms. Existing neighbour streaming sees real connector edges.
    if(((bits>>>19)&3)===3){
      const ringBend=room("RING-BEND","turn",[turn*(bend+5.5),28],1.8,2.9);
      if(!link(pocket,ringBend,2.05)||!link(ringBend,hall,2.15))return;
    }
  }else{
    const end=room("TURN-END","turn",[turn*.7,27],2,2.9);
    if(!link(c,end,2.4))return;
  }
  return {interiorId:mouth.interiorId,recipeVersion:CAVE_ENTRY_VERSION,shape:branch?"branched-hall":"s-corridor",
    topology:links.length===rooms.length?"loop":"tree",entranceId:entry.id,rooms,links};
}

/** Keep the current section and chosen adjacent connectors; the actual exit
 * has pinned readiness while occupied. Empty selections never wake a mesh. */
export function nearbyCaveSections(plan:CaveInteriorPlan,currentId:string):readonly string[]{
  if(!plan.rooms.some(room=>room.id===currentId))return [];
  const owned=new Set([plan.entranceId,currentId]);
  for(const edge of plan.links){
    if(edge.from===currentId)owned.add(edge.to);
    if(edge.to===currentId)owned.add(edge.from);
  }
  return [...owned];
}
