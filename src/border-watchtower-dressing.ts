import {wrapSourceX} from "./planet.ts";
import {towerLocalToSource} from "./border-watchtower-source.ts";
import {towerFloorSlice} from "./fortification-tower-floor.ts";
import type {BorderTowerPacketReceipt} from "./border-watchtower-runtime.ts";
import type {ThemedWorldSource,ThemedWorldProp} from "./themed-world-scene.ts";
import {residenceDressingRecipe,type ResidenceDressingKind} from "./residence-dressing-art.ts";
import {RESIDENCE_PENDANT_SIZE_M} from "./residence-pendant-art.ts";

type Support=(x:number,z:number,owner:string,reachYM:number)=>{heightM:number;walkable:boolean}|undefined;
export function borderTowerDressingFloor(r:BorderTowerPacketReceipt,q:{x:number;z:number;y:number}){
 if(r.storeys!==2||r.widthM!==7||r.depthM!==7)return;
 const a=wrapSourceX(q.x-r.centre.x)/r.unitsX,b=(q.z-r.centre.z)/r.unitsZ,
  x=a*r.axisAlong.x+b*r.axisAlong.z,z=a*r.axisInward.x+b*r.axisInward.z,h=q.y-r.foundationYM;
 if(Math.abs(x)>=3.15||Math.abs(z)>=3.15||h<-.12||h>=4)return;
 return h>=1.5?1:0;
}
/** Current-floor-only source, sharing existing atlas art and one admitted
 * downward candle light. No generated upper objects while on lower floor.
 * Native exact owner support is required for each entire footprint. */
export function borderTowerDressing(r:BorderTowerPacketReceipt,serial:number,level:number,support:Support):ThemedWorldSource|undefined{
 if(r.storeys!==2||!Number.isInteger(serial)||serial<1||!(level===0||level===1))return;
 const profile={...r,role:"watchtower" as const,floorRiseM:3},s=towerFloorSlice(profile,level);
 if(!s)return;
 const floor=r.foundationYM+s.yM,props:ThemedWorldProp[]=[],key=s.id;
 const rect=(x:number,z:number,hx:number,hz:number)=>s.floorPanels.some(a=>x-hx>=a[0]&&x+hx<=a[2]&&z-hz>=a[1]&&z+hz<=a[3]);
 const fit=(x:number,z:number,hx:number,hz:number)=>{
  if(!rect(x,z,hx,hz))return false;
  for(const a of [-hx,0,hx])for(const b of [-hz,0,hz]){
   const pos=towerLocalToSource(r,x+a,z+b),actual=support(pos.x,pos.z,r.id,floor+.04);
   if(!actual?.walkable||Math.abs(actual.heightM-floor)>.04)return false;
  }
  return true;
 };
 const yaw=Math.atan2(r.axisInward.x,r.axisInward.z);
 const object=(kind:ResidenceDressingKind,x:number,z:number)=>{
  const recipe=residenceDressingRecipe(kind,"worn"),[w,h,d]=recipe.sizeM;
  if(!fit(x,z,w*.5+.08,d*.5+.08))return;
  props.push({id:key+"/"+kind,art:{family:"residence",kind,variant:1},...towerLocalToSource(r,x,z),y:floor+h*.5,yaw});
 };
 // Keep entry, transverse front aisle, full stair flight and rear landing
 // completely clear; the furnishings are small and limited to the west side.
 if(level===0){object("trestle-table",-2.15,.05);object("carved-chair",-2.15,-.78);object("travel-trunk",-2.25,1.15);}
 else {object("low-stool",-2.15,.4);object("travel-trunk",-2.25,1.35);}
 const ceiling=s.yM+3-.18;
 const upper=level===0?towerFloorSlice(profile,1):s, lx=.9,lz=level===0?-1.6:1.6;
 const supportedRoof=level===0?upper?.floorPanels.some(a=>a[0]<=lx-.13&&a[2]>=lx+.13&&a[1]<=lz-.13&&a[3]>=lz+.13):upper?.boxes.some(b=>b.role==="roof"&&Math.abs(b.bounds.minY-ceiling)<1e-6&&b.bounds.minX<=lx-.13&&b.bounds.maxX>=lx+.13&&b.bounds.minZ<=lz-.13&&b.bounds.maxZ>=lz+.13);
 if(supportedRoof&&fit(lx,lz,.13,.13)){
  const y=r.foundationYM+ceiling-RESIDENCE_PENDANT_SIZE_M[1]*.5,rangeM=y-.12-floor+.06;
  props.unshift({id:key+"/ceiling-lantern",art:{family:"residence-light",kind:"suspended-candle-lantern",variant:1},...towerLocalToSource(r,lx,lz),y,yaw:0,
   residenceLight:{roomKey:key,rangeM,outerConeDeg:Math.min(50,Math.atan2(3.15-Math.max(Math.abs(lx),Math.abs(lz))-.12,rangeM)*180/Math.PI),intensity:2.6,color:[1,.72,.36]}});
 }
 return props.length?{id:"watchtower/"+r.id,serial,props,residenceLightRoom:key}:undefined;
}
