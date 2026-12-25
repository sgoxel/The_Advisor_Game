import {CANONICAL_METRES_PER_SOURCE_UNIT} from "./planet.ts";
import {RESIDENCE_OUTER_THICKNESS_M} from "./residence-dimensions.ts";
import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED,type FurnitureBox} from "./residence-lived-in-plan.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import type {ResidenceEntryWorldPoint} from "./residence-entry-placement.ts";
import {planResidenceThemedDressing,type DressingExclusion,type DressingRoom,type DressingSlot,type DressingSupport,
 type ResidenceDressingPlacement} from "./residence-themed-dressing.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";

type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
export type ResidenceDressingRuntimeOwner=Readonly<{tileKey:string;serial:number;seed:string;interiorId:string}>;
export type ResidenceDressingRuntimeReceipt=ResidenceDressingPlacement & Readonly<{
 owner:ResidenceDressingRuntimeOwner;
 /** Metres, including the measured display-floor correction only if grounded. */
 sceneCenterM:readonly [number,number,number];
 /** These are canonical, not camera-rebased. The tile render frame still
  * supplies projection and the correct-handed basis for the front witness. */
 worldCenter:ResidenceEntryWorldPoint;
 worldFront:ResidenceEntryWorldPoint;
}>;
const EPS=.00012;
const close=(a:number,b:number)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=EPS;
const axisFinite=(...n:number[])=>n.every(Number.isFinite);
const owned=(a:ResidenceDressingRuntimeOwner,b:ResidenceDressingRuntimeOwner)=>
 a.tileKey===b.tileKey&&a.serial===b.serial&&a.seed===b.seed&&a.interiorId===b.interiorId;
const valid=(a:ResidenceDressingRuntimeOwner)=>
 typeof a.tileKey==="string"&&a.tileKey.length>0&&Number.isSafeInteger(a.serial)&&a.serial>0&&
 a.seed===MILLWELL_PILOT_SEED&&a.interiorId===MILLWELL_PILOT_ID;

/** Recheck immediately before a renderer installs an async import result.
 * This numerical witness supplements (never replaces) the existing exact
 * open/draw/tile object identity and enabled checks in the caller. */
export function residenceDressingRuntimeCurrent(
 receipt:ResidenceDressingRuntimeReceipt,installed:ResidenceDressingRuntimeOwner|undefined,opened:ResidenceDressingRuntimeOwner|undefined,
){
 return !!installed&&!!opened&&valid(installed)&&valid(opened)&&owned(receipt.owner,installed)&&owned(receipt.owner,opened);
}

type Panel=readonly [number,number,number,number];
function hasFullPanel(panels:readonly Panel[],rect:Panel){
 return panels.some(p=>axisFinite(...p)&&p[2]>p[0]&&p[3]>p[1]&&
  p[0]<=rect[0]+EPS&&p[1]<=rect[1]+EPS&&p[2]>=rect[2]-EPS&&p[3]>=rect[3]-EPS);
}

/** Measure the one supported single-storey floor from the installed packet,
 * not an assumed .035 lift or an unrelated terrain height. The visible
 * support mesh must have the same four X/Z corners as the canonical floor
 * quad, upward normals, and a small, uniform display lift. */
function visibleGroundLift(packet:Packet):number|undefined{
 const {floor,mesh}=packet,{supports,geometry:{indices,positions,normals}}=mesh;
 const [range]=supports;
 if(!range||floor.topVertexCount!==4||floor.positions.length!==12||floor.indices.length!==6||
   !Number.isFinite(floor.floorY)||range[0]!==0||range[1]!==6||indices.length<6)return;
 const canonicalY=floor.floorY,C=CANONICAL_METRES_PER_SOURCE_UNIT;
 for(let i=0;i<4;i++)if(!axisFinite(floor.positions[i*3],floor.positions[i*3+2])||!close(floor.positions[i*3+1]*C,canonicalY))return;
 const hit=Array.from(indices.slice(range[0],range[1])),corners=new Set<number>();
 let lift:number|undefined;
 for(const point of hit){
  const i=point*3,x=positions[i],y=positions[i+1],z=positions[i+2];
  if(!axisFinite(x,y,z)||!close(normals[i+1],1))return;
  let corner=-1;
  for(let j=0;j<4;j++)if(close((x-floor.positions[j*3])*C,0)&&close((z-floor.positions[j*3+2])*C,0))corner=j;
  if(corner<0)return;
  corners.add(corner);
  const delta=y*C-canonicalY;
  if(delta< -EPS||delta>.04+EPS||(lift!==undefined&&!close(lift,delta)))return;
  lift=delta;
 }
 return corners.size===4&&new Set(hit).size===4&&lift!==undefined?Math.max(0,lift):undefined;
}

