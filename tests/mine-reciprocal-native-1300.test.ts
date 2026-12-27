import test from "node:test";
import assert from "node:assert/strict";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {beginInspection,stepInspection} from "../src/inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {prepareReciprocalMineExtension,appendFirstMineExtension,mineRoofSurfaceEligible} from "../src/mine-expansion-native.ts";
import {planMineExpansion} from "../src/mine-expansion-topology.ts";
import {streamedMineSections} from "../src/mine-route-plan.ts";
import {buildMineShell,readStockMineTimber} from "../src/mine-shell-geometry.ts";
import {prepareCaveMouthPacket,caveMouthFootprint} from "../src/cave-runtime-packet.ts";
import {WORLD_SEED,finalSurfaceAt} from "../src/world.ts";
import {transportNetwork} from "../src/transport-network.ts";
import {nearbyWilderness} from "../src/wilderness.ts";

const fixtures={
 "ADVISOR-0126-ALDERWICK":{owner:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-194/30/0/ENTRANCE",x:-49486.180145587496,z:7858.221464643144},
 "ADVISOR-0126-KERRAN":{owner:"ADVISOR-0126-KERRAN/COUNTRYSIDE/-152/44/0/ENTRANCE",x:-38771.474737364195,z:11405.570002698012}
} as const;
const fixture=fixtures[WORLD_SEED as keyof typeof fixtures];assert(fixture,"run the independently observed native fixtures under their actual world SEED");
const id=fixture.owner,origin=inspectionTile(fixture.x,fixture.z)!;
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
function tileData(tile:typeof origin){
 const natural=rebuildNaturalSurface(tile,empty());let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
 if(natural.replaced)data.terrain=natural.geometry;
 data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
 return {data,vertices:natural.replaced?natural.surfaceVertices:0};
}
const d=tileData(origin),mouth=d.data.mineMouthReceipts?.find(m=>m.interiorId===id);assert(mouth,"actual native fine mouth emission");
assert(nearbyWilderness(fixture.x,fixture.z,2,16).some(s=>s.code===id&&s.kind==="mine"));
const plan=planMineExpansion(WORLD_SEED,caveMouthFootprint(mouth))!;assert(plan);
const ids=streamedMineSections(plan.stock.shell,plan.stock.workChamber);assert(ids.includes(plan.stock.workChamber)&&ids.length+2<=7);
const stock=buildCaveShell(plan.stock.shell,ids)!;assert(stock);
const indexed=new Map<string,{index:NonNullable<ReturnType<typeof buildInspectionNativeIndex>>,frame:LocalRenderFrame,serial:number}>();
const roof=(x:number,z:number)=>{
 const tile=inspectionTile(x,z);if(!tile)return;
 let row=indexed.get(tile.key);
 if(!row){
  const current=tile.key===origin.key?d:tileData(tile),receipt=captureInspectionTileSource(current.vertices,current.data);assert(receipt);
  const index=buildInspectionNativeIndex(...receipt.layerArgs);assert(index);
  row={index,frame:new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),serial:indexed.size+1};indexed.set(tile.key,row);
 }
 const p=row.frame.sourceToRender(x,z),q=row.index.support(p.x*SCALE,p.z*SCALE);
 return q?{tileKey:tile.key,serial:row.serial,heightM:q.heightM}:undefined;
};
const metric=sourceUnitsPerMetreAt(mouth.sourceZ),c=Math.cos(mouth.yawRad),s=Math.sin(mouth.yawRad);
const inward=(x:number,z:number)=>(-wrapSourceX(x-mouth.sourceX)/metric.x*s+(z-mouth.sourceZ)/metric.z*c);
const seamZ=plan.startZ+24;
const firstOnly=prepareReciprocalMineExtension(WORLD_SEED,mouth,(x,z)=>inward(x,z)>seamZ+.00001?undefined:roof(x,z));
assert(firstOnly&&!firstOnly.neighbor,"missing second real roof must keep first only");
const certified=prepareReciprocalMineExtension(WORLD_SEED,mouth,roof);
assert(certified&&certified.neighbor,"both actual native terrain packets must independently prove cover");
const installed=appendFirstMineExtension(stock,certified,ids);assert(installed);
const paired=WORLD_SEED==="ADVISOR-0126-ALDERWICK";
assert.equal(installed.extension.chunkIds.length,paired?2:1,"current native geometry and actual light admission");
const pair=installed;
const capped=appendFirstMineExtension(stock,firstOnly,ids);assert(capped&&capped.extension.chunkIds.length===1);
const first=certified.chunk,second=certified.neighbor.chunk,seam=first.seams.find(e=>e.side==="far"&&e.other.kind==="chunk")!;
const sx=seam.point[0];
assert(second.minZ===seamZ&&second.seams.some(e=>e.id===seam.id&&e.side==="near"));

