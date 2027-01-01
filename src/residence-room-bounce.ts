import * as pc from "playcanvas";
import {ROOM_BOUNCE_EDGE,ROOM_BOUNCE_NEAR} from "./enclosed-light-tone.ts";
import {applyResidenceWindowSky,residenceWindowSkyShader} from "./residence-window-skylight.ts";
import {applyWindowContact,windowContactShader} from "./residence-window-contact-shadow.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {KEEP_PILOT} from "./keep-native-plan.ts";
import {certifiedChateauOwner} from "./chateau-native-plan.ts";
import {residenceCirculationLightRooms,residenceDressingRooms} from "./residence-dressing-stream.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type V=readonly [number,number,number];
export type RoomBounce=Readonly<{origin:V;across:V;inward:V;half:V;gain:V;lamp:V;otherLamps:readonly V[];otherRooms?:readonly RoomBounce[]}>;
export const ROOM_BOUNCE_MAX_LAMPS=4;
export type RoomBounceRoster=Readonly<{source:ThemedWorldSource;presented:ReadonlySet<string>}>;
/** Same renderer-admitted current source, not merely a matching lamp ID.
 * The selected dynamic fixture remains primary; order others deterministically. */
export function roomBounceRoster(primary:ThemedWorldProp,roster:RoomBounceRoster|undefined):readonly ThemedWorldProp[]{
 if(!roster)return [];
 const {source,presented}=roster,key=primary.residenceLight?.roomKey;
 if(!key||!Number.isSafeInteger(source.serial)||source.serial<1||source.residenceLightRoom!==key||
  !key.startsWith(source.id.slice("residence/".length)+"/FLOOR/")||!source.id.startsWith("residence/")||!source.props.includes(primary)||!presented.has(primary.id))return [];
 return source.props.filter(p=>p!==primary&&p.id!==primary.id&&p.art.family==="residence-light"&&p.residenceLight?.roomKey===key&&p.residenceLight.enabled!==false&&presented.has(p.id)).sort((a,b)=>a.id.localeCompare(b.id));
}
/** One current room and up to four already rendered, enabled lanterns; no room mesh,
 * extra light, texture, shadow pass or distant preview generation is added. */
