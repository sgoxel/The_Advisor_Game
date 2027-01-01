/** Opt-in source-only actual two-SEED parity. One SEED per process:
 * ADVISOR_ACTUAL_ROAD_PARITY_SEED=ADVISOR-0126-ALDERWICK or ADVISOR-0126-KERRAN
 * node --experimental-strip-types --test --test-concurrency=1 tests/renderer-road-fragment-actual-parity.test.ts
 *
 * No native mesh/terrain generation, browser, renderer activation, atlas
 * modification or live publication. The exhaustive reference here is offline
 * QA only; the candidate query never scans the registry repeatedly.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import type {Road} from "../src/geography.ts";
const seed=process.env.ADVISOR_ACTUAL_ROAD_PARITY_SEED;
const supported=seed==="ADVISOR-0126-ALDERWICK"||seed==="ADVISOR-0126-KERRAN";
test("actual SEED local renderer road fragments exactly match legacy order and geometry inputs",{skip:!seed},async()=>{
 assert.ok(seed&&supported);
 (globalThis as typeof globalThis&{__ADVISOR_SEED__:string}).__ADVISOR_SEED__=seed;
 const {WORLD_SEED}=await import("../src/config.ts");assert.equal(WORLD_SEED,seed);
 const {createRendererRoadFragmentIndex}=await import("../src/renderer-road-fragment-index.ts");
 const {roads,places,continuityCorridor}=await import("../src/geography.ts");
 const {siteAccessRoads}=await import("../src/sites.ts");
 const {roadFragmentsInBounds,clippedStationRange}=await import("../src/continuity-corridor.ts");
 const {tileForPosition,finalSurfaceAt}=await import("../src/world-core.ts");
 const {landformCell}=await import("../src/wilderness-terrain.ts");
 const {roadWidthM,roadNormalSource}=await import("../src/road-dimensions.ts");
 const {SOURCE_PRESENTATION_WIDTH:W,wrapSourceX}=await import("../src/planet.ts");
 const H=W/2,shifts=[-W,0,W],all:readonly Road[]=Object.freeze([...roads,...siteAccessRoads]);
 const k=seed.endsWith("KERRAN");
 const fragmentCount=all.reduce((n,r)=>n+Math.max(0,(r.centerline?.length??1)-1),0);
 const buildStart=performance.now(),index=createRendererRoadFragmentIndex(all),buildMs=performance.now()-buildStart;
 console.log("ACTUAL_ROAD_REGISTRY",JSON.stringify({seed,macroAndContinuity:roads.length,continuity:continuityCorridor.road?.code??null,
  access:siteAccessRoads.length,fragmentCount,index:index.ok?index.stats():index,buildMs}));
 assert.ok(index.ok,index.ok?"":index.reason);assert.equal(index.stats().fragments,fragmentCount);
 assert.equal(createRendererRoadFragmentIndex([{...all[0],centerline:undefined}]).ok,false,"unlined legacy source must be refused rather than silently omitted");
 assert.equal(index.query(H,0,2),null);assert.equal(index.query(0,0,513),null);
 type Point={x:number;z:number};
 const midpoint=(r:Road)=>{assert.ok(r.centerline&&r.centerline.length>=2);const i=Math.floor((r.centerline.length-1)/2),a=r.centerline[i],b=r.centerline[i+1];return {x:wrapSourceX(a.x+wrapSourceX(b.x-a.x)/2),z:(a.z+b.z)/2};};
 const samples:{category:string;owner:string;point:Point;levels:readonly number[]}[]=[];
 const add=(category:string,owner:string,point:Point,levels:readonly number[]=[17,16,14])=>samples.push({category,owner,point,levels});
 const macro=roads.find(r=>r.networkKind==="trunk")??roads.find(r=>r.centerline&&r.centerline.length>1);
 assert.ok(macro);add("macro-trunk",macro.code,midpoint(macro),[17,16,9]);
 const link=roads.find(r=>r.networkKind==="link"&&r.code!==macro.code);
 if(link)add("macro-link",link.code,midpoint(link));
 if(continuityCorridor.road)add("continuity",continuityCorridor.road.code,midpoint(continuityCorridor.road));
 const siteRoad=siteAccessRoads[0];assert.ok(siteRoad,"missing actual access road registry");
 add("site-access",siteRoad.code,midpoint(siteRoad));
 for(const kind of ["city","village"] as const){
  const place=places.find(p=>p.kind===kind);assert.ok(place);
  add("settlement-"+kind,place.code,{x:place.x,z:place.z},[17,16,9]);
 }
 // Same independent, source-proven native bridge fixtures used by
 // native-bridge-thickness-1322.test.ts. No fixed coordinates or new bridge:
 // resolve real current SEED road/segment and validate actual deck owner.
 const bridgeCode=seed+"/macro-roads-v2/ROAD/"+(k?"0/3/0~0/3/0/4":"0/0/0/0~0/0/2/2"),bridge=roads.find(r=>r.code===bridgeCode);
 const bridgeFragment=k?5:4,first=k?30:49,last=k?38:56;
 assert.ok(bridge?.centerline&&bridge.centerline.length>bridgeFragment+1,"actual prior bridge owner absent");
 const ba=bridge.centerline[bridgeFragment],bb=bridge.centerline[bridgeFragment+1],bdx=wrapSourceX(bb.x-ba.x),bdz=bb.z-ba.z,
  stationCount=Math.ceil(Math.hypot(bdx,bdz)),t=(first+last+1)/2/stationCount,
  bridgePoint={x:wrapSourceX(ba.x+bdx*t),z:ba.z+bdz*t};
 assert.equal(stationCount,k?346:209);
 const sourceDeck=finalSurfaceAt(bridgePoint.x,bridgePoint.z);
 assert.ok(sourceDeck.water.kind==="river"&&sourceDeck.deckHeight!==null&&sourceDeck.contributingModifierIds.includes(bridgeCode),"actual source-owned bridge witness missing");
 add("actual-bridge",bridgeCode,bridgePoint,[17,16]);
 // Real independently nominated wilderness cliff owner (source-only).
 const cliff=landformCell(k?-123:-191,k?53:42);assert.ok(cliff?.kind==="cliff");
 add("wilderness-cliff",cliff.code,{x:cliff.x,z:cliff.z},[17,16]);
 // Prefer an ACTUAL seam crossing. If this SEED has none, still test both
 // seam boundaries at the most easterly/westerly actual road point latitude,
 // and explicitly report that no real seam crossing was available.
 let seam:{road:string;z:number}|null=null,nearest={road:"",z:0,absX:-1};
 outer:for(const r of all){
  assert.ok(r.centerline,"unlined source unexpectedly accepted");
  for(let i=0;i<r.centerline.length;i++){
   const p=r.centerline[i];if(Math.abs(wrapSourceX(p.x))>nearest.absX)nearest={road:r.code,z:p.z,absX:Math.abs(wrapSourceX(p.x))};
   if(i>0){const a=r.centerline[i-1],wrapped=Math.abs(wrapSourceX(p.x)-wrapSourceX(a.x));
    if(wrapped>H){seam={road:r.code,z:(a.z+p.z)/2};break outer;}}
  }
 }
 const seamZ=(seam??nearest).z;
 assert.ok(seam||nearest.absX>=0);
 add(seam?"seam-west-crossing":"seam-west-no-crossing",(seam??nearest).road,{x:-H+1,z:seamZ},[17,16]);
 add(seam?"seam-east-crossing":"seam-east-no-crossing",(seam??nearest).road,{x:H-1,z:seamZ},[17,16]);
 console.log("ACTUAL_ROAD_PARITY_SAMPLES",JSON.stringify({seed,seamCrossing:!!seam,samples}));
 // Exact source geometry inputs of BOTH downstream consumers:
 // core bridge uses 2-source stations and ±6 bound; refinement matches use
 // ±14 bound AFTER legacy ±6 fragment prefilter and 1-source stations. This
 // is not a claim of native mesh parity or a new collision authority.
 function inputs(rows:readonly Road[],x:number,z:number,size:number){
  const matches:unknown[]=[],core:unknown[]=[],refined:unknown[]=[];
  for(const r of rows){
   const dx=r.toX-r.fromX,dz=r.toZ-r.fromZ,length=Math.hypot(dx,dz);
   for(const shift of shifts){
    const accept=(margin:number)=>!(r.maxX+shift<x-margin||r.minX+shift>x+size+margin||r.maxZ<z-margin||r.minZ>z+size+margin);
    const match=accept(14),coreMatch=accept(6);
    // Refinement resolution sees matches even if the fragment length is 0.
    if(match)matches.push([r.code,r.fromX,r.fromZ,r.toX,r.toZ,shift]);
    if(!length)continue;
    const normal=roadNormalSource(dx,dz,(r.fromZ+r.toZ)/2,roadWidthM(r)/2);
    for(const [step,enabled,out] of [[2,coreMatch,core],[1,match,refined]] as const){
     if(!enabled)continue;
     const n=Math.max(1,Math.ceil(length/step)),[a,b]=clippedStationRange(r.fromX+shift,r.fromZ,r.toX+shift,r.toZ,x,z,size,n);
     for(let i=a;i<b;i++){
      const t0=i/n,t1=(i+1)/n,x0=r.fromX+shift+dx*t0,z0=r.fromZ+dz*t0,x1=r.fromX+shift+dx*t1,z1=r.fromZ+dz*t1,mx=(x0+x1)/2,mz=(z0+z1)/2;
      if(mx<x||mx>=x+size||mz<z||mz>=z+size)continue;
      out.push({owner:r.code,shift,index:i,count:n,x0,z0,x1,z1,mx,mz,normal});
      assert.ok(out.length<=50_000,"station input exceeds bounded QA budget");
     }
    }
   }
  }
  return {matches,core,refined};
 }
 const legacyHash=createHash("sha256"),indexedHash=createHash("sha256"),seen=new Set<string>();
 const counts={queries:0,legacyTotalFragmentsScanned:0,indexCandidates:0,indexFragments:0,maxCandidates:0,nodesRead:0,leavesRead:0,referenceTests:0,maxReferenceTests:0,coreStations:0,refinedStations:0,refinementMatches:0,sourceBridgeDeckStations:0,legacyQueryMs:0,indexQueryMs:0};
 for(const sample of samples)for(const level of sample.levels){
  const centre=tileForPosition(wrapSourceX(sample.point.x),sample.point.z,level);
  // centre plus at most two adjacent owner addresses; never scan a region.
  for(const [dx,dz] of [[0,0],[-1,0],[1,0]]){
   if(counts.queries>=120)assert.fail("bounded QA query budget exceeded");
   const tile=tileForPosition(wrapSourceX(centre.minX+(dx+.5)*centre.size),centre.minZ+(dz+.5)*centre.size,level);
   if(seen.has(tile.key)&&sample.category!=="actual-bridge")continue;seen.add(tile.key);counts.queries++;
   const {minX:x,minZ:z,size}=tile,start=performance.now();
   const expected=[...roadFragmentsInBounds(all,x,z,size)];counts.legacyQueryMs+=performance.now()-start;
   const now=performance.now(),got=index.queryDetailed(x,z,size);counts.indexQueryMs+=performance.now()-now;
   assert.ok(got.ok,got.ok?"":"valid canonical local tile rejected: "+got.reason);
   assert.deepEqual(got.fragments,expected,"fragment values/order differ at "+tile.key);
   assert.ok(got.fragments.every((r,i)=>r.centerline===expected[i].centerline),"source metadata identity changed");
   const a=inputs(expected,x,z,size),b=inputs(got.fragments,x,z,size);
   assert.deepEqual(b,a,"refinement/bridge station ownership inputs differ at "+tile.key);
   // For actual bridge-only fine tiles, independently sample source-owned
   // deck midpoints. This is final-surface source evidence, not native mesh.
   if(sample.category==="actual-bridge"){
    for(const s of a.refined as {owner:string;mx:number;mz:number}[]){
     if(s.owner!==bridgeCode)continue;
     const surface=finalSurfaceAt(s.mx,s.mz);
     if(surface.deckHeight!==null&&surface.contributingModifierIds.includes(s.owner))counts.sourceBridgeDeckStations++;
    }
   }
   const payload=(rows:readonly Road[],i:ReturnType<typeof inputs>)=>JSON.stringify({tile:tile.key,rows:rows.map(r=>[r.code,r.networkId,r.networkKind,r.fromX,r.fromZ,r.toX,r.toZ,r.minX,r.minZ,r.maxX,r.maxZ]),inputs:i});
   legacyHash.update(payload(expected,a));indexedHash.update(payload(got.fragments,b));
   counts.legacyTotalFragmentsScanned+=fragmentCount;counts.indexCandidates+=got.candidates;counts.indexFragments+=got.fragments.length;
   counts.maxCandidates=Math.max(counts.maxCandidates,got.candidates);counts.nodesRead+=got.nodesRead;counts.leavesRead+=got.leavesRead;counts.referenceTests+=got.referenceTests;counts.maxReferenceTests=Math.max(counts.maxReferenceTests,got.referenceTests);
   counts.coreStations+=a.core.length;counts.refinedStations+=a.refined.length;counts.refinementMatches+=a.matches.length;
   console.log("ACTUAL_ROAD_QUERY",JSON.stringify({category:sample.category,owner:sample.owner,tile:tile.key,candidates:got.candidates,fragments:got.fragments.length,nodes:got.nodesRead,leaves:got.leavesRead,referenceTests:got.referenceTests,core:a.core.length,refined:a.refined.length,matches:a.matches.length}));
  }
 }
 const old=legacyHash.digest("hex"),fresh=indexedHash.digest("hex");
 assert.equal(old,fresh);assert.ok(counts.sourceBridgeDeckStations>0,"no exact source bridge station exercised");
 console.log("ACTUAL_ROAD_FRAGMENT_PARITY",JSON.stringify({seed,legacySha256:old,indexedSha256:fresh,...counts,scope:"source-fragment-and-station-inputs-only"}));
});
