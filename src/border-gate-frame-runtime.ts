import {WORLD_SEED,finalSurfaceAt,type Tile} from "./world.ts";
import {transportNetwork} from "./transport-network.ts";
import {inspectionTile,inspectionHalo} from "./inspection-view.ts";
import {forestCoverForTile} from "./forest-cover.ts";
import {vegetationForTile} from "./vegetation.ts";
import {pilotBorderWatchtowerSource,PILOT_BORDER_CROSSING} from "./border-watchtower-source.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import {mergeGeometry} from "./site-geometry.ts";
import {elevationToRenderY} from "./render-frame.ts";
import {wrapSourceX} from "./planet.ts";
import type {Geometry,TileGeometry} from "./geometry-core.ts";

const PILOT_GATE_OWNER="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1430893/815675/PATCH";
export type BorderGatePacketReceipt=Readonly<{
 id:string;crossingCode:string;roadCode:string;nativeOwner:string;towerOwner:string;
 centre:{x:number;z:number};across:{x:number;z:number};along:{x:number;z:number};unitsX:number;unitsZ:number;
 clearWidthM:number;clearHeightM:number;baseYM:number;
}>;
export function gateFrameLocalToSource(r:BorderGatePacketReceipt,x:number,z:number){
 return {x:wrapSourceX(r.centre.x+(x*r.across.x+z*r.along.x)*r.unitsX),z:r.centre.z+(x*r.across.z+z*r.along.z)*r.unitsZ};
}
let cached:BorderGatePacketReceipt|undefined;
/** Actual crossing marker, not a new graph node or route. The open framing
 * can be built only over its exact existing 8m owned road with dry native
 * support for both stone piers, outside the road and shoulder. */
