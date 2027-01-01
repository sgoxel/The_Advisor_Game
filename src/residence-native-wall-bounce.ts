import * as pc from "playcanvas";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {NATIVE_MASONRY_INTERIOR_TAG} from "./native-masonry-faces.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import {ROOM_BOUNCE_EDGE,ROOM_BOUNCE_NEAR} from "./enclosed-light-tone.ts";
import {roomBouncePoolFor,roomBouncePoolShader,roomBounceOtherDeclarations,applyRoomBounceOtherLamps,extraRoomBounceDeclarations,extraRoomBounceShader,applyExtraRoomBounces,type RoomBounce} from "./residence-room-bounce.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
type V=readonly [number,number,number];
const names=["nativeWallOrigin","nativeWallAcross","nativeWallInward","nativeWallHalf","nativeWallGain","nativeWallLamp"] as const;
const wallData=(b:RoomBounce|undefined)=>[b?.origin,b?.across,b?.inward,b?.half,b?.gain,b?.lamp] as const;
const epsilon=.03;
const nativeOrdinaryWalls=(s:ResidenceInteriorSource|undefined)=>Boolean(s?.ownerId&&(s.hasWindowOpenings||s.hasUpperLeftWindowOpenings)&&!s.keepInteriorPilot&&!s.chateauInteriorPilot&&!s.farmsteadInteriorPilot&&!s.watchhouseInteriorPilot&&!s.forgeInteriorPilot&&!s.butcherInteriorPilot);
const nativeWalls=(s:ResidenceInteriorSource)=>Boolean(s.keepInteriorPilot||s.chateauInteriorPilot||nativeOrdinaryWalls(s));
/** Source-native masonry only. Owner mesh lease is verified by caller;
 * only tagged actual inner faces and the current exact owner can receive it. */
/** Adjacent ordinary structures cannot carry our tag. If another tagged
 * owner could overlap this footprint, fail closed rather than share light. */
export function nativeMasonryOwnerExclusive(source:ResidenceInteriorSource|undefined,others:readonly ResidenceInteriorSource[]|undefined){
 if(!source||!others?.includes(source)||!(source.unitsPerMetreX>0&&source.unitsPerMetreZ>0))return false;
 return others.every(other=>other===source||!nativeWalls(other)||
   Math.hypot(wrapSourceX(other.centreX-source.centreX)/source.unitsPerMetreX,(other.centreZ-source.centreZ)/source.unitsPerMetreZ)>
   Math.hypot(source.halfWidthM,source.halfDepthM)+Math.hypot(other.halfWidthM,other.halfDepthM)+.5);
}
export function nativeMasonryBounce(source:ResidenceInteriorSource|undefined,owner:string,b:RoomBounce|undefined){
 return source?.interiorId===owner&&nativeWalls(source)&&(source.hasWindowOpenings||source.hasUpperLeftWindowOpenings)&&
  source.closedLeafDetailRange&&b&&b.gain[0]>0?b:undefined;
}
/** Same opaque semantic face, exact current oriented room, facing inward.
 * CPU mirror is for narrow tests; no frame-time geometry scan. */
export function nativeMasonryBounceWeight(b:RoomBounce|undefined,p:V,n:V,tag:number):number{
 if(!b||(tag!==NATIVE_MASONRY_INTERIOR_TAG&&tag!==WORLD_SURFACE.interiorPlaster)||Math.abs(n[1])>.12)return 0;
 if(b.otherRooms?.length)return Math.max(nativeMasonryBounceWeight({...b,otherRooms:undefined},p,n,tag),...b.otherRooms.map(room=>nativeMasonryBounceWeight(room,p,n,tag)));
 const q=p.map((v,i)=>v-b.origin[i]),dot=(v:V)=>v.reduce((s,x,i)=>s+x*q[i],0);
 const local:V=[dot(b.across),q[1]*M,dot(b.inward)];
 const edge=local.map((v,i)=>b.half[i]-Math.abs(v));
 if(Math.min(...edge)<-epsilon||dot(n)>=0)return 0;
 return (ROOM_BOUNCE_EDGE+ROOM_BOUNCE_NEAR*Math.max(0,Math.min(1,Math.min(edge[0],edge[2])*.65)))*roomBouncePoolFor(local,b);
}
export function nativeMasonryBounceEmission(w:boolean){
 const v=w?"vec3f":"vec3",vd=w?"let":"vec3",u=w?"uniform.":"",d=w?"let":"float";
 const declarations=names.map(n=>w?`uniform ${n}: vec3f;`:`uniform vec3 ${n};`).join("\n");
 return `${declarations}\n${roomBounceOtherDeclarations(w,"nativeWall")}\n${extraRoomBounceDeclarations(w)}\n${w?"fn":"void"} getEmission(){
  dEmission=${v}(0.0);
  if(${u}nativeWallGain.x>0.0 && (abs(vVertexColor.a*255.0-${NATIVE_MASONRY_INTERIOR_TAG}.0)<0.5 || abs(vVertexColor.a*255.0-${WORLD_SURFACE.interiorPlaster}.0)<0.5) && abs(dVertexNormalW.y)<.12){
    ${vd} q=vPositionW-${u}nativeWallOrigin;
    ${vd} local=${v}(dot(q,${u}nativeWallAcross),q.y*${M.toFixed(6)},dot(q,${u}nativeWallInward));
    ${vd} edge=${u}nativeWallHalf-abs(local);
    if(min(edge.x,min(edge.y,edge.z))>=-${epsilon} && dot(dVertexNormalW,-q)>0.0){
      ${roomBouncePoolShader(w,"nativeWall")}
      ${d} shade=(${ROOM_BOUNCE_EDGE.toFixed(2)}+${ROOM_BOUNCE_NEAR.toFixed(2)}*clamp(min(edge.x,edge.z)*.65,0.0,1.0))*pool;
      dEmission=dAlbedo*${u}nativeWallGain*shade;
    }
    ${extraRoomBounceShader(w)}
  }
 }`;
}
/** One existing structures draw; defaults are zero for every other draw. */
export function installNativeMasonryBounce(material:pc.StandardMaterial){
 for(const w of [false,true])material.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL).set("emissivePS",nativeMasonryBounceEmission(w));
 applyNativeMasonryBounce(material,undefined);
}
export function applyNativeMasonryBounce(target:Pick<pc.Material,"setParameter">|Pick<pc.MeshInstance,"setParameter">,b:RoomBounce|undefined){
 const data=wallData(b);
 names.forEach((name,i)=>target.setParameter(name,data[i]?[...data[i]!]:[0,0,0]));applyRoomBounceOtherLamps(target,"nativeWall",b);applyExtraRoomBounces(target,b);
}
