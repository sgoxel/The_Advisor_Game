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
import type {ThemedWorldProp} from "./themed-world-scene.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type V=readonly [number,number,number];
export type RoomBounce=Readonly<{origin:V;across:V;inward:V;half:V;gain:V}>;
/** One current room and one already rendered, enabled lantern; no room mesh,
 * extra light, texture, shadow pass or distant preview generation is added. */
export function roomBounce(draw:Readonly<{plan:Packet["shell"];placement:Packet["placement"]}>,home:string,lamp:ThemedWorldProp|undefined,frame:LocalRenderFrame,native?:Readonly<{packet:Packet;source:ResidenceInteriorSource}>):RoomBounce|undefined{
 if(!lamp?.residenceLight||lamp.residenceLight.enabled===false)return;
 const key=lamp.residenceLight.roomKey,packet={shell:draw.plan};
 const room=(key.includes("/CIRCULATION-LIGHT/")?residenceCirculationLightRooms(packet,home):residenceDressingRooms(packet,home)).find(r=>r.key===key);
 // Generic keeps now use the same bounded reflection as the legacy keep,
 // but only from the currently installed native keep packet and source receipt.
 let portalOwner:unknown;try{portalOwner=JSON.parse(draw.plan.portalKey)[1];}catch{}
 const nativeKeep=!!(native&&native.packet.shell===draw.plan&&native.packet.placement===draw.placement&&native.packet.portalKey===draw.plan.portalKey&&portalOwner===home&&
  native.source.keepInteriorPilot&&native.source.interiorId===home&&!native.source.ownerId&&native.source.authoredStoreys===3&&native.source.authoredWallHeightM===10&&native.source.hasWindowOpenings&&native.source.closedLeafDetailRange&&draw.plan.storeys===3);
 const keep=nativeKeep||home===KEEP_PILOT.id&&draw.plan.storeys===3||certifiedChateauOwner(home)?.storeys===draw.plan.storeys&&draw.plan.storeys>=4&&draw.plan.storeys<=5&&draw.plan.fortificationRoomPlans?.length===draw.plan.storeys;
 if(!room||!(lamp.id===room.key+"/ceiling-lantern-v1"||keep&&lamp.id.startsWith(room.key+"/ceiling-lantern-v1/")&&/\/[0-3]$/.test(lamp.id)))return;
 const [l,n,r,f]=room.rect,upper=draw.plan.floors[room.storey+1],roof=upper?upper.yM-draw.plan.slabThicknessM:draw.plan.ceiling.yM;
 const a=(l+r)/2,b=(n+f)/2,y=(roof+room.floorYM)/2;
 const project=(x:number,z:number,h:number)=>{const q=draw.placement.toWorld(x,z,h);return frame.sourceToRender(q.x,q.z,q.y);};
 const o=project(a,b,y),A=project(a+1,b,y),B=project(a,b+1,y),ax=A.x-o.x,az=A.z-o.z,bx=B.x-o.x,bz=B.z-o.z,d=ax*bz-az*bx;
 if(!Number.isFinite(d)||Math.abs(d)<1e-12)return;
 const half:V=[(r-l)/2,(roof-room.floorYM)/2,(f-n)/2];
 if(half.some(v=>!Number.isFinite(v)||v<=0||v>(keep?8:5)))return;
 const loc=draw.placement.fromWorld(lamp);
 if(loc.acrossM<l||loc.acrossM>r||loc.inwardM<n||loc.inwardM>f||Math.abs(loc.aboveFloorM-(roof-.16))>.01)return;
 // Larger rooms have a little less reflected energy; the nearby candle cone
 // still supplies directional variation and the base albedo/normal are kept.
 const k=(lamp.art.variant===0?.88:.71)*Math.min(1,Math.sqrt((keep?72:18)/((r-l)*(f-n))));
 return {origin:[o.x,o.y,o.z],across:[bz/d,0,-bx/d],inward:[-az/d,0,ax/d],half,gain:[k,k*.76,k*.49]};
}
export function roomBounceContains(b:RoomBounce,p:V){
 const q=p.map((v,i)=>v-b.origin[i]),dot=(v:V)=>v.reduce((s,x,i)=>s+x*q[i],0);
 return Math.abs(dot(b.across))<=b.half[0]+.018&&Math.abs(q[1]*M)<=b.half[1]+.018&&Math.abs(dot(b.inward))<=b.half[2]+.018;
}
/** Reflected light on this home's interior-facing surfaces only. Bounds are
 * measured in the owning native room's oriented metres, not a global AABB.
 * The normal test prevents illuminating the other face of a partition/slab. */
export function residenceBounceEmission(w:boolean){
 const v=w?"vec3f":"vec3",d=w?"let":"float",vd=w?"let":"vec3",u=w?"uniform.":"";
 const sky=residenceWindowSkyShader(w,true),contact=windowContactShader(w);
 const declarations=["homeBounceOrigin","homeBounceAcross","homeBounceInward","homeBounceHalf","homeBounceGain"].map(n=>w?`uniform ${n}: vec3f;`:`uniform vec3 ${n};`).join("\n");
 return `${declarations}\n${sky.declarations}\n${contact.declarations}\n${w?"fn":"void"} getEmission(){
  ${vd} q=vPositionW-${u}homeBounceOrigin;
  ${vd} local=${v}(dot(q,${u}homeBounceAcross),q.y*${M.toFixed(6)},dot(q,${u}homeBounceInward));
  ${vd} edge=${u}homeBounceHalf-abs(local);
  ${d} inside=step(-.018,min(edge.x,min(edge.y,edge.z)));
  ${d} toward=step(0.0,dot(dVertexNormalW,-q));
  ${d} shade=${ROOM_BOUNCE_EDGE.toFixed(2)}+${ROOM_BOUNCE_NEAR.toFixed(2)}*clamp(min(edge.x,edge.z)*.65,0.0,1.0);
  dEmission=dAlbedo*${u}homeBounceGain*inside*toward*shade;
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
 material.setParameter("homeBounceGain",value(b?.gain));
}
