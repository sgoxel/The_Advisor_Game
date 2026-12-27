/** Consumer-only proof for the existing limewash wall palette. No change to
 * native geometry, material tags, supports, room leaves or exterior walls. */
import {WORLD_SURFACE} from "./world-metal.ts";
import {buildResidenceEntryPlan} from "./residence-entry-plan.ts";
import {residenceFacadeWallOwnership,type ResidenceInteriorSource} from "./residence-interior-source.ts";
import {residenceDoorPartitions,residenceDoorFloorYM} from "./residence-shell.ts";
import {roomDoorRect} from "./residence-door-frame.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {Tile} from "./world.ts";

import {PARTITION_PLASTER_RGB,PARTITION_PLASTER_NORMAL_Y} from "./surface-detail.ts";
export function residencePartitionFace(rgb:ArrayLike<number>,alpha:number,normalY:number){
 return alpha===WORLD_SURFACE.plaster&&Number.isFinite(normalY)&&Math.abs(normalY)<PARTITION_PLASTER_NORMAL_Y&&
  PARTITION_PLASTER_RGB.every((v,i)=>rgb[i]===v);
}
/** Verify that the existing opaque material signature maps exactly to native
 * partition side faces. The dedicated residence shader may then adjust only
 * that signature. Other interior shells retain their stock response. */
export function residencePartitionRelief(seed:string,tile:Tile,source:ResidenceInteriorSource,packet:ResidenceTileShellPacket):boolean{
 if(!source.ownerId||source.keepInteriorPilot||source.chateauInteriorPilot||source.farmsteadInteriorPilot||source.watchhouseInteriorPilot||source.forgeInteriorPilot||
   residenceFacadeWallOwnership(source)!==true||!source.closedLeafDetailRange||source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]!==30||
   !source.interiorId.startsWith(seed+"/")||packet.tileKey!==tile.key)return false;
 const plan=buildResidenceEntryPlan(seed,source),shell=packet.shell;
 if(!plan||plan.wallFinish!=="limewash"||packet.portalKey!==plan.portalKey||shell.portalKey!==plan.portalKey||packet.placement.portalKey!==plan.portalKey||shell.fortificationRoomPlans?.length)return false;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),project=(x:number,z:number,y:number)=>{
  const w=packet.placement.toWorld(x,z,y),p=frame.sourceToRender(w.x,w.z,w.y);
  return [Math.fround(p.x),Math.fround(p.y),Math.fround(p.z)] as const;
 };
 const key=(points:readonly ArrayLike<number>[])=>points.map(p=>Array.from(p).join(",")).sort().join(";");
 const expected=new Map<string,number>();
 function box(x1:number,z1:number,x2:number,z2:number,y1:number,y2:number){
  if(![x1,z1,x2,z2,y1,y2].every(Number.isFinite)||!(x2>x1&&z2>z1&&y2>y1))return;
  const a=project(x1,z1,y1),b=project(x2,z1,y1),c=project(x2,z2,y1),d=project(x1,z2,y1),e=project(x1,z1,y2),f=project(x2,z1,y2),g=project(x2,z2,y2),h=project(x1,z2,y2);
  for(const face of [[a,e,f,b],[b,f,g,c],[c,g,h,d],[d,h,e,a]]){const k=key(face);expected.set(k,(expected.get(k)??0)+1);}
 }
 const firstRoof=shell.floors[1]?shell.floors[1].yM-shell.slabThicknessM:shell.ceiling.yM;
 const divider=shell.roomPlan?.divider;if(divider)box(...divider,0,firstRoof);
 for(const wall of shell.roomPlan?.solidWalls??[])box(...wall,0,firstRoof);
 if(shell.floors[1])for(const wall of shell.upperRoomPlan?.solidWalls??[])box(...wall,shell.floors[1].yM,shell.ceiling.yM);
 const panel=shell.floors[0]?.panels[0];if(!panel)return false;
 for(const partition of residenceDoorPartitions(shell)){
  const {opening:{left,right,height}}=partition,floor=residenceDoorFloorYM(shell,partition),next=shell.floors[partition.floor+1];
  if(floor===undefined)return false;const roof=next?next.yM-shell.slabThicknessM:shell.ceiling.yM;
  if(roof-floor<height+.1||partition.axis==="x"&&!partition.span)return false;
  const [start,end]=partition.span??[-panel[2],panel[2]];
  for(const [a,b,y] of [[start,left,floor],[right,end,floor],[left,right,floor+height]] as const){
   const r=roomDoorRect(partition,a,b,-.06,.06);box(...r,y,roof);
  }
 }
 if(!expected.size)return false;
 const {geometry:g,supports,ceilingUndersides,roomLeaves}=packet.mesh;
 if(g.indices.length%6||g.positions.length%3||g.normals.length!==g.positions.length||g.colors.length!==g.positions.length/3*4)return false;
 let count=0;
 for(let i=0;i<g.indices.length;i+=6){
  const vertices=[...new Set(g.indices.subarray(i,i+6))];if(vertices.length!==4||vertices.some(v=>v>=g.positions.length/3))return false;
  const flags=vertices.map(v=>residencePartitionFace(g.colors.subarray(v*4,v*4+3),g.colors[v*4+3],g.normals[v*3+1]));
  if(!flags.some(Boolean))continue;
  if(!flags.every(Boolean)||supports.some(([a,b])=>i<b&&i+6>a)||ceilingUndersides.some(([a,b])=>i<b&&i+6>a)||roomLeaves.some(r=>i<r.end&&i+6>r.start))return false;
  const k=key(vertices.map(v=>g.positions.subarray(v*3,v*3+3))),n=expected.get(k);if(!n)return false;
  if(n===1)expected.delete(k);else expected.set(k,n-1);count++;
 }
 return count>0&&expected.size===0;
}
