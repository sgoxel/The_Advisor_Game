import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {forestCoverForTile} from "../src/forest-cover.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {buildFpsLeafyForestPilot,buildFpsForestGeometry,closeForestTreeProfile} from "../src/fps-forest-scene.ts";
import {fpsTreeTrunkProfile,fpsLowTreeCanopy,fpsTrunkPaths,fpsTrunkFaceCount,FPS_TRUNK_MAX_FACES,emitFpsTrunk,captureFpsTrunkContact,fpsTrunkSolids,presentedFpsTrunkSolids,activeFpsTrunkPilot} from "../src/fps-tree-trunk.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as S} from "../src/planet.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {finalSurfaceAt,WORLD_SEED} from "../src/world.ts";
const centre=inspectionTile(-81955,-26239)!,tiles=inspectionHalo(centre)!;
const stock=tiles.flatMap(tile=>forestCoverForTile(tile).patches.map(tree=>({tile,tree})));
const unique=new Set(stock.map(({tree})=>tree.code));assert.equal(stock.length,unique.size);
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const form=(q:typeof stock[number])=>fpsTreeTrunkProfile(q.tree,closeForestTreeProfile(q.tree));
function native(q:typeof stock[number]){
 const {tree,tile}=q,geometry=buildFpsLeafyForestPilot(tile,[tree],"leafy",true),old=buildFpsLeafyForestPilot(tile,[tree],"leafy");
 const count=geometry.indices.length/3;assert(geometry.trunkRanges?.length===2);
 const [start,end]=geometry.trunkRanges;assert.equal(start,0);assert(end===fpsTrunkFaceCount(form(q))*3);assert(end/3<=FPS_TRUNK_MAX_FACES&&count<=96);
 assert.deepEqual(geometry.positions.slice(-72),old.positions.slice(-72),"high canopy positions preserved");
 assert.deepEqual(geometry.uvs?.slice(-48),old.uvs?.slice(-48));assert.deepEqual(geometry.leafyWind?.slice(-48),old.leafyWind?.slice(-48));
 assert(geometry.leafyWind?.slice(0,end*2).every(n=>n===0),"opaque trunk rigid");
 const metric=sourceUnitsPerMetreAt(tree.z);const lowered=fpsLowTreeCanopy(tree,closeForestTreeProfile(tree));
 if(lowered){assert.equal(geometry.indices.length-end-24,24);const low=Array.from(geometry.positions.subarray(end*3,(end+24)*3)).filter((_,i)=>i%3===1).map(y=>y/metric.z-tree.y);assert(Math.min(...low)<1.0&&Math.max(...low)>1.68,"eye-height low leaves");}
 else assert.equal(geometry.indices.length-end,24);
 assert.deepEqual(buildFpsLeafyForestPilot(tile,[tree],"leafy",true),geometry);
 convertTileGeometryToEnu(tile,{terrain:empty(),structures:empty(),detail:empty(),nature:geometry});
 const receipt=captureFpsTrunkContact(geometry)!;assert(receipt);assert.equal(receipt.positions.length,end*3);assert(receipt.bytes<=FPS_TRUNK_MAX_FACES*9*4+32);
 const frame=new LocalRenderFrame(tree.x,tree.z),transform=frame.patchTransform(tile),query={minX:-5,maxX:5,minY:tree.y-1,maxY:tree.y+20,minZ:-5,maxZ:5};
 assert.equal(fpsTrunkSolids(receipt,transform,end-3,query).length,0,"not fully visible prefix cannot collide");
 const actual=fpsTrunkSolids(receipt,transform,geometry.indices.length,query);assert.equal(actual.length,end/3);
 const collision=inspectionCollision({supports:()=>({heightM:tree.y,slope:0,walkable:true}),solids:b=>fpsTrunkSolids(receipt,transform,geometry.indices.length,b)});
 assert.equal(collision.clear({x:-.75,y:tree.y,z:0},{x:.75,y:tree.y,z:0},INSPECTION_BODY),false,"native trunk blocks an ordinary capsule sweep");
 // Witness exact branch-space with the same real SEED trunk dimensions/pose.
 const place=(x:number,z:number)=>{const p=frame.sourceToRender(tree.x+x*metric.x,tree.z+z*metric.z);return {x:p.x*S,z:p.z*S,y:tree.y};};
 return {geometry,receipt,collision,place,tree,oldTris:old.indices.length/3,actualTris:count,low:Boolean(lowered)};
}
test("four real Alderwick near-forest Y,V,J,L trunks and same upper canopy, visible-prefix physical source",t=>{
 assert(stock.length>20);for(const kind of ["Y","V","J","L"] as const){const q=stock.find(q=>form(q).form===kind);assert(q,kind);const n=native(q);t.diagnostic(JSON.stringify({form:kind,tree:q.tree.code,x:q.tree.x,z:q.tree.z,y:q.tree.y,tile:q.tile.key,oldTris:n.oldTris,newTris:n.actualTris,receiptBytes:n.receipt.bytes,low:n.low}));}
});
test("actual low-L limb blocks upright travel while actual high-L limb is passable beneath",t=>{
 for(const low of [true,false]){const q=stock.find(q=>form(q).form==="L"&&Boolean(!((q.tree.variant>>>19)&1))===low);assert(q,"native L height witness");const n=native(q),limb=form(q).segments[1],x=(limb.a[0]+limb.b[0])*.5,z=(limb.a[2]+limb.b[2])*.5,dx=limb.b[0]-limb.a[0],dz=limb.b[2]-limb.a[2],d=Math.hypot(dx,dz);
  const a=n.place(x-dz/d*.95,z+dx/d*.95),b=n.place(x+dz/d*.95,z-dx/d*.95);
  assert.equal(n.collision.clear(a,b,INSPECTION_BODY),!low,"low limb must block, high limb pass beneath");
  t.diagnostic(JSON.stringify({low,tree:q.tree.code,x:q.tree.x,z:q.tree.z,tile:q.tile.key,limbHeight:limb.a[1]}));
 }
});
test("actual nine-tile close batch keeps index/contact ownership bounded",t=>{
 let trees=0,oldTris=0,newTris=0,bytes=0;
 for(const tile of tiles){const old=buildFpsForestGeometry(tile,undefined,true,"leafy"),next=buildFpsForestGeometry(tile,undefined,true,"leafy",undefined,true,undefined,true);if(!next){assert(!old);continue;}assert(old);
  const receipt=captureFpsTrunkContact(next.geometry);assert(receipt);assert.equal(receipt.ranges.length/2,next.treeCount);trees+=next.treeCount;oldTris+=old.geometry.indices.length/3;newTris+=next.geometry.indices.length/3;bytes+=receipt.bytes;
  assert.equal(next.geometry.leafyDensityEnds?.at(-1),next.geometry.indices.length);
 }
 assert(trees>20&&bytes<=trees*(FPS_TRUNK_MAX_FACES*9*4+32));assert(newTris<=oldTris+trees*72);
 t.diagnostic(JSON.stringify({trees,oldTris,newTris,contactBytes:bytes}));
});

