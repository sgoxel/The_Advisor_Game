import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {captureInspectionTileSource,createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {beginInspection,INSPECTION_BODY,stepInspection} from "../src/inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {finalSurfaceAt,WORLD_SEED,type Tile} from "../src/world.ts";
import {issueInspectionEmptyOceanReceipt} from "../src/inspection-ocean-receipt.ts";
import type {TileGeometry} from "../src/geometry-core.ts";

test("real Harbor0 coastal halo owns all nine native indices without giving water footing",async t=>{
 const start={x:-68224.08007142543,z:32754.86197685511},centre=inspectionTile(start.x,start.z)!,ring=inspectionHalo(centre)!;
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");assert.equal(ring.length,9);
 const old=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 type Packet={data?:TileGeometry;natural?:{replaced:boolean;surfaceVertices:number};error?:string};let packet:Packet|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){packet=q;}}});globalThis.fetch=async u=>{const q=typeof u==="string"?new URL(u):u instanceof URL?u:new URL(u.url);if(q.protocol!=="file:")throw Error("offline fixture");return new Response(await readFile(q));};
 t.after(()=>{globalThis.fetch=fetchBefore;if(old)Object.defineProperty(globalThis,"self",old);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts"),cache=createInspectionDetailCache(),keys=ring.map(x=>x.key),protectedKeys=new Set(keys),serials=new Map<string,number>();
 const empty:Tile[]=[],nonempty:Tile[]=[],packets=new Map<string,Packet>();
 for(const tile of ring){
  packet=undefined;await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
  const p=packet as Packet|undefined;assert(p?.data&&p.natural,p?.error);packets.set(tile.key,p);
  const top=p.natural.replaced?p.natural.surfaceVertices:0,captured=captureInspectionTileSource(top,p.data,tile.key);assert(captured,tile.key);
  const serial=serials.size+1;serials.set(tile.key,serial);assert(cache.retainCaptured(tile.key,serial,captured,protectedKeys));
  if(p.data.inspectionEmptyOcean){empty.push(tile);assert.equal(top,0);assert.equal(p.data.inspectionEmptyOcean.tileKey,tile.key);assert.equal(p.data.inspectionEmptyOcean.seed,WORLD_SEED);assert.equal(captured.emptyOceanKey,tile.key);assert.equal(captured.charge,256);}
  else nonempty.push(tile);
 }
 for(const _ of ring)cache.prepareOne(keys);
 assert.equal(empty.length,3);assert.equal(nonempty.length,6);
 assert.deepEqual(empty.map(x=>x.key.split('/').slice(-3,-1).join('/')),["1427/980942","1528/980948","1628/980955"]);
 for(const tile of ring)assert(cache.get(tile.key,serials.get(tile.key)!),tile.key);
 for(const tile of empty){const ix=cache.get(tile.key,serials.get(tile.key)!)!;assert.equal(ix.support(0,0),undefined);assert.equal(ix.hasDecks,false);assert.equal(ix.hasTreads,false);assert.deepEqual(ix.obstacles({minX:-.5,maxX:.5,minY:0,maxY:2,minZ:-.5,maxZ:.5}),[]);}
 const frame=new LocalRenderFrame(start.x,start.z),world=createInspectionNativeWorld({frame,index:t=>cache.get(t.key,serials.get(t.key)!),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable:p=>{const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none";}});
 const initial=beginInspection(0,0,-1.8642222815874523,world);assert(initial?.grounded);const input={forward:true,back:false,left:false,right:false};
 let p=initial;for(let i=0;i<15;i++)p=stepInspection(p,input,1/30,world);const walked=Math.hypot(p.feet.x,p.feet.z);assert(walked>1.5,"actual ordinary close dry route");assert(p.grounded);const reached=p;
 for(let i=0;i<15;i++)p=stepInspection(p,{...input,forward:false,back:true},1/30,world);assert(p.grounded);assert(Math.hypot(p.feet.x,p.feet.z)<.12,"same ordinary dry return");const returned=p;
 // Independent ocean attempt can slide tangentially at the shoreline, but every
 // actual intermediate pose must have a canonically dry footing.
 for(let i=0;i<300;i++){p=stepInspection(p,input,1/30,world);const q=frame.renderToSource(p.feet.x/M,p.feet.z/M);assert(p.grounded&&finalSurfaceAt(q.x,q.z).water.kind==="none");}
 const wetBoundary=frame.renderToSource(p.feet.x/M,p.feet.z/M);assert(p.grounded&&finalSurfaceAt(wetBoundary.x,wetBoundary.z).water.kind==="none");
 const water=frame.sourceToRender(empty[1].minX+1,empty[1].minZ+1);assert.equal(beginInspection(water.x*M,water.z*M,0,world),undefined);assert.equal(world.portalSurfacePoint(water.x*M,water.z*M),undefined);

 const ocean=empty[0],oceanPacket=packets.get(ocean.key)!.data!,oceanSerial=serials.get(ocean.key)!;
 assert.equal(cache.get(ocean.key,oceanSerial+1),undefined);serials.set(ocean.key,oceanSerial+1);assert.equal(beginInspection(0,0,0,world),undefined,"stale neighboring receipt cannot permit entry");serials.set(ocean.key,oceanSerial);
 const clean={...oceanPacket,inspectionEmptyOcean:undefined};assert.equal(captureInspectionTileSource(0,clean,ocean.key),undefined,"no marker remains unverified");
 assert.equal(captureInspectionTileSource(0,oceanPacket,nonempty[0].key),undefined,"foreign tile");
 assert.equal(captureInspectionTileSource(0,{...oceanPacket,inspectionEmptyOcean:{...oceanPacket.inspectionEmptyOcean!,seed:"foreign"}},ocean.key),undefined);
 assert.equal(captureInspectionTileSource(0,{...oceanPacket,terrain:{...oceanPacket.terrain,indices:new Uint32Array([99999,0,0])}},ocean.key),undefined,"malformed render packet");
 assert.equal(issueInspectionEmptyOceanReceipt({...ocean,key:"wrong"},clean,0,false),undefined,"foreign worker tile metadata");
 assert.equal(captureInspectionTileSource(0,{...oceanPacket,structures:undefined as unknown as TileGeometry["structures"]},ocean.key),undefined,"missing physical layer");
 const land=nonempty.find(q=>packets.get(q.key)?.data?.inspectionTerrainTops?.length)!;const landData=packets.get(land.key)!.data!;
 assert(land);assert.equal(issueInspectionEmptyOceanReceipt(land,landData,0,false),undefined);
 assert.equal(captureInspectionTileSource(0,{...landData,inspectionEmptyOcean:{kind:"ocean-empty-v1",tileKey:land.key,seed:WORLD_SEED}},land.key),undefined,"land top cannot masquerade as empty ocean");
 assert.equal(issueInspectionEmptyOceanReceipt(land,clean,0,false),undefined,"canonical dry authority cannot be relabelled");
 assert.equal(cache.retainCaptured(land.key,100,captureInspectionTileSource(0,oceanPacket,ocean.key)!,protectedKeys),false);
 t.diagnostic(JSON.stringify({actualHalo:ring.length,empty:empty.map(t=>t.key),dry:nonempty.length,walkedM:walked,wetBoundary,initialY:initial.feet.y,reached:reached.feet,returnFeet:returned.feet}));
});
