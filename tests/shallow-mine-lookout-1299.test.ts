import assert from "node:assert/strict";
import test from "node:test";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionSceneryFringe} from "../src/inspection-terrain-streaming.ts";
import {caveMouthFootprint,prepareCaveMouthPacket,cavePortalFrame} from "../src/cave-runtime-packet.ts";
import {planMineInterior} from "../src/mine-route-plan.ts";
import {buildMineShell} from "../src/mine-shell-geometry.ts";
import {LOOKOUT_MINE_ID as id} from "../src/mine-portal-lookout.ts";
const seed="ADVISOR-0126-ALDERWICK";
const x=-49486.180145587496,z=7858.221464643144,tile=inspectionTile(x,z);assert(tile);
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
const natural=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:natural.replaced});if(natural.replaced)data.terrain=natural.geometry;
data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
const mouth=data.mineMouthReceipts?.find(m=>m.interiorId===id);assert(mouth);const mine=planMineInterior(seed,caveMouthFootprint(mouth));assert(mine);assert.equal(mine.variant,"shallow-braced");
const packet=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,mouth,mine.shell,new LocalRenderFrame(x,z),"mine",(_p,ids)=>buildMineShell(mine,ids));assert(packet);
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
const tf=cavePortalFrame(mouth,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2))!;
type P=readonly [number,number,number];
const sub=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],cross=(a:P,b:P):P=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a:P,b:P)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function ray(from:P,to:P,g:Geometry,name:string){
 const p=Array.from({length:g.positions.length/3},(_,i):P=>{const j=i*3,q=tf.local(g.positions[j]*SCALE,g.positions[j+2]*SCALE);return [q.acrossM,g.positions[j+1]*SCALE-mouth!.thresholdHeightM,q.inwardM]});
 const d=sub(to,from),hits:any[]=[];
 for(let i=0;i<g.indices.length;i+=3){
  const tri=[p[g.indices[i]],p[g.indices[i+1]],p[g.indices[i+2]]],e1=sub(tri[1],tri[0]),e2=sub(tri[2],tri[0]),h=cross(d,e2),det=dot(e1,h);
  if(Math.abs(det)<1e-12)continue;
  const q=sub(from,tri[0]),u=dot(q,h)/det;if(u<0||u>1)continue;
  const r=cross(q,e1),v=dot(d,r)/det;if(v<0||u+v>1)continue;
  const t=dot(e2,r)/det;if(t>0&&t<1)hits.push({name,t,i,det,at:from.map((x,j)=>x+d[j]*t),tri});
 }
 return hits;
}

import {tileAt,selectTiles} from "../src/world.ts";
import {inspectionTerrainCoverageView} from "../src/inspection-view.ts";
const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);

