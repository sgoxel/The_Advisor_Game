import * as pc from "playcanvas";
import {applyResidenceWindowSky,residenceWindowSkyShader} from "./residence-window-skylight.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import {applyResidenceBounce,extraRoomBounceDeclarations,extraRoomBounceShader,roomBouncePoolFor,roomBouncePoolShader,roomBounceOtherDeclarations,type RoomBounce} from "./residence-room-bounce.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
type V=readonly [number,number,number];
/** Conservative room-only reflected contribution; no structural normal mask,
 * no new light, material atlas, per-object group or instance buffer. */
export const RESIDENCE_PROP_BOUNCE_SCALE=.72;
export function residencePropBounceWeight(b:RoomBounce,p:V){
 const q=p.map((v,i)=>v-b.origin[i]),dot=(v:V)=>v.reduce((s,x,i)=>s+x*q[i],0);
 const local:V=[dot(b.across),q[1]*M,dot(b.inward)];
 const e=local.map((v,i)=>b.half[i]-Math.abs(v));
 const t=Math.max(0,Math.min(1,Math.min(...e)/.14));
 return RESIDENCE_PROP_BOUNCE_SCALE*t*t*(3-2*t)*(.70+.30*Math.max(0,Math.min(1,Math.min(e[0],e[2])*.65)))*roomBouncePoolFor(local,b);
}
/** Reject mixed/foreign groups rather than splitting an existing batch.
 * Source row identity is the actual current admission, not a matching name. */
export function residencePropBounceBatch(rows:readonly {row:ThemedWorldProp;point:V}[],owned:ReadonlySet<ThemedWorldProp>,b:RoomBounce){
 return rows.length>0&&rows.every(({row})=>row.art.family==="residence"&&owned.has(row))&&rows.some(({point})=>[b,...b.otherRooms??[]].some(room=>residencePropBounceWeight(room,point)>0));
}
export function residencePropBounceSource(source:ThemedWorldSource|undefined,current:ThemedWorldSource|undefined,lampId:string|undefined,enabled:boolean,b:RoomBounce|undefined){
 return !!(b&&source&&source===current&&source.id.startsWith("residence/")&&Number.isSafeInteger(source.serial)&&source.serial>0&&source.residenceLightRoom?.startsWith(source.id.slice("residence/".length)+"/FLOOR/")&&enabled&&lampId&&source.props.some(p=>p.id===lampId&&p.art.family==="residence-light"&&p.residenceLight?.roomKey===source.residenceLightRoom&&p.residenceLight?.enabled!==false));
}
export function residencePropBounceEmission(w:boolean){
 const v=w?"vec3f":"vec3",d=w?"let":"float",vd=w?"let":"vec3",u=w?"uniform.":"";
 const sky=residenceWindowSkyShader(w,false);
 const declarations=["homeBounceOrigin","homeBounceAcross","homeBounceInward","homeBounceHalf","homeBounceGain","homeBounceLamp"].map(n=>w?`uniform ${n}: vec3f;`:`uniform vec3 ${n};`).join("\n");
 return `${declarations}\n${roomBounceOtherDeclarations(w,"homeBounce")}\n${extraRoomBounceDeclarations(w)}\n${sky.declarations}\n${w?"fn":"void"} getEmission(){
  ${vd} q=vPositionW-${u}homeBounceOrigin;
  ${vd} local=${v}(dot(q,${u}homeBounceAcross),q.y*${M.toFixed(6)},dot(q,${u}homeBounceInward));
  ${vd} edge=${u}homeBounceHalf-abs(local);
  ${d} inside=smoothstep(0.0,.14,min(edge.x,min(edge.y,edge.z)));
  ${roomBouncePoolShader(w,"homeBounce")}
  ${d} shade=(.70+.30*clamp(min(edge.x,edge.z)*.65,0.0,1.0))*pool;
  dEmission=dAlbedo*${u}homeBounceGain*inside*shade*${RESIDENCE_PROP_BOUNCE_SCALE};
  ${extraRoomBounceShader(w,true)}
  if(${u}homeSkyGain.x>0.0){${sky.body}}
 }`;
}
export function installResidencePropBounce(material:pc.StandardMaterial){
 for(const w of [false,true])material.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL).set("emissivePS",residencePropBounceEmission(w));
 applyResidenceBounce(material,undefined);applyResidenceWindowSky(material,undefined);
}
