import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {buildMarshDriftwoodArt,MARSH_DRIFTWOOD_SIZE_M,MARSH_DRIFTWOOD_TRIANGLES} from "../src/marsh-driftwood-art.ts";
import {planNativeMarshDriftwood,marshDriftwoodCurrent} from "../src/marsh-driftwood-placement.ts";
import {nativeForestDressingHalo,captureNativeForestShrubs,planNativeForestThemedDressing} from "../src/forest-dressing-native.ts";
import {makeBillboardPlacementGuard} from "../src/billboard-placement-guard.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "../src/medieval-world-prop-recipes.ts";
import {buildTile,type Geometry} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {tileForPosition,type Tile} from "../src/world.ts";
import {prepareNativeSwampPigment,nativeSwampSampleAt} from "../src/swamp-biome.ts";

test("exact inert OpenCode asset SHA and existing builder's real normalized closed triangle surface",t=>{
 const bytes=readFileSync(new URL("../src/assets/opencode/marsh-driftwood-102.json",import.meta.url));
 assert.equal(bytes.length,7982);assert.equal(createHash("sha256").update(bytes).digest("hex"),"428ad4efcc4c061a67018c5f53595a7f2a2fda9454a8ff35fae1646695a01f83");
 assert.deepEqual(MARSH_DRIFTWOOD_SIZE_M,[.95,.32,.66]);let tri=0,minY=Infinity,maxY=-Infinity;const bands=new Set<number>();
 assert.equal(buildMarshDriftwoodArt({quad(a,b,c,d,rgb,band=0){
  assert.deepEqual(c,d);const u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);
  assert(l>1e-10&&Math.abs(Math.hypot(...n.map(q=>q/l))-1)<1e-8);assert(rgb.every(c=>c>=0&&c<=255));
  for(const p of [a,b,c]){assert(p.every(q=>Math.abs(q)<=.5));minY=Math.min(minY,p[1]);maxY=Math.max(maxY,p[1]);}
  bands.add(band);tri++;
 }}),true);
 assert.equal(tri,MARSH_DRIFTWOOD_TRIANGLES);assert.equal(minY,-.5);assert(maxY>-.21&&maxY<-.19);assert.deepEqual([...bands],[0]);
 t.diagnostic(JSON.stringify({tri,minY,maxY,actualHeightM:(maxY-minY)*MARSH_DRIFTWOOD_SIZE_M[1],bands:[...bands]}));
});
const wet=[tileForPosition(-22025,30043),tileForPosition(-22025,30045)],dry=tileForPosition(-81955,-26239),raised=tileForPosition(-16101,33049);
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
const map=new Map<string,{tile:Tile;serial:number;shrubs:NonNullable<ReturnType<typeof captureNativeForestShrubs>>}>();
for(const t of wet)for(const t0 of nativeForestDressingHalo(t)!.tiles)if(!map.has(t0.key)){
 const serial=map.size+1;map.set(t0.key,{tile:t0,serial,shrubs:captureNativeForestShrubs(t0,serial)!});
}
// Replacement footprint is entirely inside its native owner; only need
// exact actual terrain indices of the two certified wet tile owners.
const native=new Map<string,{index:NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;frame:LocalRenderFrame}>();
for(const t of wet){
 const swamp=prepareNativeSwampPigment(t),n=rebuildNaturalSurface(t,empty,swamp);let data=buildTile(t,{skipBaseTerrain:n.replaced,swamp});
 if(n.replaced)data.terrain=n.geometry;data=refineTileSurfacePresentation(t,data,n.replaced,n.waterBoundary4);appendWildernessGeometry(t,data);convertTileGeometryToEnu(t,data);
 const rec=captureInspectionTileSource(n.replaced?n.surfaceVertices:0,data)!;assert(rec);const index=buildInspectionNativeIndex(...rec.layerArgs)!;assert(index);
 native.set(t.key,{index,frame:new LocalRenderFrame(t.minX+t.size/2,t.minZ+t.size/2)});
}
const source={currentSerial:(t:Tile)=>map.get(t.key)?.serial,billboards(t:Tile,serial:number){const a=map.get(t.key);return a?.serial===serial?a.shrubs:undefined;},
 ground(x:number,z:number){const t=tileForPosition(x,z),a=native.get(t.key),serial=map.get(t.key)?.serial;if(!a||serial===undefined)return;
  const p=a.frame.sourceToRender(x,z),g=a.index.support(p.x*M,p.z*M);return g?{...g,key:t.key,serial}:undefined;}};
