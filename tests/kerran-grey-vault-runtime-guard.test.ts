import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {wildernessCell} from "../src/wilderness.ts";
import {sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {caveMouthFootprint,cavePortalFrame} from "../src/cave-runtime-packet.ts";
import {caveDryLipReady,caveSurfaceApproach,type CaveMouthReceipt} from "../src/cave-mouth-approach.ts";
import {INSPECTION_BODY,beginInspection} from "../src/inspection-locomotion.ts";
import {finalSurfaceAt,WORLD_SEED} from "../src/world.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN");
test("actual worker Grey Vault rejects old flat lip but admits real legal continuous grade",async t=>{
 const site=wildernessCell(895,55).find(s=>s.code.endsWith("/2"))!,approach=sunkenStairApproach(site)!;
 const center=inspectionTile(approach.anchor.x,approach.anchor.z)!;
 const source={x:-32857.32502305427,z:14244.286576074215},frame=new LocalRenderFrame(source.x,source.z);
 const near=inspectionTile(source.x,source.z)!,tiles=inspectionHalo(near)!,keys=tiles.map(t=>t.key),required=new Set(keys);
 assert(keys.includes(center.key));
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 const packets:Packet[]=[];Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(packet:Packet){packets.push(packet);}}});
 globalThis.fetch=async(input,init)=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);};
 t.after(()=>{globalThis.fetch=fetchBefore;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");const cache=createInspectionDetailCache();let receipt:CaveMouthReceipt|undefined;
 for(const tile of tiles){await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packets.pop();assert(p?.data&&p.natural,p?.error);
  if(tile.key===center.key){receipt=p.data.sunkenStairMouthReceipts?.find(r=>r.interiorId===site.code);assert(receipt,"actual worker emitted exact Grey Gate receipt");}
  assert(cache.retain(tile.key,1,p.natural.surfaceVertices,p.data,required));}
 for(const _ of keys)cache.prepareOne(keys);assert(keys.every(k=>cache.get(k,1)));
 assert(receipt!);
 const world=createInspectionNativeWorld({frame,index:t=>cache.get(t.key,1),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
  classifySupport:p=>{const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none"&&s.deckHeight===null?{kind:"dry"}:undefined;}});
 const pose=beginInspection(0,0,-3.0536,world);assert(pose);const feet=pose.feet,f=cavePortalFrame(receipt!,frame)!;
 const local=f.local(feet.x,feet.z),ground=world.ground(feet.x,feet.z,.22),dry=f.project(0,-.55,0),outside=world.portalSurfacePoint(dry.x,dry.z),safe=f.project(0,-.56,feet.y-receipt!.thresholdHeightM),clear=world.clear(feet,safe,INSPECTION_BODY);
 const candidate=caveSurfaceApproach(caveMouthFootprint(receipt!),{...local,feetHeightM:feet.y,grounded:true,surfaceKey:center.key});
 assert(ground&&Math.abs(feet.y-ground.heightM)<.08&&clear&&candidate&&Math.abs(feet.y-receipt.thresholdHeightM)<.25);
 assert(outside&&Math.abs(outside.heightM-dry.y)>.12&&Math.abs(outside.heightM-dry.y)<.15,"reproduce old hidden-action rejection on actual worker source");
 const support=world.portalSurfacePoint;
 assert(caveDryLipReady(receipt,f.project,support),"exact real graded exterior lip is now eligible");
 assert(!caveDryLipReady({...receipt,interiorId:receipt.interiorId+"/foreign"},f.project,support));
 assert(!caveDryLipReady({...receipt,tileKey:receipt.tileKey+"/foreign"},f.project,support));
 assert(!caveDryLipReady(receipt,f.project,(x,z)=>{const q=f.local(x,z);return q.inwardM>-.4?undefined:support(x,z);}),"missing actual near-threshold support remains fail-closed");
 assert(!caveDryLipReady(receipt,f.project,(x,z)=>{const q=f.local(x,z),g=support(x,z);return g&&q.inwardM>-.1?{...g,heightM:g.heightM-.25}:g;}),"bad threshold continuity remains fail-closed");
 const samples=[-.55,-.4,-.25,-.1,-.025].map(b=>{const q=f.project(0,b,0);return {b,support:support(q.x,q.z)};});
 t.diagnostic(JSON.stringify({receipt,feet,local,ground,dry,outside,dryDelta:outside.heightM-dry.y,safe,clear,diff:feet.y-receipt.thresholdHeightM,candidate,samples,keys}));
});
