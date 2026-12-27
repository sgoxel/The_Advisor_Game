import {residenceDoorPartitions,residenceDoorFloorYM} from "./residence-shell.ts";
import {roomDoorPoint,roomDoorRect,roomDoorCoordinates} from "./residence-door-frame.ts";
import {retainedFixtureClearOfDoorSweep} from "./residence-layout-admission.ts";
import {residenceDressingRooms,type ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import {residenceFootSupport} from "./residence-foot-support.ts";
import {WORLD_SURFACE,WORLD_METAL} from "./world-metal.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {RoomPartition} from "./residence-room-plan.ts";
import type {Geometry} from "./geometry-core.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type Local={acrossM:number;inwardM:number;aboveFloorM:number};
type Point={x:number;y:number;z:number};
type Box=readonly [number,number,number,number,number,number];
export type DoorLightSwitch=Readonly<{id:string;roomKey:string;doorKey:string;floorYM:number;portal:RoomPartition;side:1|-1;along:number;centre:Local;box:Box;approach:Local}>;
const PLATE=.15,HEIGHT=.20,WALL=.06,FRONT=.106,LEVEL=1.26;
const inside=(r:readonly [number,number,number,number],x:number,z:number)=>x>=r[0]-.0001&&x<=r[2]+.0001&&z>=r[1]-.0001&&z<=r[3]+.0001;
const at=(p:RoomPartition,a:number,n:number,y:number):Local=>{const q=roomDoorPoint(p,a,n);return {acrossM:q.x,inwardM:q.z,aboveFloorM:y};};
const overlaps=(a:Box,b:Box)=>a[0]<b[3]&&a[3]>b[0]&&a[1]<b[4]&&a[4]>b[1]&&a[2]<b[5]&&a[5]>b[2];
/** Actual prepared native partitions only. No guessed room from door tuple order;
 * a room on the near face controls its own admitted lamp. A genuine common
 * circulation face may control its unique adjacent room before entry. */
export function planDoorLightSwitches(packet:Pick<Packet,"shell"|"mesh">,id:string,lamp:(room:ResidenceDressingStreamRoom)=>boolean):readonly DoorLightSwitch[]{
 const shell=packet.shell;
 if(!id||shell.fortificationRoomPlans||shell.storeys!==1||!shell.roomPlan)return [];
 const rooms=residenceDressingRooms(packet,id),doors=residenceDoorPartitions(shell),out:DoorLightSwitch[]=[];
 if(!rooms.length||doors.length>8)return [];
 const supported=new Set(rooms.filter(lamp).map(r=>r.key));
 for(const p of doors){
  const floor=residenceDoorFloorYM(shell,p);
  if(floor===undefined||p.floor!==0||!p.doorKey.startsWith(id+"/")||
     !packet.mesh.roomLeaves.some(l=>l.doorKey===p.doorKey&&l.end>l.start))continue;
  const span=p.span??[shell.floors[p.floor].panels[0][0],shell.floors[p.floor].panels[0][2]];
  if(p.axis==="x"&&!p.span||![...span,p.z,p.opening.left,p.opening.right,p.opening.height].every(Number.isFinite)||p.opening.height<1.9)continue;
  const middle=(p.opening.left+p.opening.right)/2;
  const beside=(side:1|-1)=>{
   const q=at(p,middle,side*.20,floor);
   const matches=rooms.filter(r=>r.storey===p.floor&&p.rooms.includes(r.key)&&inside(r.rect,q.acrossM,q.inwardM));
   return matches.length===1?matches[0]:undefined;
  };
  const sides=[-1,1] as const,adjacent=sides.map(beside);
  for(const [i,side] of sides.entries()){
   const own=adjacent[i],other=adjacent[1-i];
   const q=at(p,middle,side*.20,floor);
   const hall=!own&&shell.roomPlan.circulation?.some(r=>inside(r,q.acrossM,q.inwardM));
   const room=own??(hall?other:undefined);
   if(!room||!supported.has(room.key))continue;
   for(const along of [p.opening.right+.225,p.opening.left-.50,p.opening.right+.50]){
    if(along-PLATE/2<span[0]+.04||along+PLATE/2>span[1]-.04)continue;
    const centre=at(p,along,side*FRONT,floor+LEVEL),approach=at(p,along,side*.55,floor);
    const near=at(p,along,side*.13,floor);
    if(own?!inside(own.rect,near.acrossM,near.inwardM):!shell.roomPlan.circulation?.some(r=>inside(r,near.acrossM,near.inwardM)))continue;
    if(residenceFootSupport(shell,approach.acrossM,approach.inwardM,{minYM:floor,maxYM:floor})!==floor)continue;
    const rect=roomDoorRect(p,along-PLATE/2,along+PLATE/2,Math.min(side*WALL,side*FRONT),Math.max(side*WALL,side*FRONT));
    const box:Box=[rect[0],floor+LEVEL-HEIGHT/2,rect[1],rect[2],floor+LEVEL+HEIGHT/2,rect[3]];
    if(doors.some(d=>d.floor===p.floor&&!retainedFixtureClearOfDoorSweep(d,{x0:box[0],y0:box[1],z0:box[2],x1:box[3],y1:box[4],z1:box[5]},floor))||out.some(s=>overlaps(s.box,box)))continue;
    out.push({id:p.doorKey+"/LIGHT-SWITCH/"+side,roomKey:room.key,doorKey:p.doorKey,floorYM:floor,portal:p,side,along,centre,box,approach});
   }
  }
 }
 return out;
}
/** At most one physically mounted choice on each native door face. */
export function groupDoorSwitchMounts(switches:readonly DoorLightSwitch[]){
 const groups=new Map<string,DoorLightSwitch[]>();
 for(const s of switches){const rows=groups.get(s.id)??[];rows.push(s);groups.set(s.id,rows);}
 return [...groups.values()];
}
/** A nominal stand can be occupied by real furniture. Certify one of a
 * bounded set of same-side body positions, never weaken the native sweep. */
export function certifyDoorSwitchStance(s:DoorLightSwitch,clear:(feet:Local)=>boolean|undefined){
 let pending=false;
 for(const [normal,offset] of [[.55,0],[.45,0],[.80,0],[.55,-.35],[.55,.35],[.80,-.35],[.80,.35],[.45,-.65],[.45,.65],[.55,-.85],[.55,.85]]){
  const feet=at(s.portal,s.along+offset,s.side*normal,s.floorYM);
  const result=clear(feet);
  if(result===true)return {value:{...s,approach:feet},pending:false};
  if(result===undefined)pending=true;
 }
 return {pending};
}
/** Only a genuine aimed ray on the visible face, same floor, reachable and clear. */
export function aimedDoorLightSwitch(switches:readonly DoorLightSwitch[],feet:Local,eye:Local,look:Local,clear:(target:Local)=>boolean){
 if(![...Object.values(feet),...Object.values(eye),...Object.values(look)].every(Number.isFinite))return;
 let best:{value:DoorLightSwitch;distance:number}|undefined;
 for(const s of switches){
  if(Math.abs(feet.aboveFloorM-s.floorYM)>.15)continue;
  const a=roomDoorCoordinates(s.portal,eye),b=roomDoorCoordinates(s.portal,look);
  if((a.normal-a.plane)*s.side<FRONT+.03)continue;
  const d=b.normal-a.normal;if(Math.abs(d)<.001)continue;
  const t=(a.plane+s.side*FRONT-a.normal)/d;
  if(t<=0||t>1)continue;
  const along=a.along+(b.along-a.along)*t,y=eye.aboveFloorM+(look.aboveFloorM-eye.aboveFloorM)*t;
  if(Math.abs(along-s.along)>PLATE/2+.025||Math.abs(y-s.centre.aboveFloorM)>HEIGHT/2+.035)continue;
  const distance=Math.hypot(s.centre.acrossM-feet.acrossM,s.centre.inwardM-feet.inwardM);
  if(distance>1.45||best&&distance>=best.distance)continue;
  const target=at(s.portal,along,s.side*(FRONT+.035),y);
  if(clear(target))best={value:s,distance};
 }
 return best?.value;
}
export function doorSwitchColours(g:ReturnType<typeof makeDoorSwitchGeometry>,enabled:(key:string)=>boolean){
 const colours=new Uint8Array(g.geometry.colors);
 for(const r of g.indicators){const rgb=enabled(r.key)?[88,158,89,WORLD_METAL.brass]:[106,62,43,WORLD_METAL.brass];
  for(let i=r.start;i<r.end;i++)colours.set(rgb,i*4);}
 return colours;
}
/** One opaque batched mesh; native surface alpha reuses the house material.
 * The protruding plate is well inside the already-reserved hinge margin. */
export function makeDoorSwitchGeometry(switches:readonly DoorLightSwitch[],project:(x:number,z:number,y:number)=>Point){
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],indicators:Array<{key:string;start:number;end:number}>=[];
 const box=(b:Box,c:readonly number[])=>{
  const [x,y,z,X,Y,Z]=b;
  const p:Point[]=[[x,y,z],[X,y,z],[X,y,Z],[x,y,Z],[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]].map(([a,h,d])=>project(a,d,h));
  const center=p.reduce((a,v)=>({x:a.x+v.x/8,y:a.y+v.y/8,z:a.z+v.z/8}),{x:0,y:0,z:0});
  for(const ids of [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]]){
   let [a,b,c0,d]=ids.map(i=>p[i]);const u=[b.x-a.x,b.y-a.y,b.z-a.z],v=[c0.x-a.x,c0.y-a.y,c0.z-a.z];
   let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);
   if(!Number.isFinite(len)||len<=0)throw new RangeError("Invalid room switch projection");
   if(n[0]*(a.x-center.x)+n[1]*(a.y-center.y)+n[2]*(a.z-center.z)<0){[b,d]=[d,b];n=n.map(q=>-q);}
   const k=positions.length/3;for(const q of [a,b,c0,d]){positions.push(q.x,q.y,q.z);normals.push(...n.map(x=>x/len));colors.push(...c);}
   indices.push(k,k+1,k+2,k,k+2,k+3);
  }
 };
 for(const s of switches){
  const p=s.portal,side=s.side,y=s.centre.aboveFloorM;
  const body=roomDoorRect(p,s.along-PLATE/2,s.along+PLATE/2,Math.min(side*WALL,side*.091),Math.max(side*WALL,side*.091));
  box([body[0],y-HEIGHT/2,body[1],body[2],y+HEIGHT/2,body[3]],[106,77,48,WORLD_SURFACE.wood]);
  const lever=roomDoorRect(p,s.along-.028,s.along+.028,Math.min(side*.091,side*FRONT),Math.max(side*.091,side*FRONT));
  const start=positions.length/3;
  box([lever[0],y-.055,lever[1],lever[2],y+.055,lever[3]],[106,62,43,WORLD_METAL.brass]);
  indicators.push({key:s.roomKey,start,end:positions.length/3});
 }
 const geometry:Geometry={positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Uint8Array(colors),indices:new Uint32Array(indices)};
 return {geometry,indicators};
}
