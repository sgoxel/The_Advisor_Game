import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {featuresFor,finalSurfaceAt,WORLD_SEED,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {nativeOrchardWorkArea,certifyOrchardWorkArea,ORCHARD_PILOT} from "../src/orchard-work-dressing.ts";
import {ORCHARD_ART_RECIPES} from "../src/orchard-art-metadata.ts";
import {buildOrchardArt} from "../src/orchard-work-art.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
test("hash-matched corrected orchard assets keep exact normalized geometry and shared materials",async()=>{
 for(const [kind,file,hash] of [
  ["tripod-ladder","orchard-tripod-ladder-108.json","7a31f5f40cd3ffd075f539f6c0179b5ace505fc5d5b0d685b189d70731c6498e"],
  ["fruit-drying-rack","orchard-fruit-rack-176.json","2f3bfd86c405ade5303e8abc54ba7735ecdec94972673d3c15fa4da01d082dfd"]
 ] as const){
  const raw=await readFile(new URL("../src/generated/orchard/"+file,import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"),hash);
  const g=themedArtGeometry({family:"orchard",kind,variant:0},buildOrchardArt)!,r=ORCHARD_ART_RECIPES[kind];
  assert.equal(g.triangles,r.triangles);assert.deepEqual(g.sizeM,r.sizeM);
  assert(g.positions.every(v=>Math.abs(v)<=.500001));assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5);
  assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u<1/3||kind==="fruit-drying-rack"&&u>2/3),"wood and dry fruit, never shared metal band");
  assert.equal(themedArtGeometry({family:"orchard",kind,variant:1 as 0},buildOrchardArt),undefined);
 }
});
test("native Mosswright Acre emits exactly two off-crop fixtures only with complete real owner support",async t=>{
 const tile=inspectionTile(-45277.58612208791,14810.618118548497)!;assert.equal(tile.key,ORCHARD_PILOT.tile);
 const features=featuresFor(tile),f=features.find(f=>f.code===ORCHARD_PILOT.owner);assert.equal(f?.name,"Mosswright Acre");assert(f);
 const candidate=nativeOrchardWorkArea(tile,features);assert(candidate&&candidate.rows.length===2);
 assert.deepEqual(nativeOrchardWorkArea(tile,features.toReversed()),candidate);
 assert.equal(nativeOrchardWorkArea(tile,[]),undefined);assert.equal(nativeOrchardWorkArea(tile,[{...f,fieldForm:"pasture"}]),undefined);
 const tiles=new Map<string,Tile>();for(const p of [...candidate.rows.flatMap(r=>r.samples),...candidate.lane,{x:f.x,z:f.z}])for(const q of inspectionHalo(inspectionTile(p.x,p.z)!)!)tiles.set(q.key,q);
 assert(tiles.size<=15);const indices=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>();
 type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};let packet:P|undefined;
 const before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline only");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [key,q] of tiles){
  packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as P|undefined;
  assert(p?.data&&p.natural,p?.error);const s=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(s);
  const idx=buildInspectionNativeIndex(...s.layerArgs);assert(idx);indices.set(key,idx);
  if(key===tile.key)assert.deepEqual(p.data.orchardWorkArea,candidate);else assert.equal(p.data.orchardWorkArea,undefined);
 }}finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 const frame=new LocalRenderFrame(f.x,f.z);
 let deny="";
 const world=createInspectionNativeWorld({frame,index:q=>q.key===deny?undefined:indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none"&&s.deckHeight===null;}});
 const rows=certifyOrchardWorkArea(candidate,frame,world);assert.equal(rows.length,2);
 assert.equal(new Set(rows.map(r=>r.id)).size,2);
 deny=tile.key;assert.deepEqual(certifyOrchardWorkArea(candidate,frame,world),[]);
 assert.deepEqual(certifyOrchardWorkArea({...candidate,owner:"not the real orchard"},frame,world),[]);
 t.diagnostic(JSON.stringify({seed:WORLD_SEED,owner:candidate.owner,tile:tile.key,tiles:tiles.size,rows:rows.map(({id,x,y,z,anchorYM,sizeM})=>({id,x,y,z,anchorYM,sizeM})),lane:candidate.lane}));
});