test("actual native inspection world reads only the current displayed trunk serial and primitive",()=>{
 const q=stock.find(q=>form(q).form==="L"&&!((q.tree.variant>>>19)&1))!,{tree,tile}=q;
 const n=native(q),frame=new LocalRenderFrame(tree.x,tree.z),indices=new Map();
 for(const t of inspectionHalo(tile)!){const natural=rebuildNaturalSurface(t,empty());let data=buildTile(t,{skipBaseTerrain:natural.replaced});if(natural.replaced)data.terrain=natural.geometry;
  data=refineTileSurfacePresentation(t,data,natural.replaced,natural.waterBoundary4);convertTileGeometryToEnu(t,data);const receipt=captureInspectionTileSource(natural.replaced?natural.surfaceVertices:0,data)!;
  const index=buildInspectionNativeIndex(...receipt.layerArgs);assert(index);indices.set(t.key,index);
 }
 const mesh={},authority={receipt:n.receipt,serial:9,currentSerial:9,mesh,currentMesh:mesh,enabled:true,primitiveBase:0,visibleIndices:n.geometry.indices.length,fullIndices:n.geometry.indices.length};
 let queried=0;
 const world=createInspectionNativeWorld({frame,index:t=>indices.get(t.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable:p=>finalSurfaceAt(p.x,p.z).walkable,
  presentedNatureSolids(t,transform,bounds){if(t.key!==tile.key)return [];queried++;return presentedFpsTrunkSolids(authority,transform,bounds);}});
 const start={x:-.75,z:0,y:world.ground(-.75,0,.26)!.heightM},end={x:.75,z:0,y:world.ground(.75,0,.26)!.heightM};
 assert.equal(world.clear(start,end,INSPECTION_BODY),false,"exact visible trunk blocks");assert(queried>0);
 authority.enabled=false;assert.equal(world.clear(start,end,INSPECTION_BODY),true,"culled replacement releases contact");authority.enabled=true;
 authority.currentSerial=10;assert.equal(world.clear(start,end,INSPECTION_BODY),true,"replaced owner releases stale contact");authority.currentSerial=9;
 authority.currentMesh={};assert.equal(world.clear(start,end,INSPECTION_BODY),true,"unrelated mesh releases contact");authority.currentMesh=mesh;
 authority.primitiveBase=3;assert.equal(world.clear(start,end,INSPECTION_BODY),true,"unknown draw base releases contact");authority.primitiveBase=0;
 authority.visibleIndices=n.receipt.ranges[1]-3;assert.equal(world.clear(start,end,INSPECTION_BODY),true,"partially drawn trunk does not block");
 authority.visibleIndices=n.geometry.indices.length;assert.equal(world.clear(start,end,INSPECTION_BODY),false);
});

test("ordinary FPS native upload pairs opt-in geometry with actual current contact and defers overlap",()=>{
 const src=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8"),start=src.indexOf("function updateFpsForest(material"),end=src.indexOf("function roomForResidencePrewarmProbe",start),part=src.slice(start,end);
 assert.match(part,/buildFpsForestGeometry\(record\.tile,undefined,true,"leafy",undefined,true,undefined,pilot\?\?false\)/);
 assert.match(part,/captureFpsTrunkContact\(close\.geometry\)/);
 assert(part.indexOf("if(contact&&!fpsTrunkPlacementClear(record,contact,fullIndices))")<part.indexOf("uploadGeometry(close.geometry"));
 assert.match(part,/record\.fpsForestDeferred=\{serial:record\.serial,trunks:contact,fullIndices\}/);
 assert.match(part,/!fpsForestPromotions\.has\(tile\.key\)/);
 assert.match(src,/presentedFpsTrunkSolids\(\{receipt:close\.contact,serial:close\.serial,currentSerial:record\.serial/);
 assert(!part.includes("location.search")&&!part.includes("location.hostname"),"normal gameplay needs no debug or query gate");
});


test("five exact curved native pilot trees leave every other stock tree and fungal owner intact",t=>{
 let changed=0,bytes=0,delta=0,selected=0;
 for(const tile of tiles){
  const stock=buildFpsForestGeometry(tile,undefined,true,"leafy"),pilot=activeFpsTrunkPilot(WORLD_SEED,tile.key),next=buildFpsForestGeometry(tile,undefined,true,"leafy",undefined,true,undefined,pilot??false);
  assert(stock&&next);
  if(!pilot){assert.deepEqual(next,stock);continue;}
  const removed=stock.geometry.leafyTrunks!.filter(r=>pilot(r.id));assert(removed.length>0&&removed.length<=3);
  assert.deepEqual(next.geometry.leafyTrunks!.map(r=>r.id),stock.geometry.leafyTrunks!.filter(r=>!pilot(r.id)).map(r=>r.id));
  const q=forestCoverForTile(tile).patches.filter(r=>pilot(r.code));assert.equal(q.length,removed.length);assert(q.every(r=>r.family==="temperate-deciduous-mixed"));
  const r=captureFpsTrunkContact(next.geometry)!;assert(r);assert.equal(r.ranges.length/2,removed.length);
  assert.equal(next.treeCount,stock.treeCount);
  changed++;selected+=removed.length; bytes+=r.bytes; delta+=(next.geometry.indices.length-stock.geometry.indices.length)/3;
  t.diagnostic(JSON.stringify({owner:tile.key,ids:q.map(p=>p.code),forms:q.map(p=>fpsTreeTrunkProfile(p,closeForestTreeProfile(p)).form),bytes:r.bytes,triangleDelta:(next.geometry.indices.length-stock.geometry.indices.length)/3}));
 }
 assert.equal(changed,3);assert.equal(selected,5);assert(bytes<14500);assert(delta<=320);
 assert(!activeFpsTrunkPilot("OTHER",tiles[0].key));
});


test("released low and high L use current real terrain: branch approach remains walkable and only low limb blocks",t=>{
 for(const low of [true,false]){
  const q=stock.find(q=>form(q).form==="L"&&activeFpsTrunkPilot(WORLD_SEED,q.tile.key)?.(q.tree.code)&&Boolean(!((q.tree.variant>>>19)&1))===low)!;assert(q);
  const {tree,tile}=q,frame=new LocalRenderFrame(tree.x,tree.z),indices=new Map();
  const actual=buildFpsForestGeometry(tile,undefined,true,"leafy",undefined,true,undefined,activeFpsTrunkPilot(WORLD_SEED,tile.key))!;
  const receipt=captureFpsTrunkContact(actual.geometry)!;
  for(const t of inspectionHalo(tile)!){const natural=rebuildNaturalSurface(t,empty());let data=buildTile(t,{skipBaseTerrain:natural.replaced});if(natural.replaced)data.terrain=natural.geometry;
   data=refineTileSurfacePresentation(t,data,natural.replaced,natural.waterBoundary4);convertTileGeometryToEnu(t,data);const packet=captureInspectionTileSource(natural.replaced?natural.surfaceVertices:0,data)!;
   const index=buildInspectionNativeIndex(...packet.layerArgs);assert(index);indices.set(t.key,index);}
  const mesh={},authority={receipt,serial:9,currentSerial:9,mesh,currentMesh:mesh,enabled:true,primitiveBase:0,visibleIndices:actual.geometry.indices.length,fullIndices:actual.geometry.indices.length};
  const world=createInspectionNativeWorld({frame,index:t=>indices.get(t.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable:p=>finalSurfaceAt(p.x,p.z).walkable,
   presentedNatureSolids(t,transform,bounds){return t.key===tile.key?presentedFpsTrunkSolids(authority,transform,bounds):[];}});
  const limb=form(q).segments[1],x=(limb.a[0]+limb.b[0])*.5,z=(limb.a[2]+limb.b[2])*.5,dx=limb.b[0]-limb.a[0],dz=limb.b[2]-limb.a[2],d=Math.hypot(dx,dz),m=sourceUnitsPerMetreAt(tree.z);
  const place=(x:number,z:number)=>{const source={x:tree.x+x*m.x,z:tree.z+z*m.z};const native=finalSurfaceAt(source.x,source.z);assert(native.walkable&&native.water.kind==="none"&&native.reservedUse===null&&native.traversal==="open");const p=frame.sourceToRender(source.x,source.z);const X=p.x*S,Z=p.z*S,g=world.ground(X,Z,.26)!;assert(g?.walkable);return {x:X,z:Z,y:g.heightM};};
  for(const seg of form(q).segments)for(const fraction of [0,.25,.5,.75,1]){const X=seg.a[0]+fraction*(seg.b[0]-seg.a[0]),Z=seg.a[2]+fraction*(seg.b[2]-seg.a[2]);for(const offset of [[0,0],[.35,0],[-.35,0],[0,.35],[0,-.35]]){const surface=finalSurfaceAt(tree.x+(X+offset[0])*m.x,tree.z+(Z+offset[1])*m.z);assert(surface.traversal==="open"&&surface.reservedUse===null&&surface.water.kind==="none","no branch footprint intersects native road or reserved route");}}
  const a=place(x-dz/d*.95,z+dx/d*.95),b=place(x+dz/d*.95,z-dx/d*.95);
  authority.enabled=false;assert(world.clear(a,b,INSPECTION_BODY),"stock native path is unobstructed");authority.enabled=true;
  assert.equal(world.clear(a,b,INSPECTION_BODY),!low);
  t.diagnostic(JSON.stringify({id:tree.code,low,a,b,actualTrunks:receipt.ranges.length/2}));
 }
});


test("closed shared-ring curved paths have no cracks, degenerate facets, or unseen hard contact",t=>{
 for(const q of stock.filter(q=>activeFpsTrunkPilot(WORLD_SEED,q.tile.key)?.(q.tree.code))){
  const profile=form(q),paths=fpsTrunkPaths(profile),edges=new Map<string,number>();let faces=0;
  const key=(p:readonly number[])=>p.map(n=>n.toFixed(7)).join(',');
  emitFpsTrunk(profile,(a,b,c)=>{faces++;const u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);assert(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-6);for(const [p,r] of [[a,b],[b,c],[c,a]]){const edge=[key(p),key(r)].sort().join('/');edges.set(edge,(edges.get(edge)??0)+1);}});
  assert.equal(faces,fpsTrunkFaceCount(profile));assert(faces<=FPS_TRUNK_MAX_FACES&&faces>32);assert([...edges.values()].every(n=>n===2),"each closed curved tube edge appears twice");
  const m=sourceUnitsPerMetreAt(q.tree.z);let samples=0;
  for(const chain of paths)for(let j=1;j<chain.length;j++)for(const f of [0,.25,.5,.75,1]){const a=chain[j-1],b=chain[j],x=a.point[0]+f*(b.point[0]-a.point[0]),z=a.point[2]+f*(b.point[2]-a.point[2]),r=Math.max(a.radius,b.radius)*1.06+.04;
   for(const [u,v] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){const g=finalSurfaceAt(q.tree.x+(x+u)*m.x,q.tree.z+(z+v)*m.z);assert(g.walkable&&g.traversal==="open"&&g.reservedUse===null&&g.water.kind==="none","actual curved footprint is not reserved/road/water");samples++;}}
  t.diagnostic(JSON.stringify({id:q.tree.code,form:profile.form,paths:paths.map(p=>p.length),faces,closedEdges:edges.size,samples}));
 }
});

test("real Y, V and J roots use actual full native terrain and only presented current contact blocks upright sweep",t=>{
 for(const q of stock.filter(q=>form(q).form!=="L"&&activeFpsTrunkPilot(WORLD_SEED,q.tile.key)?.(q.tree.code))){
  const {tree,tile}=q,frame=new LocalRenderFrame(tree.x,tree.z),indices=new Map();
  const actual=buildFpsForestGeometry(tile,undefined,true,"leafy",undefined,true,undefined,activeFpsTrunkPilot(WORLD_SEED,tile.key))!;const receipt=captureFpsTrunkContact(actual.geometry)!;
  for(const t of inspectionHalo(tile)!){const natural=rebuildNaturalSurface(t,empty());let data=buildTile(t,{skipBaseTerrain:natural.replaced});if(natural.replaced)data.terrain=natural.geometry;data=refineTileSurfacePresentation(t,data,natural.replaced,natural.waterBoundary4);convertTileGeometryToEnu(t,data);const packet=captureInspectionTileSource(natural.replaced?natural.surfaceVertices:0,data)!;const index=buildInspectionNativeIndex(...packet.layerArgs);assert(index);indices.set(t.key,index);}
  const mesh={},authority={receipt,serial:9,currentSerial:9,mesh,currentMesh:mesh,enabled:true,primitiveBase:0,visibleIndices:actual.geometry.indices.length,fullIndices:actual.geometry.indices.length};
  const world=createInspectionNativeWorld({frame,index:t=>indices.get(t.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable:p=>finalSurfaceAt(p.x,p.z).walkable,presentedNatureSolids(t,transform,bounds){return t.key===tile.key?presentedFpsTrunkSolids(authority,transform,bounds):[];}});
  const m=sourceUnitsPerMetreAt(tree.z),at=(x:number,z:number)=>{const X=tree.x+x*m.x,Z=tree.z+z*m.z,g=finalSurfaceAt(X,Z);assert(g.walkable&&g.traversal==="open"&&g.reservedUse===null&&g.water.kind==="none");const p=frame.sourceToRender(X,Z),u=p.x*S,v=p.z*S,h=world.ground(u,v,.26);assert(h?.walkable);return {x:u,z:v,y:h.heightM};};
  const a=at(-.85,0),b=at(.85,0);authority.enabled=false;assert(world.clear(a,b,INSPECTION_BODY),"native stock passage clear");authority.enabled=true;assert(!world.clear(a,b,INSPECTION_BODY),"native exact curved trunk blocks");authority.currentSerial=10;assert(world.clear(a,b,INSPECTION_BODY),"stale geometry cannot block");
  t.diagnostic(JSON.stringify({id:tree.code,form:form(q).form,owner:tile.key,a,b,trunks:receipt.ranges.length/2}));
 }
});
