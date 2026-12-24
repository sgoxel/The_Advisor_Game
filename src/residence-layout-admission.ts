import type {RoomPartition} from "./residence-room-plan.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {GenericHomeDressingReceipt} from "./residence-dressing-generic.ts";
import {buildResidenceWalkContact} from "./residence-walk-contact.ts";
import {inspectionCollision} from "./inspection-contact.ts";
import {INSPECTION_BODY} from "./inspection-locomotion.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import {roomDoorCoordinates,roomDoorPoint} from "./residence-door-frame.ts";
import {startRoomHinge} from "./residence-door-hinge.ts";

/** Bounded near-home preflight against the actual candidate's emitted contact
 * triangles, conservative physical fixture boxes and independently closed/open
 * door angles. Exterior native terrain is unchanged and remains the caller's
 * ownership/contact gate; this only approves a walkable internal programme. */
export function verifyRetainedResidenceRoutes(packet:ResidenceTileShellPacket,fixtures:readonly GenericHomeDressingReceipt[]){
 const {shell,placement,floor}=packet,plan=shell.roomPlan;
 if(plan?.layout!=="circulation-rects"||shell.storeys!==1||fixtures.length>12||plan.partitions.length!==2)return false;
 const origin=placement.toWorld(0,0,0),frame=new LocalRenderFrame(origin.x,origin.z);
 const point=(x:number,z:number,y=0)=>{
   const w=placement.toWorld(x,z,y),r=frame.sourceToRender(w.x,w.z,w.y);
   return {x:r.x*M,z:r.z*M,y:w.y};
 };
 const boxes=fixtures.map(({bounds:b})=>{
   const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];
   return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};
 });
 const angles=new Map<string,number>(),contact=buildResidenceWalkContact(shell,floor.floorY,
   {project:point,local:(x,z)=>placement.fromWorld({...frame.renderToSource(x/M,z/M),y:floor.floorY})},
   key=>angles.get(key)??0,true,()=>boxes);
 if(!contact)return false;
 const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,INSPECTION_BODY.radiusM,floor.floorY+.1)?.hit,
   solids:b=>contact.solids(b)});
 const start={x:0,z:.85},lobbyEnd=plan.rooms[0].far;
 const hall=plan.style==="L"?plan.circulation?.at(-1):undefined,centre=hall?(hall[0]+hall[2])*.5:0;
 for(const d of plan.partitions){
   angles.clear();
   const mid=(d.opening.left+d.opening.right)*.5,room=plan.rooms.find(r=>r.id===d.rooms[1]);
   if(!room?.lateral)return false;
   const within=(q:{x:number;z:number})=>q.x>=room.lateral![0]&&q.x<=room.lateral![1]&&q.z>=room.near&&q.z<=room.far;
   const sign=within(roomDoorPoint(d,mid,-.65))?1:-1;
   const common=roomDoorPoint(d,mid,sign*.65),target=roomDoorPoint(d,mid,-sign*1.35);
   if(!within(target))return false;
   const way=[start];
   if(hall)way.push({x:0,z:lobbyEnd-.65},{x:centre,z:lobbyEnd-.65});
   if(d.axis==="x")way.push({x:centre,z:mid});
   else way.push({x:0,z:d.z-.90},{x:mid,z:d.z-.90});
   way.push(common);
   for(let i=1;i<way.length;i++){
     const a=point(way[i-1].x,way[i-1].z),b=point(way[i].x,way[i].z);
     if(world.clear(a,b,INSPECTION_BODY)!==true||!world.ground(b.x,b.z,INSPECTION_BODY.radiusM))return false;
   }
   const a=point(common.x,common.z),b=point(target.x,target.z);
   if(world.clear(a,b,INSPECTION_BODY)!==false)return false;
   const c=roomDoorCoordinates(d,{acrossM:common.x,inwardM:common.z});
   angles.set(d.doorKey,startRoomHinge(c.normal,c.plane).target);
   if(world.clear(a,b,INSPECTION_BODY)!==true||world.clear(b,a,INSPECTION_BODY)!==true||!world.ground(b.x,b.z,INSPECTION_BODY.radiusM))return false;
 }
 return true;
}


/** A stock floor item may be near a new doorway only after proving the whole
 * continuous leaf sweep. Two-degree samples inflated by the maximum tip
 * displacement and actual half thickness conservatively cover every angle
 * between samples. The native body route is independently swept afterwards. */
export function retainedFixtureClearOfDoorSweep(portal:RoomPartition,
 bounds:GenericHomeDressingReceipt["bounds"]){
 if(bounds.y0>=portal.opening.height||bounds.y1<=0)return true;
 const a=roomDoorCoordinates(portal,{acrossM:bounds.x0,inwardM:bounds.z0}),
   b=roomDoorCoordinates(portal,{acrossM:bounds.x1,inwardM:bounds.z1}),width=portal.opening.right-portal.opening.left;
 if(![a.along,a.normal,b.along,b.normal,width,portal.opening.left,a.plane].every(Number.isFinite)||!(width>0))return false;
 const pad=.04+.02+width*Math.sin(Math.PI/180);
 const target=[Math.min(a.along,b.along)-pad,Math.max(a.along,b.along)+pad,Math.min(a.normal,b.normal)-pad,Math.max(a.normal,b.normal)+pad];
 const pivot=[portal.opening.left,a.plane];
 // Segment against the inflated fixture AABB; every painted leaf angle is
 // included in one of these conservatively inflated sample envelopes.
 for(let angle=-105;angle<=105;angle+=2){
   const t=angle*Math.PI/180,end=[pivot[0]+width*Math.cos(t),pivot[1]+width*Math.sin(t)];
   let enter=0,leave=1;
   for(let axis=0;axis<2;axis++){
     const lo=target[axis*2],hi=target[axis*2+1],start=pivot[axis],delta=end[axis]-start;
     if(Math.abs(delta)<1e-10){if(start<lo||start>hi){enter=2;break;}continue;}
     const x=(lo-start)/delta,y=(hi-start)/delta;enter=Math.max(enter,Math.min(x,y));leave=Math.min(leave,Math.max(x,y));
   }
   if(enter<=leave)return false;
 }
 return true;
}
