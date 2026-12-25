import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED} from "./residence-lived-in-plan.ts";
import type {ResidenceRoomPlan} from "./residence-room-plan.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import {residenceDressingRuntime,type ResidenceDressingRuntimeReceipt} from "./residence-dressing-runtime.ts";
import {rectangularCirculationBounds} from "./residence-circulation-bounds.ts";
import {verifyRetainedResidenceRoutes,retainedFixtureClearOfDoorSweep,type ResidenceExteriorProof} from "./residence-layout-admission.ts";
import {planMillwellPhysicsProps} from "./prop-physics-pilot.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import {residenceDressingRooms} from "./residence-dressing-stream.ts";
import {residenceRoomPendant,residenceActualPlane} from "./residence-room-light.ts";
import {buildResidenceWalkContact} from "./residence-walk-contact.ts";
import {inspectionCollision} from "./inspection-contact.ts";
import {INSPECTION_BODY} from "./inspection-locomotion.ts";
import {prepareExteriorLeaf} from "./residence-detail-leaf.ts";

const TILE=MILLWELL_PILOT_SEED+"/PLANET/v5/F4/L21/93660/517339/PATCH";
const near=(a:number,b:number)=>Math.abs(a-b)<1e-6;
type Vec=readonly [number,number,number];
const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function millwellRayHits(g:{positions:ArrayLike<number>;indices:ArrayLike<number>},start:Vec,end:Vec){
 const scale=(v:Vec):Vec=>[v[0]*M,v[1]*M,v[2]*M],d=scale(sub(end,start));let n=0;
 const v=(i:number):Vec=>scale(sub([g.positions[i*3],g.positions[i*3+1],g.positions[i*3+2]],start));
 for(let i=0;i+2<g.indices.length;i+=3){const a=v(g.indices[i]),b=v(g.indices[i+1]),c=v(g.indices[i+2]),e=sub(b,a),f=sub(c,a),h=cross(d,f),det=dot(e,h);if(Math.abs(det)<1e-9)continue;const t:Vec=[-a[0],-a[1],-a[2]],u=dot(t,h)/det,q=cross(t,e),w=dot(d,q)/det,k=dot(f,q)/det;if(u>=-1e-6&&w>=-1e-6&&u+w<=1.000001&&k>1e-6&&k<.999999)n++;}
 return n;
}
/** Only the measured native Millwell sector. Keep its old front slab, save scope,
 * furniture, room and portal keys; no generic or separately named house changes. */