import {prepareMineLookoutScope,mineLookoutUniforms,mineLookoutMasksCoarse,mineLookoutNearHall,mineLookoutExterior,LOOKOUT_BOUNDS} from "../src/mine-portal-lookout.ts";
import {pauseSurfacePresentation} from "../src/underground-surface-presentation.ts";
const scope=prepareMineLookoutScope(mouth,mine.shell,tile);assert(scope);
const cover=selectTiles(inspectionTerrainCoverageView({x,z},1200/800,800,false,1000),600,16);
const coarseOwner=cover.find(t=>t.key==="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L15/23023/13008/PATCH");assert(coarseOwner);
const coarse=buildTile(coarseOwner,{terrainOnly:true});convertTileGeometryToEnu(coarseOwner,coarse);
function intoOwnerFrame(t:typeof tile,g:Geometry){
 const a=frame.patchTransform(t),r=a.yawDegrees*Math.PI/180,c=Math.cos(r),si=Math.sin(r);
 const positions=g.positions.slice();
 for(let i=0;i<positions.length;i+=3){
   const xx=positions[i],zz=positions[i+2];
   positions[i]=a.x+c*xx+si*zz;positions[i+2]=a.z-si*xx+c*zz;
 }
 return {...g,positions};
}
const coarseLocal=intoOwnerFrame(coarseOwner,coarse.terrain);
test("actual shallow mine exterior false coarse hill, with clear real native aperture, is narrowly masked",()=>{
 const u=mineLookoutUniforms(scope,frame,()=>true);assert(u);
 assert.deepEqual(Array.from(u.bounds).map(q=>Math.round(q*100)/100),[3.2,-4.5,.25,0]);
 const rays=[.8,2,4.2].flatMap(b=>[-6,0,6].flatMap(a=>[1.6,3.5].map(y=>({
  from:[0,1.68-.18*b,b] as P,to:[a,y,-20] as P
 }))));
 // Verify actual adjacent fine owners along every sampled look-out ray;
 // the false coarse face crosses the mouth's fine patch boundary.
 const fineTiles=new Map<string,typeof tile>();
 for(const {from,to} of rays)for(let i=0;i<=40;i++){
  const t=i/40,a=from[0]+(to[0]-from[0])*t,b=from[2]+(to[2]-from[2])*t;
  const point=tf.toSource(a,b),owner=inspectionTile(point.x,point.z);assert(owner);
  assert(scope.requiredFineKeys.includes(owner.key));
  if(owner.key!==tile.key)fineTiles.set(owner.key,owner);
 }
 const fine=[{name:"owner terrain",g:packet.terrain},{name:"owner structures",g:packet.structures},
  {name:"owner detail",g:data.detail},{name:"installed shell",g:packet.first.geometry}];
 for(const t of fineTiles.values()){
  const n=rebuildNaturalSurface(t,empty);let d=buildTile(t,{skipBaseTerrain:n.replaced});
  if(n.replaced)d.terrain=n.geometry;
  d=refineTileSurfacePresentation(t,d,n.replaced,n.waterBoundary4);appendWildernessGeometry(t,d);convertTileGeometryToEnu(t,d);
  for(const key of ["terrain","structures","detail"] as const)fine.push({name:t.key+"/"+key,g:intoOwnerFrame(t,d[key])});
 }
 for(const {from,to} of rays){
  const hit=ray(from,to,coarseLocal,"coarse").sort((a,b)=>a.t-b.t)[0];
  assert(hit,"coarse false face before exterior");
  assert.equal(hit.i,19281);
  assert(hit.at[2]<-1.7&&hit.at[2]>-3.3);
  assert(!fine.some(g=>ray(from,to,g.g,g.name).some(h=>h.t<=hit.t)),"actual local exterior remains unobstructed before false coarse");
  const world=tf.project(hit.at[0],hit.at[2],hit.at[1]);
  assert(mineLookoutMasksCoarse(u,world),"signed bounds remove fake hill");
 }
 assert(!mineLookoutMasksCoarse(u,tf.project(0,-5,1)));
 assert(!mineLookoutMasksCoarse(u,tf.project(3.4,-2,1)));
 assert(!mineLookoutMasksCoarse(u,tf.project(0,1,1)));
 console.log(JSON.stringify({rays:rays.length,coarse:coarseOwner.key,falseTriangle:19281,fineOwners:[tile.key,...fineTiles.keys()],bounds:LOOKOUT_BOUNDS}));
});
test("only the committed exact mine entrance restores outward native sources; deep pause remains unchanged",()=>{
 assert.equal(prepareMineLookoutScope({...mouth,interiorId:id+"-other"},mine.shell,tile),undefined);
 assert.equal(prepareMineLookoutScope(mouth,mine.shell,{...tile,key:"foreign"}),undefined);
 assert(mineLookoutNearHall(scope,true,"underground",{acrossM:0,inwardM:.8}));
 assert(mineLookoutNearHall(scope,true,"underground",{acrossM:0,inwardM:4.2}));
 assert(!mineLookoutNearHall(scope,false,"underground",{acrossM:0,inwardM:.8}));
 assert(!mineLookoutNearHall(scope,true,"surface",{acrossM:0,inwardM:-.6}));
 assert(!mineLookoutNearHall(scope,true,"underground",{acrossM:0,inwardM:8}));
 assert(!mineLookoutNearHall(scope,true,"underground",{acrossM:3,inwardM:2}));
 assert.equal(mineLookoutUniforms(scope,frame,key=>key!==scope.requiredFineKeys[0]),undefined,"incomplete native backdrop stays");
 const rebaseSource=tf.toSource(0,-12),rebase=new LocalRenderFrame(rebaseSource.x,rebaseSource.z),
  u=mineLookoutUniforms(scope,rebase,()=>true),basis=cavePortalFrame(mouth,rebase);
 assert(u&&basis);
 assert(mineLookoutMasksCoarse(u,basis.project(0,-2.5,1.2)),"rebase leaves actual mask fixed in world");
 assert(!mineLookoutMasksCoarse(u,basis.project(0,-6,1.2)));
 assert(!pauseSurfacePresentation(true,.8,scope.entranceEndM,false));
 assert(!pauseSurfacePresentation(true,4.2,scope.entranceEndM,true));
 assert(pauseSurfacePresentation(true,8,scope.entranceEndM,false));
 const rows=[{id:"outside",...tf.toSource(0,-5)},{id:"deep overhead",...tf.toSource(0,8)}];
 const outward=mineLookoutExterior(scope,[{id:"native owner",serial:1,props:rows}]);
 assert.deepEqual(outward,[{id:"native owner",serial:1,props:[rows[0]]}]);
});

