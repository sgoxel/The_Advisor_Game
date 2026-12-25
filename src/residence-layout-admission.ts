import type {RoomPartition} from "./residence-room-plan.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {GenericHomeDressingReceipt} from "./residence-dressing-generic.ts";
import {buildResidenceWalkContact} from "./residence-walk-contact.ts";
import {inspectionCollision} from "./inspection-contact.ts";
import {INSPECTION_BODY} from "./inspection-locomotion.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import {roomDoorCoordinates,roomDoorPoint,selectReachableRoomDoor} from "./residence-door-frame.ts";
import {startRoomHinge} from "./residence-door-hinge.ts";
import {prepareExteriorLeaf} from "./residence-detail-leaf.ts";
import type {Geometry} from "./geometry-core.ts";
import type {Tile} from "./world.ts";
import {TWO_FLOOR_TRANSFERS} from "./residence-two-floor-layout.ts";

/** Short-lived proof from the current native detail owner; never a new leaf. */
export type ResidenceExteriorProof=Readonly<{tile:Tile;sourceId:string;serial:number;geometry:Geometry}>;
function exteriorProofFor(packet:ResidenceTileShellPacket,proof:ResidenceExteriorProof|undefined,frame:LocalRenderFrame){
 if(!proof||proof.tile.key!==packet.tileKey)return;
 const tile=proof.tile,f=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),
  p=packet.placement.toWorld(-packet.placement.closedLeaf.widthM*.5,.34,0),pivot=f.sourceToRender(p.x,p.z,p.y);
 return prepareExteriorLeaf(proof.geometry,pivot,frame.patchTransform(tile));
}
const EXTERIOR_ANGLES=[86,95,105] as const;


/** Bounded near-home preflight against the actual candidate's emitted contact
 * triangles, conservative physical fixture boxes and independently closed/open
 * door angles. Exterior native terrain is unchanged and remains the caller's
 * ownership/contact gate; this only approves a walkable internal programme. */
export function verifyRetainedResidenceRoutes(packet:ResidenceTileShellPacket,fixtures:readonly GenericHomeDressingReceipt[],proof?:ResidenceExteriorProof){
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
 const exterior=exteriorProofFor(packet,proof,frame);if(proof&&!exterior)return false;
 let angle:number=86;
 const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,INSPECTION_BODY.radiusM,floor.floorY+.1)?.hit,
   solids:b=>[...contact.solids(b),...(exterior?.solidsAt(angle,b)??[])]});
 const start={x:0,z:.85},lobbyEnd=plan.rooms[0].far;
 const hall=plan.style==="L"?plan.circulation?.at(-1):undefined,centre=hall?(hall[0]+hall[2])*.5:0;
 const verify=()=>{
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
   // Test the exact same aimed, same-side offer as normal touch at its
   // ordinary common approach, before changing any leaf collision.
   if(exterior){const from=way[way.length-2],face=roomDoorPoint(d,mid,0),dx=face.x-from.x,dz=face.z-from.z,len=Math.hypot(dx,dz);if(len<=0)return false;
     if(selectReachableRoomDoor(plan.partitions,{acrossM:from.x,inwardM:from.z},{acrossM:from.x+dx/len,inwardM:from.z+dz/len},0,()=>false,
       q=>world.clear(point(from.x,from.z),point(q.x,q.z),INSPECTION_BODY)===true)?.doorKey!==d.doorKey)return false;}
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
 // H has a real rear crossbar, not just a decorative topology label. All
 // leafs closed; body may reach both outer ends and return via common hall.
 if(plan.style==="H"){
   angles.clear();const rear=plan.circulation?.at(-1);if(!rear)return false;
   const z=(rear[1]+rear[3])*.5,way=[start,{x:0,z},{x:rear[0]+.6,z},{x:rear[2]-.6,z},{x:0,z},start];
   for(let i=1;i<way.length;i++){const a=point(way[i-1].x,way[i-1].z),b=point(way[i].x,way[i].z);
     if(!world.clear(a,b,INSPECTION_BODY)||!world.clear(b,a,INSPECTION_BODY)||!world.ground(b.x,b.z,INSPECTION_BODY.radiusM))return false;}
 }
 return true;
 };
 return (exterior?EXTERIOR_ANGLES:[86]).every(a=>{angle=a;return verify();});
}


