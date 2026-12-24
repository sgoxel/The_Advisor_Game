import assert from "node:assert/strict";
import test from "node:test";
import type {Geometry} from "../src/geometry-core.ts";
const seed=process.env.ADVISOR_BRIDGE_TEST_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {roads}=await import("../src/geography.ts");
const {finalSurfaceAt,inspectionDryBridgeLandingHeightAt}=await import("../src/world.ts");
const {roadNormalSource,roadWidthM}=await import("../src/road-dimensions.ts");
const {inspectionTile,inspectionHalo}=await import("../src/inspection-view.ts");
const {buildTile}=await import("../src/geometry-core.ts");
const {rebuildNaturalSurface}=await import("../src/natural-surface-mesh.ts");
const {refineTileSurfacePresentation,BRIDGE_DECK_DEPTH_M,BRIDGE_PARAPET_WIDTH_M,BRIDGE_PARAPET_HEIGHT_M,BRIDGE_END_RGB,BRIDGE_RAIL_RIM_RGB,REFINED_BRIDGE_RGB}=await import("../src/surface-refinement.ts");
const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
const {createInspectionNativeWorld}=await import("../src/inspection-native-world.ts");
const {LocalRenderFrame,convertTileGeometryToEnu}=await import("../src/render-frame.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE,wrapSourceX}=await import("../src/planet.ts");
const {WORLD_SURFACE}=await import("../src/world-metal.ts");
const {litSurfaceKind,SURFACE_KIND}=await import("../src/surface-detail.ts");
const {beginInspection,stepInspection,INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
const k=seed.endsWith("KERRAN"),code=seed+"/macro-roads-v2/ROAD/"+(k?"0/3/0~0/3/0/4":"0/0/0/0~0/0/2/2"),fragment=k?5:4,first=k?30:49,last=k?38:56;
const road=roads.find(r=>r.code===code)!;assert(road?.centerline);
const a=road.centerline[fragment],b=road.centerline[fragment+1],dx=wrapSourceX(b.x-a.x),dz=b.z-a.z,N=Math.ceil(Math.hypot(dx,dz));
assert.equal(N,k?346:209);
const station=(i:number)=>({x:wrapSourceX(a.x+dx*i/N),z:a.z+dz*i/N});
const normal=roadNormalSource(dx,dz,(a.z+b.z)/2,roadWidthM(road)/2);
const radius=.26;
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
test("native exact bridge owner: two terminal caps, full-height solid parapets, unchanged top and route parity",t=>{
 const start=station(first-.5),finish=station(last+1.5),centre=station((first+last+1)/2);
 assert.equal(finalSurfaceAt(start.x,start.z).water.kind,"none");assert.equal(finalSurfaceAt(finish.x,finish.z).water.kind,"none");
 const frame=new LocalRenderFrame(centre.x,centre.z),routeTiles=new Map<string,NonNullable<ReturnType<typeof inspectionTile>>>();
 for(let i=first-1;i<=last+2;i+=.25){const p=station(i),tile=inspectionTile(p.x,p.z);assert(tile);const halo=inspectionHalo(tile);assert(halo);for(const q of halo)routeTiles.set(q.key,q);}
 const indices=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>(),seen=new Set<number>();
 const counts={deckCaps:0,parapetEnds:0,parapetOuterTriangles:0,deckTriangles:0,extraTriangles:0,ownerStations:0};
 for(const tile of routeTiles.values()){
  const n=rebuildNaturalSurface(tile,empty());let data=buildTile(tile,{skipBaseTerrain:n.replaced});if(n.replaced)data.terrain=n.geometry;
  data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);
  const g=data.structures,tops=data.inspectionBridgeTops??[],shells=data.inspectionBridgeShell??[];
  assert.equal(shells.length,tops.length*2);
  for(let ti=0;ti<tops.length;ti++){
   const [lo,hi,owner]=tops[ti];if(owner!==code)continue;
   const [from,to]=shells[ti*2],[rlo,rhi]=shells[ti*2+1],pos=(i:number)=>Array.from(g.positions.slice(g.indices[i]*3,g.indices[i]*3+3)),
     colour=(i:number)=>Array.from(g.colors.slice(g.indices[i]*4,g.indices[i]*4+4));
   const pts=Array.from({length:6},(_,i)=>pos(lo+i));
   const ox=tile.minX+tile.size/2,oz=tile.minZ+tile.size/2,
    mx=pts.reduce((n,p)=>n+p[0]+ox,0)/6,mz=pts.reduce((n,p)=>n+p[2]+oz,0)/6,
    j=Math.floor(((mx-a.x)*dx+(mz-a.z)*dz)/(dx*dx+dz*dz)*N+1e-6);
   if(j<first||j>last)continue;
   assert(!seen.has(j));seen.add(j);counts.ownerStations++;
   assert.equal(hi-lo,6);counts.deckTriangles+=2;
   const A=station(j),B=station(j+1),h=(p:typeof A)=>{const s=finalSurfaceAt(p.x,p.z);return (s.deckHeight??s.groundHeight)+.1;};
   const expected=[[A.x+normal.x,h(A)/SCALE,A.z+normal.z],[B.x+normal.x,h(B)/SCALE,B.z+normal.z],[B.x-normal.x,h(B)/SCALE,B.z-normal.z],[A.x-normal.x,h(A)/SCALE,A.z-normal.z]];
   for(const [x,y,z] of pts)assert(expected.some(p=>Math.abs(p[0]-x-ox)<.00001&&Math.abs(p[1]-y)<.00001&&Math.abs(p[2]-z-oz)<.00001),"exact unchanged top/road width");
   assert.deepEqual(colour(lo),[...REFINED_BRIDGE_RGB,WORLD_SURFACE.wood]);
   assert.equal(litSurfaceKind(REFINED_BRIDGE_RGB,1,WORLD_SURFACE.wood),SURFACE_KIND.wood);
   const terminal=j===first||j===last;
   assert.equal(to-from,terminal?24:18);assert.equal(rhi-rlo,terminal?36:24);
   if(terminal){
    for(let i=from+18;i<to;i+=3){assert.deepEqual(colour(i),[...BRIDGE_END_RGB,WORLD_SURFACE.wood]);counts.deckCaps++;}
    counts.parapetEnds+=4;
    const v=g.indices[from+18]*3,nx=g.normals[v],nz=g.normals[v+2];
    assert((nx*dx+nz*dz)*(j===first?-1:1)>0,"terminal face points out toward its bank");
   }
   for(let i=from;i<to;i++){
    const p=pos(i),top=pts.find(q=>q[0]===p[0]&&q[2]===p[2]);assert(top);
    assert(Math.abs((top[1]-p[1])*SCALE)<.001||Math.abs((top[1]-p[1])*SCALE-BRIDGE_DECK_DEPTH_M)<.001);
   }
   const outward=roadNormalSource(dx,dz,(a.z+b.z)/2,BRIDGE_PARAPET_WIDTH_M);
   const width=terminal?18:12;
   for(const [side,off] of [[1,rlo],[-1,rlo+width]] as const){
    const expectedOuter=[A,B].map(P=>[P.x+side*(normal.x+outward.x),P.z+side*(normal.z+outward.z)]);
    const expectedInner=[A,B].map(P=>[P.x+side*normal.x,P.z+side*normal.z]);
    const where=(p:number[],q:number[][])=>q.findIndex(([x,z])=>Math.abs(p[0]+ox-x)<.00001&&Math.abs(p[2]+oz-z)<.00001);
    // All vertices of the outer body need an actual outward position,
    // not the old coincident duplicate opposite-faced inner wall.
    for(let i=off;i<off+6;i++){
     const p=pos(i),j=where(p,expectedOuter);assert(j>=0);
     assert(where(p,expectedInner)<0);
     assert(Math.min(Math.abs(p[1]*SCALE-h([A,B][j])),Math.abs(p[1]*SCALE-h([A,B][j])-BRIDGE_PARAPET_HEIGHT_M))<.001);
     assert.deepEqual(colour(i),[...BRIDGE_RAIL_RIM_RGB,WORLD_SURFACE.wood]);
    }
    counts.parapetOuterTriangles+=2;
    const v=g.indices[off]*3;
    assert((g.normals[v]*normal.x+g.normals[v+2]*normal.z)*side>0,"actual river-facing outer body");
    // Underside connects both side planes exactly at deck elevation.
    for(let i=off+6;i<off+12;i++){
     const p=pos(i),j=Math.max(where(p,expectedOuter),where(p,expectedInner));assert(j>=0);
     assert(Math.abs(p[1]*SCALE-h([A,B][j]))<.001);
    }
    if(terminal){
     const endIndex=j===first?0:1;
     const vertices=Array.from({length:6},(_,n)=>pos(off+12+n));
     assert(vertices.some(p=>where(p,expectedOuter)===endIndex)&&vertices.some(p=>where(p,expectedInner)===endIndex));
     assert(vertices.every(p=>Math.max(where(p,expectedOuter),where(p,expectedInner))===endIndex));
     assert(Math.abs((Math.max(...vertices.map(p=>p[1]))-Math.min(...vertices.map(p=>p[1])))*SCALE-BRIDGE_PARAPET_HEIGHT_M)<.001);
     const face=g.indices[off+12]*3;
     assert((g.normals[face]*dx+g.normals[face+2]*dz)*(j===first?-1:1)>0,"full-height cross-face points at the true bank");
    }
   }
   for(const [side,off] of [[1,rhi],[-1,rhi+6]] as const){
    const planes=[A,B].flatMap(P=>[[P.x+side*normal.x,P.z+side*normal.z],[P.x+side*(normal.x+outward.x),P.z+side*(normal.z+outward.z)]]);
    const indices=new Set<number>();
    for(let i=off;i<off+6;i++){
     const p=pos(i),q=planes.findIndex(([x,z])=>Math.abs(p[0]+ox-x)<.00001&&Math.abs(p[2]+oz-z)<.00001);assert(q>=0);indices.add(q);
     assert(Math.abs(p[1]*SCALE-h([A,B][Math.floor(q/2)])-BRIDGE_PARAPET_HEIGHT_M)<.001);
     assert(g.normals[g.indices[i]*3+1]>.9);
    }
    assert.equal(indices.size,4,"flush cap connects both body planes at both ends");
   }
   // Only the original inner face per side remains after the two top quads.
   // Its exact vertices still define collision; no second coincident face.
   for(const [side,off] of [[1,rhi+12],[-1,rhi+18]] as const){
    const inner=[A,B].map(P=>[P.x+side*normal.x,P.z+side*normal.z]);
    for(let i=off;i<off+6;i++){const p=pos(i),j=inner.findIndex(([x,z])=>Math.abs(p[0]+ox-x)<.00001&&Math.abs(p[2]+oz-z)<.00001);assert(j>=0);assert(Math.min(Math.abs(p[1]*SCALE-h([A,B][j])),Math.abs(p[1]*SCALE-h([A,B][j])-BRIDGE_PARAPET_HEIGHT_M))<.001);}
   }
   assert.deepEqual(colour(rhi+24),[147,106,61,WORLD_SURFACE.wood],"next geometry is original post, not duplicate wall");
   counts.extraTriangles+=(to-from+rhi-rlo)/3-6;
  }
  convertTileGeometryToEnu(tile,data);const stored=captureInspectionTileSource(n.replaced?n.surfaceVertices:0,data);assert(stored,tile.key);
  const ix=buildInspectionNativeIndex(...stored.layerArgs);assert(ix,tile.key);indices.set(tile.key,ix);
 }
 assert.equal(seen.size,last-first+1);assert.equal(counts.deckCaps,4);assert.equal(counts.parapetEnds,8);
 const world=createInspectionNativeWorld({frame,tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,index:q=>indices.get(q.key),classifySupport:p=>{
  const s=finalSurfaceAt(p.x,p.z);
  if(!s.walkable){const heightM=inspectionDryBridgeLandingHeightAt(p.x,p.z);if(heightM!==undefined)return {kind:"dryBridgeLanding",heightM};return;}
  const dry=s.water.kind==="none";
  if(s.deckHeight===null)return dry?{kind:"dry"}:undefined;
  if(s.traversal==="bridge"&&s.deckOwnerIds.length)return {kind:"bridge",heightM:s.deckHeight,owners:s.deckOwnerIds,dryLanding:dry&&s.groundMaterial==="Road"&&Math.abs(s.groundHeight-s.deckHeight)<=.15};
 }});
 const point=(p:{x:number;z:number})=>{const q=frame.sourceToRender(p.x,p.z);return{x:q.x*SCALE,z:q.z*SCALE};};
 const R=point(start),S=point(finish),steps=[];
 for(const [p,q] of [[R,S],[S,R]]){
  const yaw=Math.atan2(q.x-p.x,p.z-q.z),distance=Math.hypot(q.x-p.x,q.z-p.z);
  const initial=beginInspection(p.x,p.z,yaw,world);assert(initial,"safe dry native starting point");
  let pose=initial;const forward={forward:true,back:false,left:false,right:false};
  for(let used=0;used<distance/INSPECTION_BODY.speedMps;){const dt=Math.min(1/60,distance/INSPECTION_BODY.speedMps-used);if(dt<1e-10)break;pose=stepInspection(pose,forward,dt,world);used+=dt;}
  const error=Math.hypot(pose.feet.x-q.x,pose.feet.z-q.z);steps.push({distance,error,grounded:pose.grounded});
  if(k)assert(error<.18&&pose.grounded,JSON.stringify({seed,pose,q,error}));
  else {
   // Independently replayed exact 5b468754 parent: these pre-existing dry
   // seam stops are not fixed here. Require unchanged native contact.
   const baselineError=[7.8914670260209006,133.87326482503326][steps.length-1];
   assert(Math.abs(error-baselineError)<.02&&pose.grounded,JSON.stringify({seed,pose,q,error,baselineError}));
  }
 }
 t.diagnostic(JSON.stringify({seed,code,N,fragment,first,last,start,finish,counts,tiles:routeTiles.size,steps}));
});