export function millwellCirculation(baseline:ResidenceTileShellPacket,proof:ResidenceExteriorProof|undefined,
 meshFor:(s:ResidenceTileShellPacket["shell"])=>ResidenceTileShellPacket["mesh"]|undefined):ResidenceTileShellPacket|undefined{
 if(!proof||proof.tile.key!==TILE||baseline.tileKey!==TILE||proof.tile.size!==2||proof.sourceId!==MILLWELL_PILOT_ID||baseline.portalKey!==JSON.stringify([MILLWELL_PILOT_SEED,MILLWELL_PILOT_ID,"residence-entry-1"]))return;
 const {shell:old,livedIn,placement,floor}=baseline,plan=old.roomPlan;
 if(!livedIn||old.storeys!==1||old.stairs.length||plan?.layout||plan?.rooms.length!==3||plan.partitions.length!==2||!near(livedIn.halfWidthM,2.7)||!near(livedIn.farM,2.9)||!near(livedIn.nearM,0)||!near(old.clearHeightM,2.63)||!near(old.opening.widthM,1.35))return;
 const [a,b,c]=plan.rooms,[left,right]=plan.partitions;
 if(!near(a.near,0)||!near(a.far,2.9)||!near(b.far,5.8)||!near(c.far,8.7))return;
 const roomPlan:ResidenceRoomPlan={layout:"circulation-rects",style:"I",rooms:[
   {...a,lateral:[-2.7,2.7],purpose:"shared-living"},
   {...b,near:2.9,far:7.5,lateral:[-2.7,-.72],purpose:"storage"},
   {...c,near:2.9,far:5.8,lateral:[.72,2.7],purpose:"trade-storage"}],
   circulation:[[-.72,0,.72,8.7],[.72,5.86,2.7,8.7],[-2.7,7.56,-.72,8.7]],
   solidWalls:[[-2.7,2.84,-.72,2.96],[.72,2.84,2.7,2.96],[.72,5.74,2.7,5.86],[-2.7,7.44,-.72,7.56]],
   partitions:[{...left,axis:"x",z:-.72,span:[2.9,7.5],rooms:[a.id,b.id],opening:{...left.opening,left:6,right:7}},
    {...right,axis:"x",z:.72,span:[2.9,5.8],rooms:[a.id,c.id],opening:{...right.opening,left:3.4,right:4.4}}]};
 if(!rectangularCirculationBounds(roomPlan,[-2.7,0,2.7,8.7],old.clearHeightM))return;
 const shell={...old,roomPlan},mesh=meshFor(shell);if(!mesh||mesh.roomLeaves.length!==2||mesh.roomLeaves.some(r=>r.end-r.start!==36))return;
 const packet={...baseline,shell,mesh};
 const stamp={tileKey:TILE,serial:proof.serial,seed:MILLWELL_PILOT_SEED,interiorId:MILLWELL_PILOT_ID};
 const rows=residenceDressingRuntime(baseline,stamp,stamp);if(rows.length!==2)return;
 const shelf=rows.find(r=>r.slotKey==="partition-shelf"),trunk=rows.find(r=>r.slotKey==="travel-trunk");if(!shelf||!trunk||!near(shelf.bounds.z1,5.74)||shelf.roomKey!==b.id||trunk.roomKey!==b.id)return;
 for(const [r,room] of [[shelf,roomPlan.rooms[2]],[trunk,roomPlan.rooms[1]]] as const){const q=r.bounds;if(q.x0<room.lateral![0]+.06||q.x1>room.lateral![1]-.06||q.z0<room.near+.06||q.z1>room.far-.06+1e-6)return;}
 const frame=new LocalRenderFrame(proof.tile.minX+proof.tile.size/2,proof.tile.minZ+proof.tile.size/2);
 const view=(x:number,z:number,y:number):Vec=>{const w=placement.toWorld(x,z,y),q=frame.sourceToRender(w.x,w.z,w.y);return [q.x,q.y,q.z];};
 for(const x of [shelf.bounds.x0,shelf.centerM[0],shelf.bounds.x1])for(const y of [shelf.bounds.y0,shelf.centerM[1],shelf.bounds.y1])if(!millwellRayHits(mesh.geometry,view(x,5.70,y),view(x,5.78,y)))return;
 for(const x of [trunk.bounds.x0,trunk.centerM[0],trunk.bounds.x1])for(const z of [trunk.bounds.z0,trunk.centerM[2],trunk.bounds.z1])if(!residenceActualPlane(packet,frame,x,z,0,true))return;
 const fixtures:ResidenceDressingRuntimeReceipt[]=[shelf,trunk];
 for(const [x0,z0,x1,z1,y1] of [livedIn.table,livedIn.stool])fixtures.push({...trunk,bounds:{x0,x1,z0,z1,y0:0,y1}});
 const physics=planMillwellPhysicsProps(MILLWELL_PILOT_SEED,MILLWELL_PILOT_ID,livedIn);if(physics?.length!==4)return;
 for(const {centreM:[x,y,z],profile} of physics){const [w,,d]=PROP_PHYSICS_PROFILES[profile].sizeM,r=Math.hypot(w,d)/2,halfY=profile==="vase"?.19:.44;fixtures.push({...trunk,bounds:{x0:x-r,x1:x+r,z0:z-r,z1:z+r,y0:y-halfY,y1:y+halfY}});}
 if(fixtures.some(r=>roomPlan.partitions.some(d=>!retainedFixtureClearOfDoorSweep(d,r.bounds,0)))||!verifyRetainedResidenceRoutes(packet,fixtures,proof))return;
 // Both rear alcoves are part of the common aisle, not inaccessible spare space.
 const origin=placement.toWorld(0,0,0),routeFrame=new LocalRenderFrame(origin.x,origin.z),point=(x:number,z:number,y=0)=>{const w=placement.toWorld(x,z,y),q=routeFrame.sourceToRender(w.x,w.z,w.y);return {x:q.x*M,y:w.y,z:q.z*M};};
 const boxes=fixtures.map(({bounds:r})=>{const pts=[point(r.x0,r.z0,r.y0),point(r.x0,r.z1,r.y1),point(r.x1,r.z0,r.y0),point(r.x1,r.z1,r.y1)];return {minX:Math.min(...pts.map(q=>q.x)),maxX:Math.max(...pts.map(q=>q.x)),minY:pts[0].y,maxY:pts[1].y,minZ:Math.min(...pts.map(q=>q.z)),maxZ:Math.max(...pts.map(q=>q.z))};});
 const contact=buildResidenceWalkContact(shell,floor.floorY,{project:point,local:(x,z)=>placement.fromWorld({...routeFrame.renderToSource(x/M,z/M),y:floor.floorY})},()=>0,true,()=>boxes);
 const pivotW=placement.toWorld(-placement.closedLeaf.widthM*.5,.34,0),pivot=frame.sourceToRender(pivotW.x,pivotW.z,pivotW.y),exterior=prepareExteriorLeaf(proof.geometry,pivot,routeFrame.patchTransform(proof.tile));if(!contact||!exterior)return;
 const way=[[0,.85],[0,8.1],[2,8.1],[0,8.1],[-2,8.1],[0,8.1],[0,.85]].map(([x,z])=>point(x,z));
 for(const angle of [86,95,105]){const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,INSPECTION_BODY.radiusM,floor.floorY+.1)?.hit,solids:b=>[...contact.solids(b),...exterior.solidsAt(angle,b)]});for(let i=1;i<way.length;i++)if(!world.clear(way[i-1],way[i],INSPECTION_BODY)||!world.ground(way[i].x,way[i].z,INSPECTION_BODY.radiusM))return;}
 const lamps=residenceDressingRooms(packet,MILLWELL_PILOT_ID).map(r=>residenceRoomPendant(packet,proof.tile,r,MILLWELL_PILOT_ID));
 const oldLamps=residenceDressingRooms(baseline,MILLWELL_PILOT_ID).map(r=>residenceRoomPendant(baseline,proof.tile,r,MILLWELL_PILOT_ID));
 if(lamps.length!==3||lamps.some((r,i)=>!r||r.id!==oldLamps[i]?.id)||JSON.stringify(lamps[0])!==JSON.stringify(oldLamps[0]))return;
 // Keep the historic shelf identity (including its original room in the ID),
 // but stream it only with the actual new room. No model or physics load here.
 return {...packet,millwellRetainedDressing:rows.map(r=>({...r,roomKey:r===shelf?c.id:b.id}))};
}