if(paired)test("two real current native roof certificates, bounded loaded sections and genuine reciprocal cap geometry",t=>{
 assert(certified.minimumCoverM>=3&&certified.neighbor!.minimumCoverM>=3);
 assert(pair.cellCount===stock.cellCount+certified.cells.size+certified.neighbor!.cells.size);
 assert.equal(pair.extension.chunkIds.length+ids.length,7);
 assert.equal(pair.ground(sx,seamZ-.1,id)?.owner,first.id);
 assert.equal(pair.ground(sx,seamZ+.1,id)?.owner,second.id);
 assert.equal(pair.ground(sx,seamZ+.1,"wrong"),undefined);
 assert.equal(capped.ground(sx,seamZ+.1,id),undefined);
 const caps=(g:Geometry,z:number)=>{
  let faces=0;for(let i=0;i<g.indices.length;i+=6){
   const vs=[...new Set(g.indices.subarray(i,i+6))].map(j=>[g.positions[j*3],g.positions[j*3+1],g.positions[j*3+2]]);
   if(vs.length===4&&vs.every(v=>Math.abs(v[2]-z)<1e-7&&Math.abs(v[0]-sx)<=seam.widthM/2+1e-7)&&Math.max(...vs.map(v=>v[1]))-Math.min(...vs.map(v=>v[1]))>2)faces++;
  }return faces;
 };
 assert.equal(caps(capped.geometry,seamZ),seam.widthM/.5);assert.equal(caps(pair.geometry,seamZ),0);
 const allIds=plan.stock.shell.rooms.map(r=>r.id),full=buildCaveShell(plan.stock.shell,allIds)!;
 const limited=appendFirstMineExtension(full,certified,allIds);
 assert(limited?.extension.chunkIds.length===1&&limited.extension.chunkIds.length+allIds.length<=7,"stock+2 cannot exceed seven");
 t.diagnostic(JSON.stringify({seed:WORLD_SEED,id,tiles:indexed.size,firstCells:certified.cells.size,secondCells:certified.neighbor!.cells.size,
  minimumCover:[certified.minimumCoverM,certified.neighbor!.minimumCoverM],seam:{point:seam.point,width:seam.widthM},stock:ids.length,caps:caps(capped.geometry,seamZ)}));
});