export function roomBounce(draw:Readonly<{plan:Packet["shell"];placement:Packet["placement"]}>,home:string,lamp:ThemedWorldProp|undefined,frame:LocalRenderFrame,native?:Readonly<{packet:Packet;source:ResidenceInteriorSource}>,roster?:RoomBounceRoster):RoomBounce|undefined{
 if(!lamp?.residenceLight||lamp.art.family!=="residence-light"||lamp.residenceLight.enabled===false)return;
 const key=lamp.residenceLight.roomKey,packet={shell:draw.plan};
 const room=(key.includes("/CIRCULATION-LIGHT/")?residenceCirculationLightRooms(packet,home):residenceDressingRooms(packet,home)).find(r=>r.key===key);
 // Generic keeps now use the same bounded reflection as the legacy keep,
 // but only from the currently installed native keep packet and source receipt.
 let portalOwner:unknown;try{portalOwner=JSON.parse(draw.plan.portalKey)[1];}catch{}
 const nativeKeep=!!(native&&native.packet.shell===draw.plan&&native.packet.placement===draw.placement&&native.packet.portalKey===draw.plan.portalKey&&portalOwner===home&&
  native.source.keepInteriorPilot&&native.source.interiorId===home&&!native.source.ownerId&&native.source.authoredStoreys===3&&native.source.authoredWallHeightM===10&&native.source.hasWindowOpenings&&native.source.closedLeafDetailRange&&draw.plan.storeys===3);
 const keep=nativeKeep||home===KEEP_PILOT.id&&draw.plan.storeys===3||certifiedChateauOwner(home)?.storeys===draw.plan.storeys&&draw.plan.storeys>=4&&draw.plan.storeys<=5&&draw.plan.fortificationRoomPlans?.length===draw.plan.storeys;
 if(!room)return;
 const lampId=(id:string)=>id===room.key+"/ceiling-lantern-v1"||keep&&id.startsWith(room.key+"/ceiling-lantern-v1/")&&/^\d$/.test(id.slice((room.key+"/ceiling-lantern-v1/").length))&&/\/[0-3]$/.test(id);
 if(!lampId(lamp.id))return;
 const [l,n,r,f]=room.rect,upper=draw.plan.floors[room.storey+1],roof=upper?upper.yM-draw.plan.slabThicknessM:draw.plan.ceiling.yM;
 const a=(l+r)/2,b=(n+f)/2,y=(roof+room.floorYM)/2;
 const project=(x:number,z:number,h:number)=>{const q=draw.placement.toWorld(x,z,h);return frame.sourceToRender(q.x,q.z,q.y);};
 const o=project(a,b,y),A=project(a+1,b,y),B=project(a,b+1,y),ax=A.x-o.x,az=A.z-o.z,bx=B.x-o.x,bz=B.z-o.z,d=ax*bz-az*bx;
 if(!Number.isFinite(d)||Math.abs(d)<1e-12)return;
 const half:V=[(r-l)/2,(roof-room.floorYM)/2,(f-n)/2];
 if(half.some(v=>!Number.isFinite(v)||v<=0||v>(keep?8:5)))return;
 const mounted=(p:ThemedWorldProp):V|undefined=>{
  if(p.art.family!=="residence-light"||p.residenceLight?.roomKey!==key||p.residenceLight.enabled===false||!lampId(p.id))return;
  const loc=draw.placement.fromWorld(p);
  if(![loc.acrossM,loc.inwardM,loc.aboveFloorM].every(Number.isFinite)||loc.acrossM<l||loc.acrossM>r||loc.inwardM<n||loc.inwardM>f||Math.abs(loc.aboveFloorM-(roof-.16))>.01)return;
  return [loc.acrossM-a,loc.aboveFloorM-y,loc.inwardM-b];
 };
 const anchor=mounted(lamp);if(!anchor)return;
 const otherLamps:V[]=[],seen=new Set([lamp.id]);
 for(const p of roster?.source.id==="residence/"+home?roomBounceRoster(lamp,roster):[]){
  if(seen.has(p.id))continue;
  const q=mounted(p);if(!q)continue;
  seen.add(p.id);otherLamps.push(q);if(otherLamps.length===ROOM_BOUNCE_MAX_LAMPS-1)break;
 }
 // Larger rooms have a little less reflected energy; the nearby candle cone
 // still supplies directional variation and the base albedo/normal are kept.
 const k=(lamp.art.variant===0?.88:.71)*Math.min(1,Math.sqrt((keep?72:18)/((r-l)*(f-n))));
 return {origin:[o.x,o.y,o.z],across:[bz/d,0,-bx/d],inward:[-az/d,0,ax/d],half,gain:[k,k*.76,k*.49],lamp:anchor,otherLamps};
}
/** One selected, actual ceiling fixture. Broad cheap reflected pool, not a
 * shadow ray or additional direct light. Peak below the lamp; little reflected
 * energy remains distant/above it. Shared CPU and GLSL/WGSL formula. */