// Measured 16860bb2 EVPC camera poses from outward-085.png and outward-420.png.
// Screen rays in the upper viewport (1200x800; default vertical FOV).
test("actual near and hall sky rays hit only coarse backfaces; front-facing outdoor terrain stays",()=>{
 const u=mineLookoutUniforms(scope,frame,()=>true);assert(u);
 const near=inspectionHalo(tile)!;
 // Conservative fringe beyond actual active budget; the cut never touches
 // its depth-tested mesh. Include every near/fringe owner along sampled rays.
 const fringe=inspectionSceneryFringe(cover,near,80,tileAt,{x,z});
 const cameras=[[-.00523094948734,.7465686551,43.2924252524-mouth!.thresholdHeightM,.00322695236],[.00362724501796,4.14111723579,42.6814065283-mouth!.thresholdHeightM,.02742695236]];
 const rays=cameras.flatMap(([a,b,y,pitch])=>[-.7,0,.7].flatMap(nx=>[.1,.3,.6,.85].map(ny=>{
  const from=[a,y,b] as P,d=[nx*.5625*1.5,Math.sin(pitch)+ny*.5625*Math.cos(pitch),-Math.cos(pitch)+ny*.5625*Math.sin(pitch)] as P,
  to=from.map((v,i)=>v+d[i]*1000) as unknown as P;
  return {from,to,nx,ny}
 })));
 const hits=rays.map(r=>({...r,tests:[] as {name:string;t:number;i:number;det:number;at:number[];kind:string;masked:boolean}[]}));
 const possible=(t:typeof tile)=>rays.some(({from,to})=>[...Array(201).keys()].some(i=>{
  const a=from[0]+(to[0]-from[0])*i/200,b=from[2]+(to[2]-from[2])*i/200,p=tf.toSource(a,b);
  return p.x>=t.minX-1&&p.x<=t.minX+t.size+1&&p.z>=t.minZ-1&&p.z<=t.minZ+t.size+1
 }));
 const tested={coverage:0,fine:0,medium:0};let sideOutside=0;
 for(const [kind,tiles] of [["coverage",cover],["fine",near],["medium",fringe]] as const)for(const t of tiles){
  if(!possible(t))continue;
  let geom:Geometry;
  if(kind==="fine"&&t.key===tile.key)geom=packet.terrain;
  else if(kind==="coverage"){
   const d=buildTile(t,{terrainOnly:true});convertTileGeometryToEnu(t,d);geom=intoOwnerFrame(t,d.terrain);
  }else{
   const n=rebuildNaturalSurface(t,empty);let d=buildTile(t,{skipBaseTerrain:n.replaced});if(n.replaced)d.terrain=n.geometry;
   d=refineTileSurfacePresentation(t,d,n.replaced,n.waterBoundary4);appendWildernessGeometry(t,d);convertTileGeometryToEnu(t,d);geom=intoOwnerFrame(t,d.terrain);
  }
  tested[kind]++;
  for(const r of hits)for(const h of ray(r.from,r.to,geom,kind+"/"+t.key))
   r.tests.push({...h,kind,masked:kind==="coverage"&&mineLookoutMasksCoarse(u,tf.project(h.at[0],h.at[2],h.at[1]))});
 }
 for(const r of hits){
  assert.equal(r.tests.length,1,JSON.stringify(r));
  const h=r.tests[0];assert.equal(h.kind,"coverage");assert.equal(h.name,"coverage/"+coarseOwner.key);
  assert([19281,19296,19299].includes(h.i));assert(h.det<0,"underside is back-facing");
  if(!h.masked)sideOutside++;
 }
 assert.equal(sideOutside,5,"earlier rectangle could not reject all off-axis screen rays");
 assert(tested.coverage>1&&tested.fine>=5&&tested.medium>=5);
 // A camera above actual outward ground looks at visible front-facing
 // coverage. Its triangles must remain under back-face culling.
 let frontFaces=0;
 for(const a of [-10,0,10])for(const b of [-8,-15,-20]){
  const h=ray([a,100,b],[a,-20,b],coarseLocal,"outward ground").sort((a,b)=>a.t-b.t)[0];
  if(!h)continue;
  assert(h.det>0);assert(!mineLookoutMasksCoarse(u,tf.project(h.at[0],h.at[2],h.at[1])));frontFaces++;
 }
 assert(frontFaces>=6);
 console.log(JSON.stringify({upperScreenRays:hits.length,coarseBackfaces:hits.length,oldMaskMisses:sideOutside,tested,retainedFrontFaces:frontFaces}));
});