test("real canonical road reservation and ocean refuse mine overburden before native admission",()=>{
 const h=transportNetwork.harbors[0],road=finalSurfaceAt(h.x,h.z);
 assert.equal(road.reservedUse,h.roadCode);assert(!mineRoofSurfaceEligible(road));
 const ocean= WORLD_SEED==="ADVISOR-0126-KERRAN"?{x:-16741.870671767483,z:22105.347573506217}:{x:-68225.45620437748,z:32743.360724604823};
 const water=finalSurfaceAt(ocean.x,ocean.z);assert.equal(water.water.kind,"ocean");assert(!mineRoofSurfaceEligible(water));
 const dry=finalSurfaceAt(mouth.sourceX,mouth.sourceZ);assert(mineRoofSurfaceEligible(dry),"actual mine entrance terrain has no reserved or water marker");
});
test("native current identity and missing/mismatching serial fail closed",()=>{
 assert.equal(prepareReciprocalMineExtension(WORLD_SEED,mouth,()=>undefined),undefined);
 assert.equal(prepareReciprocalMineExtension("FOREIGN",mouth,roof),undefined);
 assert.equal(prepareReciprocalMineExtension(WORLD_SEED,{...mouth,interiorId:id+"/WRONG"},roof),undefined);
 assert.equal(prepareReciprocalMineExtension(WORLD_SEED,{...mouth,sourceX:mouth.sourceX+.01},roof),undefined);
 assert.equal(prepareReciprocalMineExtension(WORLD_SEED,mouth,(x,z)=>{const r=roof(x,z);return r&&{...r,tileKey:"wrong"};}),undefined);
 let count=0;
 assert.equal(prepareReciprocalMineExtension(WORLD_SEED,mouth,(x,z)=>{const r=roof(x,z);return r&&{...r,serial:r.serial+(++count%2)*1000};}),undefined);
 assert.equal(appendFirstMineExtension(stock,{...certified},ids),undefined,"unissued certificate object is never accepted");
 const omitted=prepareReciprocalMineExtension(WORLD_SEED,mouth,(x,z)=>{
  const r=roof(x,z);return r&&inward(x,z)>seamZ+.00001?{...r,heightM:mouth.thresholdHeightM-100}:r;
 });
 assert(omitted&&!omitted.neighbor,"inadequate second overburden retains the real closed cap");
});