export function roomBouncePool(local:V,half:V,lamp:V):number{
 const dx=local[0]-lamp[0],dz=local[2]-lamp[2],radius=Math.max(1.5,Math.min(2.4,Math.min(half[0],half[2])*.5));
 const below=Math.max(0,Math.min(1,(lamp[1]-local[1]+.20)*.8));
 return .08+.16*below+(.12+.64*below)/(1+(dx*dx+dz*dz)/(radius*radius));
}
export function roomBouncePoolFor(local:V,b:RoomBounce){
 return Math.max(roomBouncePool(local,b.half,b.lamp),...b.otherLamps.slice(0,ROOM_BOUNCE_MAX_LAMPS-1).map(p=>roomBouncePool(local,b.half,p)));
}
export function roomBouncePoolShader(w:boolean,prefix:string){
 const u=w?"uniform.":"",d=w?"let":"float",v=w?"vec3f":"vec3";
 return `${d} poolRadius=clamp(min(${u}${prefix}Half.x,${u}${prefix}Half.z)*.5,1.5,2.4);
  ${w?"let":v} poolDelta=local-${u}${prefix}Lamp;
  ${d} poolBelow=clamp((-poolDelta.y+.20)*.8,0.0,1.0);
  ${w?"var":"float"} pool=.08+.16*poolBelow+(.12+.64*poolBelow)/(1.0+dot(poolDelta.xz,poolDelta.xz)/(poolRadius*poolRadius));
  ${Array.from({length:ROOM_BOUNCE_MAX_LAMPS-1},(_,i)=>`if(${u}${prefix}OtherLamp${i}.w>0.0){
   ${w?"let":v} otherDelta=local-${u}${prefix}OtherLamp${i}.xyz;
   ${d} otherBelow=clamp((-otherDelta.y+.20)*.8,0.0,1.0);
   pool=max(pool,.08+.16*otherBelow+(.12+.64*otherBelow)/(1.0+dot(otherDelta.xz,otherDelta.xz)/(poolRadius*poolRadius)));
  }`).join("\n")}`;
}
export function roomBounceOtherDeclarations(w:boolean,prefix:string){
 return Array.from({length:ROOM_BOUNCE_MAX_LAMPS-1},(_,i)=>w?`uniform ${prefix}OtherLamp${i}: vec4f;`:`uniform vec4 ${prefix}OtherLamp${i};`).join("\n");
}
export function applyRoomBounceOtherLamps(target:Pick<pc.Material,"setParameter">|Pick<pc.MeshInstance,"setParameter">,prefix:string,b:RoomBounce|undefined){
 for(let i=0;i<ROOM_BOUNCE_MAX_LAMPS-1;i++){const p=b?.otherLamps[i];target.setParameter(prefix+"OtherLamp"+i,p?[...p,1]:[0,0,0,0]);}
}
export function roomBounceContains(b:RoomBounce,p:V){
 const q=p.map((v,i)=>v-b.origin[i]),dot=(v:V)=>v.reduce((s,x,i)=>s+x*q[i],0);
 return Math.abs(dot(b.across))<=b.half[0]+.018&&Math.abs(q[1]*M)<=b.half[1]+.018&&Math.abs(dot(b.inward))<=b.half[2]+.018;
}
// One ordinary house has at most twelve supported room circuits. These
// reflected terms are native room volumes from real, admitted lamp sources.
// No extra meshes, shadow draws, window light or global ambient boost.
export const HOME_ROOM_BOUNCE_MAX=12;
const EXTRA_FIELDS=["Origin","Across","Inward","Half","Gain","Lamp"] as const;
export function extraRoomBounceDeclarations(w:boolean){
 return Array.from({length:HOME_ROOM_BOUNCE_MAX-1},(_,i)=>EXTRA_FIELDS.map(n=>w?`uniform homeExtra${i}${n}: vec3f;`:`uniform vec3 homeExtra${i}${n};`).join("\n")).join("\n");
}
export function extraRoomBounceShader(w:boolean,prop=false){
 const u=w?"uniform.":"",v=w?"vec3f":"vec3",vd=w?"let":"vec3",d=w?"let":"float";
 return Array.from({length:HOME_ROOM_BOUNCE_MAX-1},(_,i)=>{
  const k=u+"homeExtra"+i;
  const inside=prop?"smoothstep(0.0,.14,min(edgeR.x,min(edgeR.y,edgeR.z)))":"step(-.018,min(edgeR.x,min(edgeR.y,edgeR.z)))";
  const shade=prop?"(.70+.30*clamp(min(edgeR.x,edgeR.z)*.65,0.0,1.0))*.72":`(${ROOM_BOUNCE_EDGE.toFixed(2)}+${ROOM_BOUNCE_NEAR.toFixed(2)}*clamp(min(edgeR.x,edgeR.z)*.65,0.0,1.0))*step(0.0,dot(dVertexNormalW,-qR))`;
  return `if(${k}Gain.x>0.0){
   ${vd} qR=vPositionW-${k}Origin;
   ${vd} localR=${v}(dot(qR,${k}Across),qR.y*${M.toFixed(6)},dot(qR,${k}Inward));
   ${vd} edgeR=${k}Half-abs(localR);
   ${d} insideR=${inside};
   if(insideR>0.0){
    ${d} radiusR=clamp(min(${k}Half.x,${k}Half.z)*.5,1.5,2.4);
    ${vd} deltaR=localR-${k}Lamp;
    ${d} belowR=clamp((-deltaR.y+.20)*.8,0.0,1.0);
    ${d} poolR=.08+.16*belowR+(.12+.64*belowR)/(1.0+dot(deltaR.xz,deltaR.xz)/(radiusR*radiusR));
    dEmission=max(dEmission,dAlbedo*${k}Gain*insideR*poolR*${shade});
   }
  }`;
 }).join("\n");
}
export function applyExtraRoomBounces(material:Pick<pc.Material,"setParameter">|Pick<pc.MeshInstance,"setParameter">,b:RoomBounce|undefined){
 const zero=[0,0,0];
 for(let i=0;i<HOME_ROOM_BOUNCE_MAX-1;i++){
  const r=b?.otherRooms?.[i],values=[r?.origin,r?.across,r?.inward,r?.half,r?.gain,r?.lamp];
  EXTRA_FIELDS.forEach((f,j)=>material.setParameter("homeExtra"+i+f,values[j]?[...values[j]!]:zero));
 }
}
/** Reflected light on this home's interior-facing surfaces only. Bounds are
 * measured in the owning native room's oriented metres, not a global AABB.
 * The normal test prevents illuminating the other face of a partition/slab. */
