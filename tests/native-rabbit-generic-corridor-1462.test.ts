import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {nativeLandCorridor,requiredNativeLandTiles} from "../src/native-land-corridor.ts";
import {planRabbitResidency,registerNativeRabbitResidency} from "../src/world-rabbit-residency.ts";
import {createLocalRabbitCertificateQueue} from "../src/local-rabbit-certificate-queue.ts";
import {createNativeEvidenceCache} from "../src/wolf-native-evidence-cache.ts";
import {createNativeCertificateStore} from "../src/living-native-certificate-store.ts";
import {validRabbitCertificate} from "../src/rabbit-certificate-validation.ts";
import {FoundationCache,createMemoryBackend} from "../src/foundation-cache.ts";
import type {RabbitForageCertificate} from "../src/rabbit-forage-state.ts";
import type {RabbitWarren} from "../src/rabbit-warren.ts";
import {runRabbitAuthority} from "../src/rabbit-native-authority-worker.ts";
import {WOLF_ROUTE_RADIUS_M,type WildWolfPack} from "../src/wild-wolf-pack.ts";
import {parseGlb} from "../src/asset-meshes.ts";
import {RABBIT_POSES,rabbitPoseMesh} from "../src/rabbit-pose.ts";
import {greatCircleDistance,lonLatToSource,CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {rabbitSiteAt,seededRabbitWarrenAt} from "../src/world-rabbit-warrens.ts";
import {wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {deriveRabbitForageCandidate,FORAGE_CERT_OWNER,FORAGE_CERT_SIBLING,KERRAN_RABBIT_FORAGE_OWNER} from "../src/rabbit-forage-pilot-route.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {provenRenderBorderStart} from "../src/wolf-native-border-provenance.ts";
import {worldLayers} from "./fixtures/rabbit-forage-native-layers.ts";
const digest=(data:Uint8Array|string)=>createHash("sha256").update(data).digest("hex");
const log=await readFile(process.env.ADVISOR_RABBIT_PROPOSALS!,"utf8");
const proposals=JSON.parse(log.split("\n").find(line=>line.startsWith('{"seed"'))!);
assert.equal(proposals.seed,WORLD_SEED);
const proposal=proposals.results[Number(process.env.ADVISOR_RABBIT_PROPOSAL_INDEX??0)];
const witness=proposal.locator;
test("generic proposed rabbit lane, actual emitted terrain and swept body clearance",async t=>{
 const territory=seededRabbitWarrenAt(witness);assert.ok(territory);
 assert.deepEqual(territory,proposal.warren);
 const owner=territory.rabbits.find(r=>r.code===proposal.rabbit.code);assert.ok(owner);
 assert.ok(![FORAGE_CERT_OWNER,FORAGE_CERT_SIBLING,KERRAN_RABBIT_FORAGE_OWNER].includes(owner.code));
 const route=deriveRabbitForageCandidate(owner,territory.territory,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,WOLF_ROUTE_RADIUS_M));
 assert.ok(route);assert.deepEqual(route,proposal.route);
 const siblings=territory.rabbits.filter(r=>r.code!==owner.code);
 const gap=Math.min(...route.knots.flatMap(p=>siblings.map(r=>greatCircleDistance(p,r.position))))-.1251;
 assert.ok(gap>=2*WOLF_ROUTE_RADIUS_M,"Sibling clearance over entire route");
 const length=greatCircleDistance(route.knots[0],route.knots.at(-1)!);assert.ok(length>7.499&&length<7.501);
 const lane=route.knots.map(p=>({...lonLatToSource(p.lon,p.lat),elevation:p.elevation}));
 let maxR=0,maxY=0,minY=Infinity;
 for(const type of ["hero","close"]){
   const bytes=await readFile(new URL("../src/models/rabbit_"+type+".glb",import.meta.url));
   const mesh=parseGlb(Uint8Array.from(bytes).buffer);
   for(const pose of RABBIT_POSES){
    const v=rabbitPoseMesh(mesh,pose).positions;
    for(let i=0;i<v.length;i+=3){maxR=Math.max(maxR,Math.hypot(v[i],v[i+2]));maxY=Math.max(maxY,v[i+1]);minY=Math.min(minY,v[i+1]);}
   }
 }
 assert.ok(maxR<=WOLF_ROUTE_RADIUS_M&&maxY<=.819&&minY>=-.001);
 // Geometry-only use of existing broad swept ground envelope, not a wolf
 // owner, spawn, alternate movement, or change to its proof implementation.
 const translated:WildWolfPack={code:owner.code,territoryId:territory.territory,lon:owner.position.lon,bearing:0,distanceM:length,
   members:[{code:owner.code,lane,delay:0}]};
 const order=requiredNativeLandTiles([lane]);assert.ok(order);
 const tiles=await worldLayers(t,order),first=lane[0],receipts=tiles.map(r=>({key:r.tile.key,nativeAdaptive:r.nativeAdaptive}));
 const profile=Object.freeze({radiusM:WOLF_ROUTE_RADIUS_M,bodyRadiusM:maxR,bodyHeightM:.819,maxGrade:Math.tan(22*Math.PI/180),maxSpacingM:.5201});
 const survey=nativeLandCorridor(first,[lane],tiles,profile);
 assert.equal(nativeLandCorridor(first,[lane],tiles.slice(1),profile),null);
 assert.equal(nativeLandCorridor(first,[lane],tiles,{...profile,bodyRadiusM:profile.radiusM+.001}),null);
 assert.ok(survey);
 // Verify the exact center heights used for rendering, separately from
 // footprint coverage. The certified small grade bounds between probe knots.
 const frame=new LocalRenderFrame(first.x,first.z);
 const floor=tiles.flatMap(actual=>{
  const tile=actual.tile,g=actual.geometry.terrain,f=frame.patchTransform(tile),angle=f.yawDegrees*Math.PI/180,
    c=Math.cos(angle),r=Math.sin(angle),end=provenRenderBorderStart(tile,g,actual.nativeAdaptive)??g.indices.length;
  const vertex=(j:number)=>{const i=3*j,x=g.positions[i],z=g.positions[i+2];return [(f.x+c*x+r*z)*SCALE,g.positions[i+1]*SCALE,(f.z-r*x+c*z)*SCALE];};
  const tri=[];for(let i=0;i<end;i+=3)tri.push([vertex(g.indices[i]),vertex(g.indices[i+1]),vertex(g.indices[i+2])]);
  return tri;
 });
 const support=lane.flatMap((b,i)=>i===0?[b]:[{x:(b.x+lane[i-1].x)/2,z:(b.z+lane[i-1].z)/2,
     elevation:(b.elevation+lane[i-1].elevation)/2},b]).map(p=>{
   const q=frame.sourceToRender(p.x,p.z),x=q.x*SCALE,z=q.z*SCALE,native=[];
   for(const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] of floor){
     const den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(den)<1e-10)continue;
     const a=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/den,b=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/den,c=1-a-b;
     if(Math.min(a,b,c)>=-1e-7)native.push(a*ay+b*by+c*cy);
   }
   assert.ok(native.length,"No actual native floor under canonical render datum");
   return Math.max(...native.map(y=>Math.abs(y-p.elevation)));
 });
 const maxFloorDelta=Math.max(...support); console.info(JSON.stringify({seed:WORLD_SEED,owner:owner.code,maxFloorDelta,centerHeightProbes:support.length,tiles:tiles.length}));
 assert.ok(maxFloorDelta<=.01,"Canonical render datum differs from visible support by >1cm");
 const legs=lane.slice(1).map((q,i)=>({
  outward:survey.certifies(lane[i],q,WOLF_ROUTE_RADIUS_M),reverse:survey.certifies(q,lane[i],WOLF_ROUTE_RADIUS_M),
 }));
 const proposalPlan=planRabbitResidency(witness);assert.ok(proposalPlan);assert.equal(proposalPlan.rabbit.code,owner.code);assert.deepEqual(proposalPlan.route,route);
 const registration=await registerNativeRabbitResidency(witness,owner.code,tiles);
 assert.equal(registration.status,"registered");
 if(registration.status==="registered"){assert.deepEqual(registration.certificate.route,route);assert.equal(registration.evidence.covered,60);assert.equal(registration.evidence.centerHeightProbes,61);assert.ok(Math.abs(registration.evidence.maxFloorDelta-maxFloorDelta)<1e-10);}
 assert.equal((await registerNativeRabbitResidency(witness,owner.code+"/foreign",tiles)).status,"invalid-site");
 assert.equal((await registerNativeRabbitResidency(witness,owner.code,tiles.slice(1))).status,"incomplete-native");
 // Real emitted tiles through the exact shared cache and real worker protocol.
 const revision={seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,meshRecipe:"native-test/1",assetRevision:"native-test/1",worldEpoch:"native-test/1"};
 const cache=createNativeEvidenceCache(revision);
 const queue=createLocalRabbitCertificateQueue(cache);
 queue.update(owner.position,[territory]);assert.equal(queue.pending(),true);
 const nominate=queue.take(100);assert.ok(nominate&&nominate.phase==="rabbit-nominate");assert.equal(queue.take(101),null);
 const nomination=await runRabbitAuthority(nominate);
 assert.equal(queue.accept(99,nomination.result,WORLD_SEED),false);
 assert.equal(queue.accept(100,nomination.result,WORLD_SEED),true);
 assert.equal(nomination.result.phase,"rabbit-nominate");
 assert.equal(queue.pending(),false);
 let fulfilled=0;
 for(let lease=cache.leaseNext(1000);lease;lease=cache.leaseNext(1000+fulfilled)){
   assert.equal(cache.leaseNext(1000),null);
   const tile=tiles.find(q=>q.tile.key===lease.job.tile.key);assert.ok(tile);
   const result=cache.acknowledge(lease.ticket,{kind:"detail",jobKey:tile.tile.key,tile:tile.tile,data:tile.geometry,natural:{replaced:tile.nativeAdaptive===true},workerRevision:revision},1001+fulfilled);
   assert.ok(result==="partial"||result==="complete",result);fulfilled++;
 }
 assert.equal(fulfilled,tiles.length);
 assert.equal(queue.pending(),true);
 const certify=queue.take(102);assert.ok(certify&&certify.phase==="rabbit-certify");
 const proof=await runRabbitAuthority(certify);
 assert.equal(queue.accept(102,proof.result,WORLD_SEED),true);
 assert.deepEqual(queue.lookup(owner),route);
 queue.update(owner.position,[territory]);assert.equal(queue.pending(),false);
 assert.equal(cache.leaseNext(2000),null);assert.equal(queue.stats().requests,1);
 assert.equal(queue.lookup(territory.rabbits.find(r=>r.code!==owner.code)!),null);
 // Actual native worker result supplies the certificate for storage tests.
 // This injected memory backend tests the API only, not browser durability.
 assert.equal(proof.result.phase,"rabbit-certify");assert.ok(proof.result.phase==="rabbit-certify"&&proof.result.certificate);
 const certificate=proof.result.certificate;assert.ok(validRabbitCertificate(certificate,territory));
 const backing=createMemoryBackend(),testCache=new FoundationCache({...backing,durable:true});
 const open=(version:string,seed=WORLD_SEED)=>createNativeCertificateStore<RabbitForageCertificate,RabbitWarren>(seed,"test-native-rabbit",version,w=>w.territory,validRabbitCertificate,testCache)!;
 const store=open("recipe-a");assert.equal(await store.save(territory,certificate),true);
 assert.equal(await open("recipe-b").load(territory),undefined);
 assert.equal(await open("recipe-a",WORLD_SEED+"/foreign").load(territory),undefined);
 assert.equal(await store.load({...territory,territory:territory.territory+"/foreign"}),undefined);
 assert.equal(await store.save(territory,{...certificate,code:owner.code+"/foreign"}),false);
 assert.equal(await store.save(territory,{...certificate,route:{...route,knots:route.knots.map((p,i)=>i===5?{...p,elevation:p.elevation+10}:p)}}),false);
 const savedKey=(await backing.list())[0],saved=await backing.read(savedKey) as Record<string,unknown>;
 await backing.write(savedKey,{...saved,digest:"corrupt"});assert.equal(await store.load(territory),undefined);
 await backing.write(savedKey,{...saved,bytes:Number(saved.bytes)+1});assert.equal(await store.load(territory),undefined);await backing.write(savedKey,saved);
 assert.equal(await store.save(territory,{...certificate,unexpectedPayload:"x".repeat(20000)} as RabbitForageCertificate),false);
 const warm=createLocalRabbitCertificateQueue(createNativeEvidenceCache(revision),store);
 warm.update(owner.position,[territory]);warm.update(owner.position,[territory]);assert.equal(warm.hydrating(owner),true);assert.equal(warm.pending(),false);
 await new Promise<void>(resolve=>setImmediate(resolve));
 assert.equal(warm.hydrating(owner),false);assert.equal(warm.pending(),false);assert.deepEqual(warm.lookup(owner),route);
 assert.equal(warm.stats().reused,1);assert.equal(warm.stats().nomination,0);assert.equal(warm.stats().certification,0);
 let releaseRead!:(value:RabbitForageCertificate)=>void;
 const late=createLocalRabbitCertificateQueue(createNativeEvidenceCache(revision),{load:()=>new Promise(resolve=>{releaseRead=resolve;}),save:async()=>true});
 late.update(owner.position,[territory]);assert.equal(late.hydrating(owner),true);late.update(null,[]);releaseRead(certificate);
 await new Promise<void>(resolve=>setImmediate(resolve));assert.equal(late.stats().active,null);assert.equal(late.lookup(owner),null);assert.equal(late.stats().reused,0);
 assert.equal(createNativeCertificateStore(WORLD_SEED,"test","recipe-a",(w:RabbitWarren)=>w.territory,validRabbitCertificate,new FoundationCache(createMemoryBackend())),undefined);
 const passed=legs.every(c=>c.outward&&c.reverse);
 const hops=legs.flatMap((c,i)=>c.outward&&c.reverse?[]:[i]);
 const evidence={seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,sameCanonicalIdentities:territory.rabbits.map(p=>p.code),owner, route, locator:witness,length,
  body:{maxR,maxY,minY,usedRadius:WOLF_ROUTE_RADIUS_M,usedHeight:.819},receipts,
  physical:{...survey.checked,centerHeightProbes:support.length,maxFloorDelta,skirtTriangles:survey.renderOnlySkirtTriangles,tiles:survey.tileCount,failedLegs:hops},
  noMovementOnFailedProof:!passed, routeHash:digest(JSON.stringify(route))};
 await writeFile(process.env.ADVISOR_RABBIT_NATIVE_REPORT!,JSON.stringify(evidence,null,2)+"\n");
 console.log(JSON.stringify({...evidence,route:undefined},null,2));
 assert.ok(passed,"Actual swept terrain/solids failed, cannot enable forage pilot");
});