if(paired)test("real capsule goes forward and backward across the reciprocal opening but not unloaded caps",t=>{
 const frame={project:(x:number,z:number,y:number)=>({x,y,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
 const contact=buildCaveContact(pair,frame)!,firstContact=buildCaveContact(capped,frame)!;assert(contact&&firstContact);
 const world=(q:typeof contact)=>inspectionCollision({supports:(x,z,reach)=>q.ground(x,z,id,reach??1),solids:b=>q.solids(b,id)});
 const p=beginInspection(sx,seamZ-1.2,Math.PI,world(firstContact));assert(p);
 let blocked=p;for(let i=0;i<40;i++)blocked=stepInspection(blocked,{forward:true,back:false,left:false,right:false},1/30,world(firstContact));
 assert(blocked.grounded&&blocked.feet.z<seamZ&&blocked.feet.z>seamZ-1.2);
 let walk=beginInspection(0,plan.startZ-2,Math.PI,world(contact));assert(walk);
 const visit=(x:number,z:number)=>{
  for(let i=0;i<850;i++){
   const dx=x-walk!.feet.x,dz=z-walk!.feet.z;
   if(Math.hypot(dx,dz)<.085)return;
   walk=stepInspection({...walk!,yaw:Math.atan2(dx,-dz)},{forward:true,back:false,left:false,right:false},1/30,world(contact));
   assert(walk.grounded,"every accepted native step remains on actual floor");
  }
  assert.fail("blocked ordinary route to "+JSON.stringify({x,z,feet:walk!.feet}));
 };
 visit(0,first.center[1]);visit(sx,first.center[1]);visit(sx,seamZ+2);
 assert(pair.ground(walk!.feet.x,walk!.feet.z,id)?.owner===second.id);
 visit(sx,second.center[1]);visit(0,second.center[1]);visit(sx,second.center[1]);visit(sx,seamZ-2);
 assert(pair.ground(walk!.feet.x,walk!.feet.z,id)?.owner===first.id);
 visit(sx,first.center[1]);visit(0,first.center[1]);visit(0,plan.startZ-2.2);
 assert(pair.ground(walk!.feet.x,walk!.feet.z,id)?.owner===plan.stock.workChamber);
 const third=second.seams.find(e=>e.side==="far")!;
 const closed=beginInspection(third.point[0],second.minZ+22.8,Math.PI,world(contact));assert(closed);
 let stop=closed;for(let i=0;i<40;i++)stop=stepInspection(stop,{forward:true,back:false,left:false,right:false},1/30,world(contact));
 assert(stop.grounded&&stop.feet.z<second.minZ+24&&stop.feet.z>second.minZ+22.8);
 t.diagnostic(JSON.stringify({blocked:blocked.feet,returned:walk!.feet,thirdCap:stop.feet}));
});

test("native packet retains stock timber and existing fixture identities; new actual mounts only",()=>{
 const original=buildMineShell(plan.stock,ids)!;
 const braced=buildMineShell(plan.stock,ids,certified)!;assert(braced.extension);
 assert.deepEqual(readStockMineTimber(braced),readStockMineTimber(original));
 // #1204: an admitted extension is no longer a terminal WORK face.
 // Its actual geometry and RGB/alpha must stay exactly the native shell
 // plus the original timber, not receive the terminal worked-face tone.
 assert.deepEqual(braced.geometry.colors.subarray(0,pair.geometry.colors.length),pair.geometry.colors);
 for(const key of ["positions","normals","indices"] as const)assert.deepEqual(braced.geometry[key].subarray(0,pair.geometry[key].length),pair.geometry[key]);
 assert.equal(braced.extension.lanterns.length,paired?14:7);
 for(const lamp of braced.extension.lanterns){
  assert.equal(braced.ground(lamp.center[0],lamp.center[2],id)?.owner,lamp.owner);
  assert.equal(braced.ground(lamp.head[0],lamp.head[2],id)?.owner,lamp.owner);
  assert(![seamZ,second.minZ+24].some(z=>Math.abs(lamp.center[2]-z)<.08),"not a cap fixture");
 }
 const frame=new LocalRenderFrame(mouth.sourceX,mouth.sourceZ);
 const old=prepareCaveMouthPacket(origin,d.data,d.vertices,mouth,plan.stock.shell,frame,"mine",(_p,selected)=>buildMineShell(plan.stock,selected));
 const actual=prepareCaveMouthPacket(origin,d.data,d.vertices,mouth,plan.stock.shell,frame,"mine",(_p,selected)=>buildMineShell(plan.stock,selected,certified));
 assert(old&&actual,"authentic ordinary mine mouth packet");
 const a=actual.section(ids),b=old.section(ids);assert(a&&b);
 assert.deepEqual(a.extensionIds,pair.extension.chunkIds);assert(a.hasMineLanternMaterial);
 assert.deepEqual(a.mineLanterns.slice(0,b.mineLanterns.length).map(l=>l.id),b.mineLanterns.map(l=>l.id));
 assert.equal(a.mineLanterns.length,b.mineLanterns.length+(paired?14:7));
 assert.equal(a.loadedSectionIds.length+a.extensionIds.length,paired?7:6);
});

// Independent authentic negative: roof certification alone cannot admit a
// generated large hall whose required light station has no native mount.
if(!paired)test("real large-hall roof certifies both chunks but native light gap keeps first chunk and real physical cap",t=>{
 assert(certified.neighbor!.chunk.radiusM===8.5&&certified.minimumCoverM>=3&&certified.neighbor!.minimumCoverM>=3);
 assert.equal(installed.extension.chunkIds.length,1);assert.equal(installed.extension.lanterns.length,7);
 assert.equal(installed.ground(sx,seamZ-.1,id)?.owner,first.id);
 assert.equal(installed.ground(sx,seamZ+.1,id),undefined);
 const frame={project:(x:number,z:number,y:number)=>({x,y,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
 const contact=buildCaveContact(installed,frame)!;
 const world=inspectionCollision({supports:(x,z,reach)=>contact.ground(x,z,id,reach??1),solids:b=>contact.solids(b,id)});
 let pose=beginInspection(sx,seamZ-1.2,Math.PI,world);assert(pose);const start=pose.feet.z;
 for(let i=0;i<40;i++)pose=stepInspection(pose,{forward:true,back:false,left:false,right:false},1/30,world);
 assert(pose.grounded&&pose.feet.z>start&&pose.feet.z<seamZ);
 t.diagnostic(JSON.stringify({owner:id,realRoof:[certified.minimumCoverM,certified.neighbor!.minimumCoverM],unadmittedRadius:certified.neighbor!.chunk.radiusM,retained:installed.extension.chunkIds,cap:pose.feet}));
});
// This separate real deep-braced mine has an insufficient stock seam;
// do not widen the old stock chamber or lower the existing three-cell rule.
if(!paired)test("real deep-braced mine stock aperture has only two faces, so no expansion may alter its stock shell",t=>{
 const owner=WORLD_SEED+"/COUNTRYSIDE/-122/58/0/ENTRANCE",x=-31064.081102061224,z=15016.278539398536,tile=inspectionTile(x,z)!;
 assert(nearbyWilderness(x,z,2,16).some(s=>s.code===owner&&s.kind==="mine"));
 const emitted=tileData(tile),m=emitted.data.mineMouthReceipts?.find(r=>r.interiorId===owner);assert(m);
 const p=planMineExpansion(WORLD_SEED,caveMouthFootprint(m))!,active=streamedMineSections(p.stock.shell,p.stock.workChamber);
 assert(active.length+2<=7&&p.stock.variant==="deep-braced");
 const admitted=prepareReciprocalMineExtension(WORLD_SEED,m,roof);assert(admitted?.neighbor,"both native overburden receipts independent of stock aperture");
 const stock=buildCaveShell(p.stock.shell,active)!,g=stock.geometry;let faces=0;
 for(let i=0;i<g.indices.length;i+=6){
  const vs=[...new Set(g.indices.subarray(i,i+6))].map(j=>[g.positions[j*3],g.positions[j*3+1],g.positions[j*3+2]]);
  if(vs.length===4&&vs.every(v=>Math.abs(v[2]-p.startZ)<1e-7&&Math.abs(v[0])<=p.bridge.widthM/2)&&Math.max(...vs.map(v=>v[1]))-Math.min(...vs.map(v=>v[1]))>2)faces++;
 }
 assert.equal(faces,2);assert.equal(appendFirstMineExtension(stock,admitted,active),undefined);
 const retained=buildMineShell(p.stock,active,admitted);assert(retained);assert.equal(retained.extension,undefined);
 // #1204: the unchanged terminal WORK remains painted exactly on actual
 // forward native wall vertices, and geometry/alpha/supports remain intact.
 const expected=new Set<number>();
 for(let i=0;i<g.indices.length;i+=6){
  const vs=[...new Set(g.indices.subarray(i,i+6))];assert.equal(vs.length,4);
  const xs=vs.map(v=>g.positions[v*3]),zs=vs.map(v=>g.positions[v*3+2]),x=Math.min(...xs),z=Math.min(...zs);
  if(Math.max(...xs)-x!==.5||Math.max(...zs)!==z||!vs.every(v=>g.normals[v*3+2]<-.999))continue;
  if(stock.loadedNativeWall(x/.5,z/.5-1,0,1)===p.stock.workChamber)for(const v of vs)expected.add(v);
 }
 const actual=new Set<number>();
 for(let v=0;v<g.colors.length/4;v++){
  const a=retained.geometry.colors.subarray(v*4,v*4+4),b=g.colors.subarray(v*4,v*4+4);
  assert.equal(a[3],b[3]);
  if(a[0]!==b[0]||a[1]!==b[1]||a[2]!==b[2]){actual.add(v);assert(a[0]>b[0]&&a[1]>b[1]&&a[2]>b[2]);}
 }
 assert(expected.size>0);assert.deepEqual(actual,expected);
 for(const key of ["positions","normals","indices"] as const)assert.deepEqual(retained.geometry[key].subarray(0,g[key].length),g[key]);
 assert.deepEqual(retained.supports,stock.supports);
 t.diagnostic(JSON.stringify({owner,actualRoof:[admitted.minimumCoverM,admitted.neighbor.minimumCoverM],stockFaces:faces,startZ:p.startZ}));
});