function furnitureBounds([x0,z0,x1,z1,y1]:FurnitureBox):DressingExclusion{
 return {kind:"fixture",bounds:{x0,x1,y0:0,y1,z0,z1}};
}

/** Confirm the already-evidenced Millwell second room and derive just its
 * presentation receipts. Does not prepare/open any home or touch mesh,
 * collision, authorization, storage or the #1220 physics pilot. */
export function residenceDressingRuntime(
 packet:Packet,installed:ResidenceDressingRuntimeOwner|undefined,opened:ResidenceDressingRuntimeOwner|undefined,roomKeys?:ReadonlySet<string>,
):readonly ResidenceDressingRuntimeReceipt[]{
 if(!installed||!opened||!valid(installed)||!valid(opened)||!owned(installed,opened)||packet.tileKey!==installed.tileKey)return [];
 const owner={...installed},portal=JSON.stringify([owner.seed,owner.interiorId,"residence-entry-1"]);
 const {floor,mesh,placement,shell,livedIn}=packet;
 if(!livedIn||packet.portalKey!==portal||shell.portalKey!==portal||floor.portalKey!==portal||placement.portalKey!==portal||
   shell.storeys!==1||shell.stairs.length!==0||shell.floors.length!==1||shell.floors[0].level!==0||
   shell.floors[0].panels.length!==1||shell.floors[0].stairOpening||!close(shell.floors[0].yM,0))return [];
 const [xL,zN,xR,zF]=shell.floors[0].panels[0],level=shell.floors[0].yM,roof=shell.ceiling.yM;
 if(!axisFinite(xL,zN,xR,zF,roof,shell.clearHeightM)||!close(xL,-livedIn.halfWidthM)||!close(xR,livedIn.halfWidthM)||
   !close(zN,0)||xR-xL<4.8||zF-zN<6.4||roof<2.3||!close(roof,shell.clearHeightM)||
   !axisFinite(shell.opening.widthM,shell.opening.heightM)||shell.opening.widthM<.75||shell.opening.heightM>=roof||
   !close(placement.toWorld(0,0,level).y,floor.floorY))return [];
 const basis=visibleGroundLift(packet);
 if(basis===undefined)return [];
 if(packet.millwellRetainedDressing){
  if(shell.roomPlan?.layout!=="circulation-rects"||packet.millwellRetainedDressing.length!==2||packet.millwellRetainedDressing.some(r=>!shell.roomPlan!.rooms.some(q=>q.id===r.roomKey)||!owned(r.owner,owner)||!close(r.sceneCenterM[1]-r.centerM[1],r.recipe.anchor==="ground-center"?basis:0)))return [];
  return packet.millwellRetainedDressing.filter(r=>!roomKeys||roomKeys.has(r.roomKey)).map(r=>({...r,owner}));
 }
 const prefix=owner.interiorId+"/FLOOR/0/ROOM/";
 const rooms=shell.roomPlan?.rooms,partitions=shell.roomPlan?.partitions;
 if(!rooms||!partitions||rooms.length!==3||partitions.length!==2||rooms.some((r,i)=>r.id!==prefix+i)||
   !close(rooms[0].near,zN)||!close(rooms[2].far,zF)||!close(livedIn.nearM,rooms[0].near)||
   !close(livedIn.farM,rooms[0].far))return [];
 const middle=rooms[1],[a,b]=partitions;
 if(!close(rooms[0].far,middle.near)||!close(rooms[2].near,middle.far)||
   !close(a.z,middle.near)||!close(b.z,middle.far)||middle.far-middle.near<2.4)return [];
 for(const [i,p] of partitions.entries()){
  const q=mesh.roomLeaves.filter(leaf=>leaf.doorKey===p.doorKey);
  if(p.floor!==0||p.rooms[0]!==rooms[i].id||p.rooms[1]!==rooms[i+1].id||
   !axisFinite(p.opening.left,p.opening.right,p.opening.height)||
   p.opening.left>=0||p.opening.right<=0||p.opening.right-p.opening.left<.76||p.opening.height<1.9||p.opening.height>=roof||
   q.length!==1||!Number.isInteger(q[0].start)||!Number.isInteger(q[0].end)||q[0].start<mesh.supports[0][1]||
   q[0].end-q[0].start!==36||q[0].end>mesh.geometry.indices.length)return [];
 }
 // The authoritative shell partitions occupy z±.06; do not use the
 // center-line as a visually supported mounting plane.
 const z0=middle.near+.06,z1=middle.far-.06;
 if(!hasFullPanel(shell.floors[0].panels,[xL,z0,xR,z1])||!hasFullPanel(shell.ceiling.panels,[xL,z0,xR,z1]))return [];
 const room:DressingRoom={key:middle.id,storey:0,bounds:{x0:xL,x1:xR,y0:level,y1:roof,z0,z1},
  zones:["larder","living"],condition:livedIn.condition};
 const token={roomKey:room.key,storey:room.storey};
 const supports:DressingSupport[]=[
  {...token,key:"ground",kind:"floor",y:level,contact:room.bounds},
  {...token,key:"partition-right-back",kind:"wall",direction:2,plane:z1,along0:b.opening.right,along1:xR,y0:level,y1:roof},
 ];
 // Relative to this verified panel and solid partition, not a machine,
 // camera position or absolute world coordinate.
 const anchors:DressingSlot[]=[
  {...token,key:"travel-trunk",zone:"living",supportKey:"ground",allowed:["travel-trunk"],
   x:xL*.563,y:level,z:z0+(z1-z0)*.572,direction:0},
  {...token,key:"partition-shelf",zone:"larder",supportKey:"partition-right-back",allowed:["simple-shelf"],
   x:(b.opening.right+xR)/2-.03,y:level+1.18,z:z1,direction:2},
 ];
 const corridorLeft=Math.min(-shell.opening.widthM/2,a.opening.left,b.opening.left)-.05;
 const corridorRight=Math.max(shell.opening.widthM/2,a.opening.right,b.opening.right)+.05;
 const jamb=(left:number,right:number,z:number,height:number):DressingExclusion=>({kind:"door",
  bounds:{x0:left,x1:right,y0:level,y1:height,z0:z-.35,z1:z+.35}});
 const outerBand=RESIDENCE_OUTER_THICKNESS_M+.18;
 const exclusions:DressingExclusion[]=[
  {kind:"passage",bounds:{x0:corridorLeft,x1:corridorRight,y0:level,y1:roof,z0:middle.near-.35,z1:middle.far+.35}},
  jamb(-shell.opening.widthM/2,shell.opening.widthM/2,zN,shell.opening.heightM),
  ...partitions.map(p=>jamb(p.opening.left,p.opening.right,p.z,p.opening.height)),
  // Conservatively keep the entire two exterior wall footprints clear;
  // do not infer real facade window sizes from interior panel geometry.
  {kind:"window",bounds:{x0:xL,x1:xL+outerBand,y0:level,y1:roof,z0,z1}},
  {kind:"window",bounds:{x0:xR-outerBand,x1:xR,y0:level,y1:roof,z0,z1}},
  furnitureBounds(livedIn.table),furnitureBounds(livedIn.stool),
 ];
 for(const prop of packet.physicsProps??[]){
  const {id,profile,centreM:[x,y,z]}=prop;
  if(!id||!Object.hasOwn(PROP_PHYSICS_PROFILES,profile))return [];
  const [w,h,d]=PROP_PHYSICS_PROFILES[profile].sizeM;
  exclusions.push({kind:"fixture",bounds:{x0:x-w/2,x1:x+w/2,y0:y-h/2,y1:y+h/2,z0:z-d/2,z1:z+d/2}});
 }
 return planResidenceThemedDressing({seed:owner.seed,interiorId:owner.interiorId,room,supports,anchors,exclusions,limit:2})
  .flatMap(p=>{
   const [x,y,z]=p.centerM;const lift=p.recipe.anchor==="ground-center"?basis:0;
   const sceneCenterM=[x,y+lift,z] as const,worldCenter=placement.toWorld(x,z,y+lift);
   const worldFront=placement.toWorld(x+Math.sin(p.yawRad),z+Math.cos(p.yawRad),y+lift);
   return [worldCenter,worldFront].every(q=>axisFinite(q.x,q.y,q.z))
     ?[{...p,owner,sceneCenterM,worldCenter,worldFront}]:[];
  });
}