test("both actual Alderwick wet woodland native owners admit a stable original branch replacement, no dry tree/road changes",t=>{
 const results=[];
 for(const owner of wet){
  const stock=planNativeForestThemedDressing(owner,source),row=planNativeMarshDriftwood(owner,source);assert(row,"missing actual wet woodland native replacement");
  assert.equal(row.stock.model,"fallen-branch");assert(stock.some(p=>p.id===row.id&&p.x===row.x&&p.z===row.z&&p.yaw===row.yaw));
  assert.deepEqual(row.sizeM,MARSH_DRIFTWOOD_SIZE_M);assert(row.wetness>=.25&&nativeSwampSampleAt(row.x,row.z)!.wetness>=.25);
  assert(row.sizeM[0]<=MEDIEVAL_WORLD_PROP_RECIPES["fallen-branch"].footprintM[0]&&row.sizeM[2]<=MEDIEVAL_WORLD_PROP_RECIPES["fallen-branch"].footprintM[1]);
  assert.equal(makeBillboardPlacementGuard(owner).blocked(row.x,row.z,Math.hypot(row.sizeM[0],row.sizeM[2])/2+.46),false);
  assert.equal(row.owners.length,9);assert(marshDriftwoodCurrent(row,source,owner));assert.deepEqual(planNativeMarshDriftwood(owner,source),row);
  const support=source.ground(row.x,row.z);assert(support&&Math.abs(row.y-row.sizeM[1]/2-support.heightM)<.034);
  const missing={...source,ground:()=>undefined};assert.equal(planNativeMarshDriftwood(owner,missing),undefined);
  const stale=map.get(row.owners[1].key)!;map.set(stale.tile.key,{...stale,serial:stale.serial+100});
  assert(!marshDriftwoodCurrent(row,source,owner));assert.equal(planNativeMarshDriftwood(owner,source),undefined);map.set(stale.tile.key,stale);
  assert(!marshDriftwoodCurrent({...row},source,owner));results.push(row);
 }
 assert.equal(planNativeMarshDriftwood(dry,source),undefined);assert.equal(planNativeMarshDriftwood(raised,source),undefined);
 assert.equal(planNativeMarshDriftwood({...wet[0],key:"foreign"},source),undefined);
 t.diagnostic(JSON.stringify(results.map(p=>({owner:p.owner,x:p.x,z:p.z,y:p.y,wetness:p.wetness,stock:p.stock.id,size:p.sizeM}))));
});
import {prepareMarshDriftwoodCandidate,certifyMarshDriftwood} from "../src/marsh-driftwood-placement.ts";
import {createForestBillboardQueue,createForestBillboardWorkerCache} from "../src/forest-billboard-work.ts";
import {WORLD_SEED} from "../src/config.ts";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {selectMarshReplacement,MARSH_GROUP} from "../src/marsh-render-selection.ts";
test("worker candidate transfers only exact current stock branch; registry and atomic batch fallback preserve its ID",t=>{
 const owner=wet[0],halo=nativeForestDressingHalo(owner)!.tiles.map(t=>({tile:t,serial:map.get(t.key)!.serial}));
 const queue=createForestBillboardQueue(WORLD_SEED),worker=createForestBillboardWorkerCache(WORLD_SEED),demand={installed:halo,targets:[halo[0]]};
 for(const q of halo)worker.remember(WORLD_SEED,q,map.get(q.tile.key)!.shrubs.roots);
 queue.setDemand(demand,{x:owner.minX+1,z:owner.minZ+1});
 const work=queue.next(1)!;assert(work);
 const reply=worker.run(work,{targetHasTree:()=>true,capture:captureNativeForestShrubs,plan(tile,source){
  const rows=planNativeForestThemedDressing(tile,source,"native-stand",true),c=prepareMarshDriftwoodCandidate(tile,source,rows);
  return c?rows.map(r=>r.id===c.id?{...r,marsh:c}:r):rows;
 }});
 assert.equal(reply.status,"ready");if(reply.status!=="ready")throw Error("unavailable");
 const transfer=structuredClone(reply);assert(queue.accept(work,transfer));
 const rows=queue.rows(owner.key,halo[0].serial)!;const original=rows.find(r=>r.marsh)!;assert(original&&original.model==="fallen-branch");
 assert.equal(rows.filter(r=>r.marsh).length,1);assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 const native=certifyMarshDriftwood(owner,original,original.marsh!,source);assert(native&&marshDriftwoodCurrent(native,source,owner));
 assert.equal(certifyMarshDriftwood(owner,original,{...original.marsh!,x:0},source),undefined);
 const art={family:"marsh" as const,kind:"marsh-driftwood-102" as const,variant:0 as const},geometry=themedArtGeometry(art)!;
 assert.equal(themedArtId(art),MARSH_GROUP);assert.equal(geometry.triangles,102);assert.equal(geometry.positions.length,918);
 for(let i=0;i<geometry.normals.length;i+=3)assert(Math.abs(Math.hypot(...geometry.normals.slice(i,i+3))-1)<1e-8);
 assert.equal(geometry.uvs.length,102*6);assert.deepEqual(geometry.sizeM,MARSH_DRIFTWOOD_SIZE_M);
 const stock=rows.map(r=>({id:r.id,group:"natural/"+r.model+"/"+r.variant,triangles:100,distanceM:5}));
 const alt=stock.map(r=>r.id===original.id?{...r,group:MARSH_GROUP,triangles:102}:r);
 assert.deepEqual(selectMarshReplacement(stock,alt,"low",new Set(),()=>false).selected.map(r=>r.group).sort(),stock.map(r=>r.group).sort());
 const accepted=selectMarshReplacement(stock,alt,"low",new Set(),()=>true);assert(!accepted.retry);
 assert.equal(accepted.selected.filter(r=>r.id===original.id).length,1);assert.equal(accepted.selected.find(r=>r.id===original.id)?.group,MARSH_GROUP);
 assert(selectMarshReplacement(stock,alt,"low",new Set(),()=>false).retry);
 queue.setDemand(undefined);assert.equal(queue.rows(owner.key,halo[0].serial),undefined);
 queue.setDemand(demand,{x:owner.minX+1,z:owner.minZ+1});const again=queue.next(2)!;
 const bad={...reply,id:again.id,rows:reply.rows.map(r=>r.marsh?{...r,marsh:{...r.marsh,x:0}}:r)};
 assert.equal(queue.accept(again,bad),true);const safe=queue.rows(owner.key,halo[0].serial)!;assert.equal(safe.length,rows.length);assert(safe.every(r=>!r.marsh));assert(safe.some(r=>r.id===original.id&&r.model==="fallen-branch"));
 t.diagnostic(JSON.stringify({stock:stock.length,alternate:accepted.selected.length,id:native.id,triangles:geometry.triangles}));
});
