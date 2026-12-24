import {KEEP_PILOT} from "./keep-native-plan.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {residenceActualPlane} from "./residence-room-light.ts";
import {createResidenceDressingStream,residenceDressingRooms,type ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import {seededResidenceDressing,type ResidenceDressingKind} from "./residence-dressing-art.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";
import type {Tile} from "./world.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type KeepRow=ThemedWorldProp&{roomKey:string;storey:number};
/** Exact installed native floor and ceiling (not approximate height), no
 * content until the pre-existing Debug-only portal has been authorized. */
export function createKeepFloorDressing(packet:Packet,tile:Pick<Tile,"key"|"minX"|"minZ"> & {size:number},source:ResidenceInteriorSource,authorized:()=>boolean){
 if(!source.keepInteriorPilot||source.interiorId!==KEEP_PILOT.id||source.ownerId||packet.tileKey!==tile.key||tile.key!==KEEP_PILOT.tile||packet.shell.storeys!==3||!source.closedLeafDetailRange)return;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(packet,source.interiorId);
 const planFloor=(room:ResidenceDressingStreamRoom)=>{
   const floor=packet.shell.floors[room.storey],upper=packet.shell.floors[room.storey+1],roof=upper?upper.yM-packet.shell.slabThicknessM:packet.shell.ceiling.yM;
   if(!floor||roof-floor.yM<2.2)return [];
   const mounted=(x:number,z:number,w:number,d:number)=>[-w,0,w].every(dx=>[-d,0,d].every(dz=>residenceActualPlane(packet,frame,x+dx,z+dz,floor.yM,true)));
   const content:KeepRow[]=[],[l,n,r,f]=room.rect;
   for(const [kind,x,z] of [["low-stool",-3.6,5.4],["travel-trunk",3.6,5.4],["trestle-table",0,9.4]] as readonly [ResidenceDressingKind,number,number][]){
     const recipe=seededResidenceDressing(kind,KEEP_PILOT.seed,source.interiorId,room.storey),[w,h,d]=recipe.sizeM;
     if(!mounted(x,z,w/2+.015,d/2+.015))continue;
     const q=packet.placement.toWorld(x,z,floor.yM+h/2+.035*(floor.level===0?1:0));
     content.push({id:room.key+"/"+kind,roomKey:room.key,storey:room.storey,art:{family:"residence",kind,variant:recipe.condition==="maintained"?0:1},...q,yaw:0});
   }
   const positions=[[-3,3.5],[3,3.5],[-3,9.4],[3,9.4]] as const;
   for(const [i,[x,z]] of positions.entries()){
     if(!mounted(x,z,.14,.14)||![-.14,0,.14].every(dx=>[-.14,0,.14].every(dz=>residenceActualPlane(packet,frame,x+dx,z+dz,roof,false))))continue;
     const world=packet.placement.toWorld(x,z,roof-.16),rangeM=roof-.16-.12-floor.yM+.06;
     const turretClear=Math.hypot(Math.max(4.3-Math.abs(x),0),Math.max(z-3.2,0));
     const clear=Math.min(x-l,r-x,z-n,f-z,turretClear)-.15;
     if(rangeM<=0||clear<=0)continue;
     content.push({id:room.key+"/ceiling-lantern-v1/"+i,roomKey:room.key,storey:room.storey,art:{family:"residence-light",kind:"suspended-candle-lantern",variant:0},...world,yaw:0,residenceLight:{roomKey:room.key,rangeM,outerConeDeg:Math.min(55,Math.atan2(clear,rangeM)*180/Math.PI),intensity:2.6,color:[1,.72,.36]}});
   }
   return content;
 };
 const stream=createResidenceDressingStream(packet,source.interiorId,keys=>authorized()?rooms.filter(r=>keys?.has(r.key)).flatMap(planFloor):[],row=>row,undefined,true);
 return {...stream,get props(){return stream.props;},update(point:Parameters<typeof stream.update>[0],now:number,admit:boolean){return stream.update(point,now,admit&&authorized());},activeRoom(point:Parameters<typeof stream.activeRoom>[0]){return authorized()?stream.activeRoom(point):undefined;}};
}
