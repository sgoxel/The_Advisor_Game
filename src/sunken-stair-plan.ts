import {buildCaveShell} from "./cave-shell-mesh.ts";
import type { CaveInteriorPlan,CaveLink,CaveRoom } from "./cave-room-plan.ts";
import { SUNKEN_STAIR_DROP_M,SUNKEN_STAIR_LANDING_END_M,SUNKEN_STAIR_LANDING_START_M,
  SUNKEN_STAIR_FLAT_LIP_M,SUNKEN_STAIR_TREAD_M,SUNKEN_STAIR_RISE_M,SUNKEN_STAIR_VERSION,type sunkenStairApproach } from "./sunken-stair-approach.ts";

type Approach=NonNullable<ReturnType<typeof sunkenStairApproach>>;
const hash=(key:string)=>{
 let h=2166136261;
 for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
 return h>>>0;
};

export function sunkenStairFloor(inwardM:number){
 if(!Number.isFinite(inwardM))return undefined;
 if(inwardM<SUNKEN_STAIR_FLAT_LIP_M)return 0;
 if(inwardM<SUNKEN_STAIR_LANDING_START_M)return -(Math.floor((inwardM-SUNKEN_STAIR_FLAT_LIP_M)/SUNKEN_STAIR_TREAD_M)+1)*SUNKEN_STAIR_RISE_M;
 if(inwardM<SUNKEN_STAIR_LANDING_END_M)return -SUNKEN_STAIR_DROP_M;
 return -SUNKEN_STAIR_DROP_M-(inwardM-SUNKEN_STAIR_LANDING_END_M)*.12;
}

export function buildSunkenStairShell(plan:CaveInteriorPlan,sections:readonly string[]){
 if(plan.recipeVersion!==SUNKEN_STAIR_VERSION||plan.rooms.find(r=>r.id===plan.entranceId)?.radiusM!==1.55)return;
 return buildCaveShell(plan,sections,{stepsEndM:SUNKEN_STAIR_LANDING_START_M,
    heightM:s=>sunkenStairFloor(s)??NaN,slope:s=>s<SUNKEN_STAIR_LANDING_END_M?0:.12,
    // The mouth is authored with radius 1.55 m, matching the certified
    // terrain-cut width. The landing begins below grade with its intact roof.
    roofOpening:{halfWidthM:1.55,endM:SUNKEN_STAIR_LANDING_START_M}});
}

/** Plan only. Generated stair support and loaded-section contact must still be
 * wired and certified before the original entrance can grant traversal. */
export function planSunkenStairInterior(seed:string,approach:Pick<Approach,"interiorId"|"ownerKey"|"recipeVersion">):CaveInteriorPlan|undefined{
 if(!seed||!approach.interiorId||!approach.ownerKey||approach.recipeVersion!==SUNKEN_STAIR_VERSION)return;
 const bits=hash(JSON.stringify([seed,approach.interiorId,SUNKEN_STAIR_VERSION]));
 const sign=(bits&1)?1:-1,bend=2.8+((bits>>>6)&7)*.16,hallRadius=4.4+((bits>>>12)&7)*.22;
 const prefix=approach.interiorId+"/SUNKEN";
 const room=(name:string,role:CaveRoom["role"],a:number,b:number,radiusM:number,clearanceM:number):CaveRoom=>
   ({id:prefix+"/"+name,role,point:[a,b,b===0?0:sunkenStairFloor(b)!],radiusM,clearanceM});
 const mouth=room("MOUTH","threshold",0,0,1.55,2.7),landing=room("LANDING","turn",0,7.75,1.55,2.7),
   bend1=room("BEND","turn",sign*bend,13,1.55,2.85),junction=room("JUNCTION","junction",-sign*bend,20,1.85,3.1),
   hall=room("CAVERN","hall",0,29,hallRadius,4.9),
   pocketLeft=room("LEFT-POCKET","pocket",sign*(bend+5.2),22,2.0,2.8),
   pocketRight=room("RIGHT-POCKET","pocket",-sign*(bend+6),36,2.35,3.1);
 const edge=(a:CaveRoom,b:CaveRoom,widthM:number,i:number):CaveLink=>({
   id:prefix+"/LINK/"+i,from:a.id,to:b.id,widthM,
   grade:(b.point[2]-a.point[2])/Math.hypot(b.point[0]-a.point[0],b.point[1]-a.point[1]),
 });
 const rooms=[mouth,landing,bend1,junction,hall,pocketLeft,pocketRight];
 const links=[edge(mouth,landing,3.1,0),edge(landing,bend1,2.8,1),edge(bend1,junction,2.7,2),
   edge(junction,hall,3.35,3),edge(junction,pocketLeft,2.1,4),edge(hall,pocketRight,2.2,5)];
 const loop=((bits>>>23)&7)===5;
 if(loop){
   const returnPassage=room("SIDE-PASSAGE","turn",sign*(bend+5.05),28.65,1.75,3.0);
   rooms.push(returnPassage);
   links.push(edge(pocketLeft,returnPassage,2.05,6),edge(returnPassage,hall,2.15,7));
 }
 return {interiorId:approach.interiorId,recipeVersion:SUNKEN_STAIR_VERSION,shape:"branched-hall",
   topology:loop?"loop":"tree",entranceId:mouth.id,rooms,links};
}