/** A stock floor item may be near a new doorway only after proving the whole
 * continuous leaf sweep. Two-degree samples inflated by the maximum tip
 * displacement and actual half thickness conservatively cover every angle
 * between samples. The native body route is independently swept afterwards. */
export function retainedFixtureClearOfDoorSweep(portal:RoomPartition,
 bounds:GenericHomeDressingReceipt["bounds"],floorYM=0){
 if(bounds.y0>=floorYM+portal.opening.height||bounds.y1<=floorYM)return true;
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

/** Only the requested real floor is considered. Sweep actual rotated native
 * contact and conservative furniture boxes through the broad centre route and
 * lateral landing connection; all stair-flight exclusions remain independent
 * in the placement planner. No second floor furnishing generation is needed. */
export function verifyStockFloorRoutes(packet:ResidenceTileShellPacket,level:number,fixtures:readonly GenericHomeDressingReceipt[]){
 const {shell,placement,floor}=packet,slab=shell.floors[level],flight=shell.stairs[0];
 if(shell.storeys!==2||shell.roomPlan||!slab||!flight||fixtures.length>5||fixtures.some(r=>r.storey!==level))return false;
 const origin=placement.toWorld(0,0,0),frame=new LocalRenderFrame(origin.x,origin.z);
 const point=(x:number,z:number,y=slab.yM)=>{
   const w=placement.toWorld(x,z,y),r=frame.sourceToRender(w.x,w.z,w.y);
   return {x:r.x*M,z:r.z*M,y:w.y};
 };
 const boxes=fixtures.map(({bounds:b})=>{
   const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];
   return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};
 });
 const contact=buildResidenceWalkContact(shell,floor.floorY,{project:point,
   local:(x,z)=>placement.fromWorld({...frame.renderToSource(x/M,z/M),y:floor.floorY})},undefined,true,()=>boxes);
 if(!contact)return false;
 const height=floor.floorY+slab.yM,world=inspectionCollision({
  supports:(x,z)=>contact.ground(x,z,INSPECTION_BODY.radiusM,height+.06)?.hit,solids:b=>contact.solids(b)
 });
 const [,near,,far]=shell.floors[0].panels[0],z=level===0?flight.startZM-.35:flight.endZM+.50;
 const stairX=(flight.opening[0]+flight.opening[2])/2;
 // Ground entrance and full central hall; upstairs full central hall and
 // landing cross-route. Keep the contact at the same actual floor Y.
 const testRoute=([a,b]:readonly [ReturnType<typeof point>,ReturnType<typeof point>])=>{
   if(world.clear(a,b,INSPECTION_BODY)!==true||world.clear(b,a,INSPECTION_BODY)!==true)return false;
   const steps=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/.20);
   for(let i=0;i<=steps;i++){const t=i/Math.max(1,steps),g=world.ground(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,INSPECTION_BODY.radiusM);
    if(!g||Math.abs(g.heightM-height)>.06)return false;}
   return true;
 };
 return testRoute([point(0,near+.82),point(0,far-.82)])&&(level===0?[.62,.66,.70,.74,.78,.82].some(z=>testRoute([point(0,z),point(stairX,z)])):testRoute([point(0,z),point(stairX,z)]));
}

/** Exact two-floor common routes and independent room doors; stair ascent is
 * separately exercised on the actual native support/tread sequence. Never
 * approve a private partition at the original flight or transfer lane. */