export function residenceBounceEmission(w:boolean){
 const v=w?"vec3f":"vec3",d=w?"let":"float",vd=w?"let":"vec3",u=w?"uniform.":"";
 const sky=residenceWindowSkyShader(w,true),contact=windowContactShader(w);
 const declarations=["homeBounceOrigin","homeBounceAcross","homeBounceInward","homeBounceHalf","homeBounceGain","homeBounceLamp"].map(n=>w?`uniform ${n}: vec3f;`:`uniform vec3 ${n};`).join("\n");
 return `${declarations}\n${roomBounceOtherDeclarations(w,"homeBounce")}\n${extraRoomBounceDeclarations(w)}\n${sky.declarations}\n${contact.declarations}\n${w?"fn":"void"} getEmission(){
  ${vd} q=vPositionW-${u}homeBounceOrigin;
  ${vd} local=${v}(dot(q,${u}homeBounceAcross),q.y*${M.toFixed(6)},dot(q,${u}homeBounceInward));
  ${vd} edge=${u}homeBounceHalf-abs(local);
  ${d} inside=step(-.018,min(edge.x,min(edge.y,edge.z)));
  ${d} toward=step(0.0,dot(dVertexNormalW,-q));
  ${roomBouncePoolShader(w,"homeBounce")}
  ${d} shade=(${ROOM_BOUNCE_EDGE.toFixed(2)}+${ROOM_BOUNCE_NEAR.toFixed(2)}*clamp(min(edge.x,edge.z)*.65,0.0,1.0))*pool;
  dEmission=dAlbedo*${u}homeBounceGain*inside*toward*shade;
  ${extraRoomBounceShader(w)}
  if(${u}homeSkyGain.x>0.0){${vd} contactPreSky=dEmission;${sky.body}${contact.body}}
 }`;
}
export function installResidenceBounce(material:pc.StandardMaterial){
 for(const w of [false,true])material.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL).set("emissivePS",residenceBounceEmission(w));
 applyResidenceBounce(material,undefined);applyResidenceWindowSky(material,undefined);applyWindowContact(material,[]);
}
export function applyResidenceBounce(material:pc.StandardMaterial,b:RoomBounce|undefined){
 const zero=[0,0,0];
 const value=(v:V|undefined)=>v?[...v]:zero;
 material.setParameter("homeBounceOrigin",value(b?.origin));material.setParameter("homeBounceAcross",value(b?.across));
 material.setParameter("homeBounceInward",value(b?.inward));material.setParameter("homeBounceHalf",value(b?.half));
 material.setParameter("homeBounceGain",value(b?.gain));material.setParameter("homeBounceLamp",value(b?.lamp));applyRoomBounceOtherLamps(material,"homeBounce",b);applyExtraRoomBounces(material,b);
}
