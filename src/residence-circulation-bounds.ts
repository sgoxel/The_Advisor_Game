import type {ResidenceRoomPlan} from "./residence-room-plan.ts";
import {roomDoorPoint,roomDoorRect} from "./residence-door-frame.ts";
import type {DressingExclusion,DressingVolume} from "./residence-themed-dressing.ts";
export type ResidenceRect=readonly [number,number,number,number];
const EPS=.001,valid=(r:ResidenceRect)=>r.every(Number.isFinite)&&r[2]>r[0]+EPS&&r[3]>r[1]+EPS;
const within=(r:ResidenceRect,o:ResidenceRect)=>valid(r)&&r[0]>=o[0]-EPS&&r[1]>=o[1]-EPS&&r[2]<=o[2]+EPS&&r[3]<=o[3]+EPS;
const overlaps=(a:ResidenceRect,b:ResidenceRect)=>a[0]<b[2]-EPS&&a[2]>b[0]+EPS&&a[1]<b[3]-EPS&&a[3]>b[1]+EPS;
const has=(p:{x:number;z:number},r:ResidenceRect)=>p.x>=r[0]-EPS&&p.x<=r[2]+EPS&&p.z>=r[1]-EPS&&p.z<=r[3]+EPS;
const volume=([x0,z0,x1,z1]:ResidenceRect,y0:number,y1:number):DressingVolume=>({x0,x1,z0,z1,y0,y1});
/** Explicit bounded rectangles only. No guessed full-width room or passage.
 * Each private door connects the shared circulation to just that room;
 * the exact current mesh/contact is still required by the caller. */
export function rectangularCirculationBounds(plan:ResidenceRoomPlan,outer:ResidenceRect,height:number,level=0,entry={x:0,z:outer[1]+.1}){
 if(plan.layout!=="circulation-rects"||!valid(outer)||!Number.isFinite(height)||height<2.23||
    plan.rooms.length<2||plan.rooms.length>3||plan.partitions.length!==plan.rooms.length-1||
    !plan.circulation?.length||plan.circulation.length>6||!plan.solidWalls||plan.solidWalls.length>8||plan.divider)return;
 const rooms=plan.rooms.map(r=>({id:r.id,rect:r.lateral?[r.lateral[0],r.near,r.lateral[1],r.far] as ResidenceRect:undefined}));
 if(rooms.some(r=>!r.id||!r.rect||!within(r.rect,outer))||new Set(rooms.map(r=>r.id)).size!==rooms.length)return;
 const measured=rooms.map(r=>({id:r.id,rect:r.rect!}));
 for(let i=0;i<measured.length;i++)for(let j=i+1;j<measured.length;j++)if(overlaps(measured[i].rect,measured[j].rect))return;
 if(plan.circulation.some(c=>!within(c,outer)||measured.slice(1).some(r=>overlaps(c,r.rect)))||
    plan.solidWalls.some(r=>!within(r,outer)))return;
 // The actual common route includes the entrance and connects all aisle
 // rectangles by shared boundaries or positive overlap, not a distant island.
 const common=[measured[0].rect,...plan.circulation],connected=new Set([0]);
 const touch=(a:ResidenceRect,b:ResidenceRect)=>a[0]<=b[2]+EPS&&a[2]>=b[0]-EPS&&a[1]<=b[3]+EPS&&a[3]>=b[1]-EPS&&
   Math.max(Math.min(a[2],b[2])-Math.max(a[0],b[0]),Math.min(a[3],b[3])-Math.max(a[1],b[1]))>=.85;
 for(let i=0;i<common.length;i++)for(let j=0;j<common.length;j++)if([...connected].some(k=>touch(common[k],common[j])))connected.add(j);
 if(connected.size!==common.length||!has(entry,common[0]))return;
 const exclusions:DressingExclusion[]=plan.circulation.map(r=>({kind:"passage",bounds:volume(r,0,height)}));
 for(const wall of plan.solidWalls)exclusions.push({kind:"fixture",bounds:volume(wall,0,height)});
 const ids=new Set<string>(),privateRooms=new Set<string>();
 for(const p of plan.partitions){
  if(!p.doorKey||ids.has(p.doorKey)||p.floor!==level||p.rooms[0]!==measured[0].id||privateRooms.has(p.rooms[1])||
    !p.span||![p.span[0],p.span[1],p.z,p.opening.left,p.opening.right,p.opening.height].every(Number.isFinite)||
    p.span[0]>p.opening.left||p.span[1]<p.opening.right||p.opening.right-p.opening.left<.85||
    p.opening.height<1.9||p.opening.height>=height)return;
  const room=measured.slice(1).find(r=>r.id===p.rooms[1]);if(!room)return;
  const centre=(p.opening.left+p.opening.right)/2,a=roomDoorPoint(p,centre,-.60),b=roomDoorPoint(p,centre,.60);
  if(!(has(a,room.rect)&&common.some(r=>has(b,r))||has(b,room.rect)&&common.some(r=>has(a,r))))return;
  ids.add(p.doorKey);privateRooms.add(room.id);
  // Whole ±105-degree moving leaf envelope plus ordinary approach.
  const width=p.opening.right-p.opening.left;
  exclusions.push({kind:"door",bounds:volume(roomDoorRect(p,p.opening.left-width*.30,p.opening.right+.10,-width-.15,width+.15),0,height)});
  const wall=roomDoorRect(p,p.span[0],p.span[1],-.06,.06);if(!within(wall,outer))return;
  exclusions.push({kind:"fixture",bounds:volume(wall,0,height)});
 }
 if(privateRooms.size!==measured.length-1)return;
 return {rooms:measured.map(r=>({id:r.id,rect:[r.rect[0]+.065,r.rect[1]+.065,r.rect[2]-.065,r.rect[3]-.065] as ResidenceRect})),exclusions};
}