export function verifyTwoFloorIndependentRoutes(packet:ResidenceTileShellPacket,level:number,fixtures:readonly GenericHomeDressingReceipt[],proof?:ResidenceExteriorProof){
 const {shell,placement,floor}=packet,plan=level===0?shell.roomPlan:shell.upperRoomPlan,slab=shell.floors[level],flight=shell.stairs[0];
 if(shell.storeys!==2||!slab||!flight||plan?.layout!=="circulation-rects"||plan.rooms.length!==3||plan.partitions.length!==2||fixtures.length>10||fixtures.some(r=>r.storey!==level))return false;
 const origin=placement.toWorld(0,0,0),frame=new LocalRenderFrame(origin.x,origin.z),height=floor.floorY+slab.yM;
 const point=(x:number,z:number,y=slab.yM)=>{const w=placement.toWorld(x,z,y),r=frame.sourceToRender(w.x,w.z,w.y);return {x:r.x*M,z:r.z*M,y:w.y};};
 const boxes=fixtures.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];return {minX:Math.min(...q.map(r=>r.x)),maxX:Math.max(...q.map(r=>r.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(r=>r.z)),maxZ:Math.max(...q.map(r=>r.z))};});
 const angles=new Map<string,number>(),contact=buildResidenceWalkContact(shell,floor.floorY,{project:point,local:(x,z)=>placement.fromWorld({...frame.renderToSource(x/M,z/M),y:floor.floorY})},key=>angles.get(key)??0,"left",()=>boxes);if(!contact)return false;
 const exterior=level===0?exteriorProofFor(packet,proof,frame):undefined;if(level===0&&proof&&!exterior)return false;
 let angle:number=86;
 const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,INSPECTION_BODY.radiusM,height+.06)?.hit,solids:b=>[...contact.solids(b),...(exterior?.solidsAt(angle,b)??[])]});
 const route=(a:{x:number;z:number},b:{x:number;z:number})=>{const A=point(a.x,a.z),B=point(b.x,b.z);if(world.clear(A,B,INSPECTION_BODY)!==true||world.clear(B,A,INSPECTION_BODY)!==true)return false;
   const steps=Math.max(1,Math.ceil(Math.hypot(A.x-B.x,A.z-B.z)/.20));for(let i=0;i<=steps;i++){const t=i/steps,g=world.ground(A.x+(B.x-A.x)*t,A.z+(B.z-A.z)*t,INSPECTION_BODY.radiusM);if(!g||Math.abs(g.heightM-height)>.06)return false;}return true;};
 const transfer=plan.circulation?.[1];
 if(!transfer)return false;
 const landingZ=(transfer[1]+transfer[3])*.5;
 if(level===0&&!TWO_FLOOR_TRANSFERS.some(v=>Math.abs(v-landingZ)<1e-8)||level===1&&Math.abs(landingZ-flight.endZM-.55)>1e-8)return false;
 const entry={x:0,z:landingZ},sx=(flight.opening[0]+flight.opening[2])/2,far=shell.floors[0].panels[0][3];
 const verify=()=>{
 angles.clear();
 if(!route({x:0,z:.85},{x:0,z:far-.82})||!route(entry,{x:sx,z:landingZ}))return false;
 for(const door of plan.partitions){if(door.floor!==level||door.axis!=="x"||door.rooms[0]!==plan.rooms[0].id)return false;
   angles.clear();const mid=(door.opening.left+door.opening.right)/2,common={x:door.z+.65,z:mid},target={x:door.z-1.35,z:mid},room=plan.rooms.find(r=>r.id===door.rooms[1]);
   if(!room?.lateral||target.x<room.lateral[0]||target.x>room.lateral[1]||!route(entry,{x:0,z:mid})||!route({x:0,z:mid},common))return false;
   if(proof&&selectReachableRoomDoor(plan.partitions,{acrossM:0,inwardM:mid},{acrossM:-1,inwardM:mid},0,()=>false,
     q=>world.clear(point(0,mid),point(q.x,q.z),INSPECTION_BODY)===true)?.doorKey!==door.doorKey)return false;
   if(world.clear(point(common.x,common.z),point(target.x,target.z),INSPECTION_BODY)!==false)return false;
   const c=roomDoorCoordinates(door,{acrossM:common.x,inwardM:common.z});angles.set(door.doorKey,startRoomHinge(c.normal,c.plane).target);
   // A rotated leaf may leave the exact centreline marginally occupied.
   // Admit only a real continuous same-floor path including the short shifts
   // on both sides; never waive the swept standing-body check.
   if(!route(common,target)&&!(exterior&&[.06,-.06,.12,-.12].some(delta=>{
     const a={x:common.x,z:mid+delta},b={x:target.x,z:mid+delta};
     return route(common,a)&&route(a,b)&&route(b,target);
   })))return false;
 }
 return true;
 };
 return (exterior?EXTERIOR_ANGLES:[86]).every(a=>{angle=a;return verify();});
}
