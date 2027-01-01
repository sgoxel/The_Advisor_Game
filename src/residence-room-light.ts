import {RESIDENCE_PENDANT_SIZE_M} from "./residence-pendant-art.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {residenceCondition} from "./residence-lived-in-plan.ts";
import type {Tile} from "./world.ts";

type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
export type ResidenceLight=Readonly<{roomKey:string;rangeM:number;outerConeDeg:number;intensity:number;enabled?:boolean;color:readonly [number,number,number]}>;
// Verify the actual emitted triangle (including correct downward roof and
// upward floor), not just a planned rectangle or synthetic support ray.
export function residenceActualPlane(packet:Packet,frame:LocalRenderFrame,x:number,z:number,y:number,up:boolean){
 const world=packet.placement.toWorld(x,z,y),p=frame.sourceToRender(world.x,world.z,world.y),g=packet.mesh.geometry;
 const ranges=up?packet.mesh.supports:[[0,g.indices.length] as const];
 for(const [start,end] of ranges)for(let i=start;i+2<end;i+=3){
  const [a,b,c]=[g.indices[i],g.indices[i+1],g.indices[i+2]].map(n=>n*3);
  if([a,b,c].some(j=>g.normals[j+1]*(up?1:-1)<.9))continue;
  const [ax,az]=[g.positions[a],g.positions[a+2]],ux=g.positions[b]-ax,uz=g.positions[b+2]-az,vx=g.positions[c]-ax,vz=g.positions[c+2]-az,d=ux*vz-uz*vx;
  if(Math.abs(d)<1e-14)continue;
  const dx=p.x-ax,dz=p.z-az,u=(dx*vz-dz*vx)/d,v=(ux*dz-uz*dx)/d;
  if(u< -1e-5||v< -1e-5||u+v>1+1e-5)continue;
  const h=g.positions[a+1]+u*(g.positions[b+1]-g.positions[a+1])+v*(g.positions[c+1]-g.positions[a+1]);
  const delta=(h-p.y)*SCALE;
  if(Math.abs(delta)<=.003||(up&&delta>=0&&delta<=.04))return true;
 }
 return false;
}
/** Exact per-room native ceiling/upper slab underside and floor receipt.
 * A low roof or staircase opening cannot host the hanging lantern. */
export function residenceRoomPendant(packet:Packet,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,room:ResidenceDressingStreamRoom,home:string):ThemedWorldProp|undefined{
 if(packet.tileKey!==tile.key||room.key.length===0||!room.key.startsWith(home+"/")||!Number.isInteger(room.storey)||!home)return;
 const floor=packet.shell.floors[room.storey],ceiling=packet.shell.floors[room.storey+1];if(!floor)return;
 const roof=ceiling?ceiling.yM-packet.shell.slabThicknessM:packet.shell.ceiling.yM;
 if(roof-floor.yM-RESIDENCE_PENDANT_SIZE_M[1]<1.88||Math.abs(floor.yM-room.floorYM)>.001)return;
 const [l,n,r,f]=room.rect;if(Math.min(r-l,f-n)<1.2||Math.max(r-l,f-n)>10)return;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const candidates=[...(room.preferredLantern?[room.preferredLantern]:[]),
   ...[[.5,.5],[.5,.35],[.35,.5],[.65,.5],[.5,.65]].map(([u,v])=>[l+(r-l)*u,n+(f-n)*v] as const)];
 for(const [x,z] of candidates){
  let good=true;
  for(const dx of [-.14,0,.14])for(const dz of [-.14,0,.14]){
   if(!residenceActualPlane(packet,frame,x+dx,z+dz,floor.yM,true)||!residenceActualPlane(packet,frame,x+dx,z+dz,roof,false))good=false;
  }
  if(!good)continue;
  const world=packet.placement.toWorld(x,z,roof-RESIDENCE_PENDANT_SIZE_M[1]*.5);
  const maintained=residenceCondition(home)==="maintained";
  // Shadowless omni would illuminate through a partition. The admitted
  // downward cone cannot reach outside the actual room rectangle, and
  // terminates at the real floor, above the lower slab. A lens remains
  // softly emissive, but only this cone supplies dynamic illumination.
  const rangeM=roof-RESIDENCE_PENDANT_SIZE_M[1]*.5-.12-floor.yM+.06;
  const clear=Math.min(x-l,r-x,z-n,f-z)-.12;
  if(rangeM<=0||clear<=0)return;
  const outerConeDeg=Math.min(55,Math.atan2(clear,rangeM)*180/Math.PI);
  return {id:room.key+"/ceiling-lantern-v1",art:{family:"residence-light",kind:"suspended-candle-lantern",variant:maintained?0:1},...world,yaw:0,
   residenceLight:{roomKey:room.key,rangeM,outerConeDeg,intensity:maintained?2.6:1.9,color:[1,.72,.36]}};
 }
}
export function selectResidenceLight(props:readonly ThemedWorldProp[],room:string|undefined,active:ReadonlySet<string>,distance?:(p:ThemedWorldProp)=>number){
 if(!room)return;
 // At most one actual visible room-owned fixture. Static daylight and existing
 // cave/other light paths remain untouched. No light where the model isn't live.
 let best:ThemedWorldProp|undefined,bestDistance:number|undefined;
 for(const p of props){if(p.art.family!=="residence-light"||p.residenceLight?.roomKey!==room||p.residenceLight.enabled===false||!active.has(p.id))continue;
  if(!distance)return p;
  if(!best){best=p;continue;}
  bestDistance??=distance(best);const d=distance(p);if(d<bestDistance){best=p;bestDistance=d;}
 }
 return best;
}

/** An admitted ordinary home has one true source per supported room. The
 * camera may choose a room for contact/reflection detail, but cannot choose
 * which other room lamps switch off. Native IDs and the render roster bound
 * the pool to this house alone. */
export function selectWholeResidenceLights(props:readonly ThemedWorldProp[],owner:string,active:ReadonlySet<string>){
 const found=new Map<string,ThemedWorldProp>(),seen=new Set<string>();
 if(!owner)return [];
 for(const p of props){
  const key=p.residenceLight?.roomKey;
  if(p.art.family!=="residence-light"||!key||!key.startsWith(owner+"/FLOOR/")||p.id!==key+"/ceiling-lantern-v1"||
     p.residenceLight?.enabled===false||!active.has(p.id)||seen.has(p.id))continue;
  seen.add(p.id);if(!found.has(key))found.set(key,p);
 }
 return [...found.values()].sort((a,b)=>a.id.localeCompare(b.id)).slice(0,12);
}
