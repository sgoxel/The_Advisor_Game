import {activeNativeFungalLights} from "../src/cave-fungal-runtime.ts";
import {marshReleaseOwner,fungalForestReleaseOwner} from "../src/forest-biome-release.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {prepareForestFungal,certifyForestFungal,activeForestFungalLights,matchesForestFungal,matchesFungalFootprint} from "../src/forest-fungal-runtime.ts";
import {nativeForestDressingHalo,captureNativeForestShrubs,planNativeForestThemedDressing} from "../src/forest-dressing-native.ts";
import {tileForPosition,type Tile} from "../src/world.ts";
import {buildTile,type Geometry} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {buildFpsForestGeometry} from "../src/fps-forest-scene.ts";
import {prepareNativeSwampPigment} from "../src/swamp-biome.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
const tiles=[tileForPosition(-81955,-26239),tileForPosition(-81955,-26237),tileForPosition(-22025,30043),tileForPosition(-22025,30045)];
const map=new Map<string,{serial:number;shrubs:NonNullable<ReturnType<typeof captureNativeForestShrubs>>}>();
for(const tile of tiles)for(const q of nativeForestDressingHalo(tile)!.tiles)if(!map.has(q.key)){const serial=map.size+1;map.set(q.key,{serial,shrubs:captureNativeForestShrubs(q,serial)!});}
const source={currentSerial:(t:Tile)=>map.get(t.key)?.serial,billboards:(t:Tile,serial:number)=>{const row=map.get(t.key);return row?.serial===serial?row.shrubs:undefined;}};
test("native forest worker candidates and real refined ground, visible true trunk prefix and shared light cap",t=>{
 assert.deepEqual(tiles.map(t=>marshReleaseOwner(WORLD_SEED,t)),[false,false,true,true]);
 assert.deepEqual(tiles.map(t=>fungalForestReleaseOwner(WORLD_SEED,t)),[true,true,true,false]);
 assert(tiles.every(t=>!marshReleaseOwner("OTHER",t)&&!fungalForestReleaseOwner("OTHER",t)));
 let dark=0,wet=0,vines=0;const lights=[],ids=new Set<string>();const diagnostics=[];
 for(const [i,tile] of tiles.entries()){
  const stock=planNativeForestThemedDressing(tile,source,"native-stand",true),c=prepareForestFungal(tile,source,stock);if(!c){diagnostics.push({tile:tile.key,candidate:0});continue;}
  const owners=nativeForestDressingHalo(tile)!.tiles.map(t=>({key:t.key,serial:source.currentSerial(t)!}));
  assert(matchesForestFungal(c,tile,owners),JSON.stringify(c.props.filter(p=>!matchesFungalFootprint(p))));
  const swamp=prepareNativeSwampPigment(tile),n=rebuildNaturalSurface(tile,empty,swamp);let data=buildTile(tile,{skipBaseTerrain:n.replaced,swamp});
  if(n.replaced)data.terrain=n.geometry;data=refineTileSurfacePresentation(tile,data,n.replaced,n.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
  const receipt=captureInspectionTileSource(n.replaced?n.surfaceVertices:0,data)!,index=buildInspectionNativeIndex(...receipt.layerArgs)!;assert(index);
  const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),ground=(x:number,z:number)=>{const p=frame.sourceToRender(x,z);return index.support(p.x*M,p.z*M);};
  const close=buildFpsForestGeometry(tile,undefined,true,"leafy")!;assert(close);
  const trunks=close.geometry.leafyTrunks!;assert(trunks?.length>0);
  for(const r of trunks){assert(r.endIndex>=30&&r.endIndex<=close.geometry.indices.length);const p=close.geometry.positions;
   const ys=Array.from(close.geometry.indices.slice(r.endIndex-30,r.endIndex)).map(v=>p[v*3+1]*M);
   assert(Math.abs(Math.min(...ys)-r.y+.05)<.01);assert(Math.abs(Math.max(...ys)-r.y-r.topM)<.01);}
  const world=certifyForestFungal(c,tile,owners,ground,id=>trunks.find(p=>p.id===id));assert(world.props.length>0);
  const noTrunk=certifyForestFungal(c,tile,owners,ground,()=>undefined);assert(noTrunk.props.every(p=>p.art.kind!=="climbing-vine"));
  assert.equal(certifyForestFungal(c,tile,owners.map((o,j)=>j===0?{...o,serial:0}:o),ground,()=>undefined).props.length,0);
  assert.equal(certifyForestFungal(c,tile,owners,()=>undefined,()=>undefined).props.length,0);
  // Cave-only art must never reach this real native leafy trunk path.
  assert(world.props.every(p=>p.art.kind!=="cave-bracket-fungus"));
  for(const p of world.props){
   assert(!ids.has(p.id)&&!stock.some(s=>s.id===p.id));ids.add(p.id);assert(themedArtGeometry(p.art)!.triangles<=140);
   if(p.art.kind==="climbing-vine"){
    const q=c.props.find(q=>q.prop.id===p.id);assert(q?.prop.attachment);
    const trunk=trunks.find(t=>t.id===q.prop.attachment!.supportId);assert(trunk);
    assert.deepEqual(p.art,{family:"fungal",kind:"climbing-vine",variant:0});
    assert.equal(themedArtGeometry(p.art)!.triangles,128);
    assert.deepEqual([p.x,p.z,p.yaw,p.scale,p.heightScale],[q.x,q.z,q.prop.yaw,q.prop.scale,q.prop.heightScale]);
    assert(Math.abs(p.y-trunk.y-.05-.90*q.prop.scale*q.prop.heightScale*.5)<1e-9);
    vines++;
   }else if(i<2)dark++;else wet++;
  }
  assert.equal(world.props.length,world.props.filter(p=>p.art.kind==="climbing-vine").length+world.props.filter(p=>p.art.kind==="mushroom-cluster").length);
  lights.push(...world.lights);diagnostics.push({tile:tile.key,candidate:c.props.length,native:world.props.length,mushrooms:world.props.filter(p=>p.art.kind==="mushroom-cluster").length,vines:world.props.filter(p=>p.art.kind==="climbing-vine").length});
 }
 assert(dark>=4&&wet>=1&&vines>=2,"expected both dark and native wet forest art");
 assert(activeForestFungalLights(lights,ids,()=>1).length<=3);
 assert.deepEqual(activeNativeFungalLights(lights,ids,()=>1),activeForestFungalLights(lights,ids,()=>1));
 assert.equal(activeNativeFungalLights(lights,new Set(),()=>1).length,0);
 assert.equal(activeForestFungalLights(lights,new Set(),()=>1).length,0);assert.equal(activeForestFungalLights(lights,ids,()=>20).length,0);
 t.diagnostic(JSON.stringify({dark,wet,vines,lights:lights.length,diagnostics}));
});
import {createForestBillboardQueue,createForestBillboardWorkerCache} from "../src/forest-billboard-work.ts";
import {prepareMarshDriftwoodCandidate} from "../src/marsh-driftwood-placement.ts";
import {WORLD_SEED} from "../src/config.ts";
test("native forest worker transfers fungal metadata independently of stock and marsh replacement; stale queue withdraws",()=>{
 const tile=tiles[2],owners=nativeForestDressingHalo(tile)!.tiles.map(t=>({tile:t,serial:source.currentSerial(t)!})),demand={installed:owners,targets:[owners[0]]};
 const queue=createForestBillboardQueue(WORLD_SEED),worker=createForestBillboardWorkerCache(WORLD_SEED);
 for(const q of owners)worker.remember(WORLD_SEED,q,map.get(q.tile.key)!.shrubs.roots);
 queue.setDemand(demand,{x:tile.minX+1,z:tile.minZ+1});const q=queue.next(1)!;
 const reply=worker.run(q,{targetHasTree:()=>true,capture:captureNativeForestShrubs,plan(t,s){
  const rows=planNativeForestThemedDressing(t,s,"native-stand",true),m=prepareMarshDriftwoodCandidate(t,s,rows);
  return m?rows.map(r=>r.id===m.id?{...r,marsh:m}:r):rows;
 },fungal:prepareForestFungal});
 assert.equal(reply.status,"ready");assert(queue.accept(q,structuredClone(reply)));
 const stock=queue.rows(tile.key,owners[0].serial)!,fungal=queue.fungal(tile.key,owners[0].serial)!;
 assert(stock.some(p=>p.marsh));assert(fungal&&fungal.props.every(p=>!stock.some(r=>r.id===p.prop.id)));
 queue.setDemand(undefined);assert.equal(queue.fungal(tile.key,owners[0].serial),undefined);
 queue.setDemand(demand,{x:tile.minX+1,z:tile.minZ+1});const q2=queue.next(2)!;
 if(reply.status!=="ready")throw Error("not ready");
 const bad={...reply,id:q2.id,fungal:{...reply.fungal!,props:reply.fungal!.props.map((p,i)=>i===0?{...p,x:p.x+.1}:p)}};
 assert(queue.accept(q2,bad));assert.equal(queue.fungal(tile.key,owners[0].serial),undefined);assert(queue.rows(tile.key,owners[0].serial)?.some(r=>r.marsh));
});
