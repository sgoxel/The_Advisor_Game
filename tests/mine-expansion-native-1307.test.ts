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
import {beginInspection,stepInspection,INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {prepareFirstMineExtension,appendFirstMineExtension} from "../src/mine-expansion-native.ts";
import {planMineExpansion} from "../src/mine-expansion-topology.ts";
import {buildMineShell,readStockMineTimber} from "../src/mine-shell-geometry.ts";
import {mineNativeSurfaceKinds,MINE_SURFACE_KIND} from "../src/mine-surface-encoding.ts";
import {prepareCaveMouthPacket,caveMouthFootprint} from "../src/cave-runtime-packet.ts";

const seed="ADVISOR-0126-ALDERWICK",id=seed+"/COUNTRYSIDE/-194/30/0/ENTRANCE";
const origin=inspectionTile(-49486.180145587496,7858.221464643144)!;
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
function tileData(tile:typeof origin){const natural=rebuildNaturalSurface(tile,empty());let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
 if(natural.replaced)data.terrain=natural.geometry;data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
 appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);return {data,vertices:natural.replaced?natural.surfaceVertices:0};}
const d=tileData(origin),mouth=d.data.mineMouthReceipts?.find(m=>m.interiorId===id);assert(mouth);
const plan=planMineExpansion(seed,caveMouthFootprint(mouth))!;
const ids=plan.stock.shell.rooms.map(r=>r.id),stock=buildCaveShell(plan.stock.shell,ids)!;
const indexed=new Map<string,{index:NonNullable<ReturnType<typeof buildInspectionNativeIndex>>,frame:LocalRenderFrame}>();
const nativeRoof=(x:number,z:number)=>{
 const tile=inspectionTile(x,z);if(!tile)return;
 let row=indexed.get(tile.key);if(!row){const t=tile.key===origin.key?d:tileData(tile),receipt=captureInspectionTileSource(t.vertices,t.data);assert(receipt);
  const index=buildInspectionNativeIndex(...receipt.layerArgs);assert(index);row={index,frame:new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2)};indexed.set(tile.key,row);}
 const p=row.frame.sourceToRender(x,z);return row.index.support(p.x*SCALE,p.z*SCALE)?.heightM;
};

test("native fine Alderwick terrain and exact old WORK far face admit only the first real capped chunk",t=>{
 assert.equal(prepareFirstMineExtension(seed,mouth,()=>undefined),undefined);
 assert.equal(prepareFirstMineExtension(seed,{...mouth,sourceX:mouth.sourceX+.1},nativeRoof),undefined);
 const certified=prepareFirstMineExtension(seed,mouth,nativeRoof);assert(certified,"actual fine terrain must prove cover for every point");
 assert(certified.minimumCoverM>3);assert(certified.cells.size<2304);const expanded=appendFirstMineExtension(stock,certified,ids);assert(expanded);
 assert.equal(appendFirstMineExtension(stock,certified,ids.slice(0,-1)),undefined);
 assert(expanded.cellCount===stock.cellCount+certified.cells.size);
 assert.equal(expanded.ground(0,22.6,id)?.owner,plan.stock.workChamber);assert.equal(expanded.ground(0,26,id)?.owner,certified.chunk.id);
 assert.equal(expanded.ground(0,26,"wrong"),undefined);assert.equal(expanded.ground(0,50,id),undefined);
 // The real renderer packet uses the same expanded shell before timber;
 // certify material tags and unchanged original fixture identities.
 const braced=buildMineShell(plan.stock,ids,certified);assert(braced?.extension);assert.equal(braced.extension.lanterns.length,7);
 const old=buildMineShell(plan.stock,ids)!;assert.deepEqual(readStockMineTimber(braced),readStockMineTimber(old));
 const tags=mineNativeSurfaceKinds(braced.geometry,braced.supports,readStockMineTimber(braced)!.length);assert(tags?.includes(MINE_SURFACE_KIND.timber));
 const packet=prepareCaveMouthPacket(origin,d.data,d.vertices,mouth,plan.stock.shell,new LocalRenderFrame(mouth.sourceX,mouth.sourceZ),"mine",(_p,ids)=>buildMineShell(plan.stock,ids,certified));assert(packet);
 const section=packet.section(ids);assert(section?.extensionId===certified.chunk.id&&section.nativeFixtures);assert.equal(section.mineLanterns.length,13);
 const stamp={interiorId:id,outsideSurfaceKey:origin.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:5,sectionId:plan.stock.workChamber,loadedSectionKey:section.loadedSectionKey,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial:5,rects:[]}};
 const props=packet.dressing(seed,section,stamp);assert.equal(props.length,2);assert(props.every(p=>p.mineLightTier));
 const route=braced.extension.lanterns.filter(l=>l.center[0]<1).map(l=>l.center[2]).sort((a,b)=>a-b);
 assert(Math.max(...route.map((z,i)=>z-(i?route[i-1]:23.75)),49.5-route.at(-1)!)<=10,"actual mounted route lamp spacing");
 t.diagnostic(JSON.stringify({route,lamps:braced.extension.lanterns.map(l=>({center:l.center,head:l.head}))}));
 for(const l of braced.extension.lanterns){assert.equal(braced.ground(l.center[0],l.center[2],id)?.owner,certified.chunk.id);assert.equal(braced.ground(l.head[0],l.head[2],id)?.owner,certified.chunk.id);}
 const frame={project:(x:number,z:number,y:number)=>({x,y,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
 const before=buildCaveContact(stock,frame)!,contact=buildCaveContact(expanded,frame)!;
 const world=(c:typeof contact)=>inspectionCollision({supports:(x,z,roof)=>c.ground(x,z,id,roof??1),solids:b=>c.solids(b,id)});
 const move=(p:NonNullable<ReturnType<typeof beginInspection>>,c:typeof contact,frames:number,back=false)=>{
  for(let i=0;i<frames;i++)p=stepInspection(p,{forward:!back,back,left:false,right:false},1/30,world(c));return p;};
 let p=beginInspection(0,22.8,Math.PI,world(before))!;assert(p);
 p=move(p,before,65);assert(p.feet.z<25.5,"stock wall blocks");
 p=move(p,contact,145);assert(p.feet.z>37.5&&p.feet.z<42&&p.grounded,"ordinary walk reaches broad native hall");
 const hall=p.feet.z;p=move(p,contact,220);assert(p.feet.z<49.5&&p.feet.z>48,"unloaded frontier blocks despite candidate neighbour");
 const frontier=p.feet.z;p=move(p,contact,260,true);assert(p.feet.z<24&&p.feet.z>19&&p.grounded,"same real seam return");
 t.diagnostic(JSON.stringify({minCoverM:certified.minimumCoverM,tiles:indexed.size,stockCells:stock.cellCount,newCells:certified.cells.size,hall,frontier,returned:p.feet,bytes:expanded.geometry.positions.byteLength+expanded.geometry.indices.byteLength+expanded.geometry.normals.byteLength+expanded.geometry.colors.byteLength}));
});