export function nativeBorderGateFrame():BorderGatePacketReceipt|undefined{
 if(cached)return cached;
 const tower=pilotBorderWatchtowerSource(),c=transportNetwork.borderCrossings.find(r=>r.code===PILOT_BORDER_CROSSING);
 const road=c&&transportNetwork.roadEdges.find(r=>r.code===c.roadCode);
 if(!tower||!c||!road||road.widthM!==8||road.borderCrossingCode!==c.code||
    inspectionTile(c.x,c.z)?.key!==PILOT_GATE_OWNER||tower.nativeOwner===PILOT_GATE_OWNER)return;
 // Snap the local requested station to the actual post-crossing road
 // segment: the native border alignment changes bearing at the marker.
 const candidate=(offsetM:number):BorderGatePacketReceipt|undefined=>{
 const desired={x:tower.axisAlong.x*offsetM,z:tower.axisAlong.z*offsetM};
 let nearest:{x:number;z:number;dx:number;dz:number;d:number}|undefined;
 const local=(q:{x:number;z:number})=>({x:wrapSourceX(q.x-c.x)/tower.unitsX,z:(q.z-c.z)/tower.unitsZ});
 for(let i=1;i<road.centerline.length;i++){
  const a=local(road.centerline[i-1]),b=local(road.centerline[i]),dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);if(l<1e-6)continue;
  const t=Math.max(0,Math.min(1,((desired.x-a.x)*dx+(desired.z-a.z)*dz)/(l*l))),x=a.x+t*dx,z=a.z+t*dz,d=Math.hypot(x-desired.x,z-desired.z);
  if(!nearest||d<nearest.d)nearest={x,z,dx:dx/l,dz:dz/l,d};
 }
 if(!nearest||nearest.d>4)return;
 const dir=nearest.dx*tower.axisAlong.x+nearest.dz*tower.axisAlong.z<0?-1:1,along={x:nearest.dx*dir,z:nearest.dz*dir},
  turn=(-along.z*tower.axisInward.x+along.x*tower.axisInward.z)<0?-1:1,across={x:-along.z*turn,z:along.x*turn};
 const frame:BorderGatePacketReceipt={id:c.code+"/OPEN-GATE/v1",crossingCode:c.code,roadCode:road.code,nativeOwner:PILOT_GATE_OWNER,towerOwner:tower.nativeOwner,
  // The same native border road, a bounded short approach from the marker.
  // Exact marker and nearer variants failed a fine owner seam/crown check;
  // this offset avoids cutting unrelated real trees or duplicating a gate.
  centre:{x:wrapSourceX(c.x+nearest.x*tower.unitsX),z:c.z+nearest.z*tower.unitsZ},across,along,unitsX:tower.unitsX,unitsZ:tower.unitsZ,
  clearWidthM:9.6,clearHeightM:4.7,baseYM:0};
 for(const x of [-6.32,6.32])for(const z of [-1,2.05]){
  const q=gateFrameLocalToSource(frame,x,z);if(inspectionTile(q.x,q.z)?.key!==PILOT_GATE_OWNER)return;
 }
 const gateTile=inspectionTile(frame.centre.x,frame.centre.z),halo=gateTile&&inspectionHalo(gateTile);
 if(!halo||gateTile?.key!==PILOT_GATE_OWNER)return;
 const clearance=(q:{x:number;z:number})=>{
  const a=wrapSourceX(q.x-frame.centre.x)/frame.unitsX,b=(q.z-frame.centre.z)/frame.unitsZ,
   x=a*frame.across.x+b*frame.across.z,z=a*frame.along.x+b*frame.along.z;
  return Math.hypot(Math.max(0,Math.abs(x)-6.32),Math.max(0,z-2.05,-1-z));
 };
 for(const t of halo){
  if(vegetationForTile(t).features.some(v=>clearance(v)<2))return;
  if(forestCoverForTile(t).patches.some(v=>clearance(v)<v.radiusM+.30))return;
 }
 let minimum=Infinity,maximum=-Infinity,roadTop=-Infinity;
 for(const side of [-1,1])for(let x=4.8;x<=6.201;x+=.35)for(let z=-.9;z<=.901;z+=.3){
  const q=gateFrameLocalToSource(frame,side*x,z),s=finalSurfaceAt(q.x,q.z);
  if(inspectionTile(q.x,q.z)?.key!==PILOT_GATE_OWNER||s.water.kind!=="none"||!s.walkable||s.reservedUse||s.groundMaterial==="Road"||s.deckHeight!==null)return;
  minimum=Math.min(minimum,s.groundHeight);maximum=Math.max(maximum,s.groundHeight);
 }
 // Existing road remains untouched throughout the opening. Verify native
 // road centre, edges and height under the projected beam, not just its icon.
 for(let x=-3.8;x<=3.801;x+=.4)for(let z=-.8;z<=.801;z+=.4){
  const q=gateFrameLocalToSource(frame,x,z),s=finalSurfaceAt(q.x,q.z);
  if(s.groundMaterial!=="Road"||s.groundMaterialOwnerId!==road.code||!s.walkable||s.water.kind!=="none")return;
  roadTop=Math.max(roadTop,s.groundHeight);
 }
 if(maximum-minimum>.15||!Number.isFinite(roadTop))return;
 return Object.freeze({...frame,baseYM:Math.max(maximum,roadTop)+.015});
 };
 for(const distance of [6.5,8.5,10.5,12.5,14.5,16.5]){
  const found=candidate(distance);
  if(found)return cached=found;
 }
}
export function buildNativeBorderGateFrame(r:BorderGatePacketReceipt):Geometry{
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
 type V=readonly [number,number,number];
 const stone=[146,143,131,WORLD_SURFACE.stone],edge=[122,119,108,WORLD_SURFACE.stone],wood=[123,85,53,WORLD_SURFACE.wood];
 function quad(a:V,b:V,c:V,d:V,t:readonly number[]){
  const u=b.map((v,i)=>v-a[i]),v=c.map((q,i)=>q-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],L=Math.hypot(...n),k=positions.length/3;
  for(const p of [a,b,c,d]){positions.push(...p);normals.push(...n.map(x=>x/L));colors.push(...t);}
  indices.push(k,k+1,k+2,k,k+2,k+3);
 }
 function box(x:number,y:number,z:number,X:number,Y:number,Z:number,t:readonly number[]){
  const a:V=[x,y,z],b:V=[X,y,z],c:V=[X,y,Z],d:V=[x,y,Z],A:V=[x,Y,z],B:V=[X,Y,z],C:V=[X,Y,Z],D:V=[x,Y,Z];
  quad(A,D,C,B,t);quad(a,b,c,d,t);quad(a,A,B,b,t);quad(b,B,C,c,t);quad(c,C,D,d,t);quad(d,D,A,a,t);
 }
 for(const side of [-1,1]){
  const a=side<0?-6.2:4.8,b=a+1.4;
  box(a,-.2,-.9,b,5.65,.9,stone);
  box(a-.12,5.55,-.98,b+.12,5.88,.98,edge);
  // Open gate leaves folded against the outside piers. No collision body
  // or support is inserted into the existing 9.6m opening.
  const panel=side<0?-5.04:4.88;
  box(panel,.07,.85,panel+.16,3.8,2.05,wood);
 }
 box(-6.2,r.clearHeightM,-.68,6.2,5.34,.68,wood);
 box(-6.2,5.34,-.84,6.2,5.74,.84,stone);
 for(let i=0;i<9;i++){const a=-5.95+i*1.40;box(a,5.74,-.84,a+.72,6.27,-.29,stone);box(a,5.74,.29,a+.72,6.27,.84,stone);}
 return {positions:Float32Array.from(positions),indices:Uint32Array.from(indices),normals:Float32Array.from(normals),colors:Uint8Array.from(colors)};
}
/** Single owner, actual visible structure and ordinary solid collision.
 * No walkable top, road overlay, new road ID or gate closure is added. */
export function appendNativeBorderGateFrame(tile:Tile,data:TileGeometry){
 if(WORLD_SEED!=="ADVISOR-0126-ALDERWICK"||tile.size!==2||tile.key!==PILOT_GATE_OWNER||data.inspectionBorderGate)return;
 const r=nativeBorderGateFrame();if(!r||r.nativeOwner!==tile.key)return;
 const g=buildNativeBorderGateFrame(r),positions=new Float32Array(g.positions.length),indices=g.indices.slice(),
  ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2,reflected=r.across.x*r.along.z-r.across.z*r.along.x<0;
 for(let i=0;i<positions.length;i+=3){const q=gateFrameLocalToSource(r,g.positions[i],g.positions[i+2]);
  positions.set([wrapSourceX(q.x-ox),elevationToRenderY(r.baseYM+g.positions[i+1]),q.z-oz],i);}
 if(reflected)for(let i=0;i<indices.length;i+=3){const a=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=a;}
 data.structures=mergeGeometry(data.structures,{positions,indices,normals:g.normals.slice(),colors:g.colors.slice()});
 data.inspectionBorderGate=r;
}

