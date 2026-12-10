import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {wolfNativeCorridor,wolfRequiredNativeTiles} from "../src/wolf-native-corridor.ts";
import {WOLF_ROUTE_RADIUS_M,type WildWolfPack} from "../src/wild-wolf-pack.ts";
import {parseGlb} from "../src/asset-meshes.ts";
import {RABBIT_POSES,rabbitPoseMesh} from "../src/rabbit-pose.ts";
import {greatCircleDistance,lonLatToSource,CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {rabbitSiteAt,seededRabbitWarrenAt} from "../src/world-rabbit-warrens.ts";
import {wildlifeLegOutsideIntercityRoad} from "../src/world-core.ts";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {deriveRabbitForagePilotRoute,FORAGE_CERT_OWNER,FORAGE_CERT_SIBLING,KERRAN_RABBIT_SEED,KERRAN_RABBIT_FORAGE_OWNER,KERRAN_RABBIT_WARREN} from "../src/rabbit-forage-pilot-route.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {provenRenderBorderStart} from "../src/wolf-native-border-provenance.ts";
import {worldLayers} from "./fixtures/rabbit-forage-native-layers.ts";
const k=process.env.ADVISOR_RABBIT_NATIVE_KERRAN==="1";
const witness=k?KERRAN_RABBIT_WARREN:{lon:-3.036333503656097,lat:.6626764002659757};
const digest=(data:Uint8Array|string)=>createHash("sha256").update(data).digest("hex");
const sibling=process.env.ADVISOR_RABBIT_NATIVE_SIBLING==="1";
test("current emitted road-safe native corridor for one unchanged seeded rabbit",async t=>{
 if(k)assert.equal(WORLD_SEED,KERRAN_RABBIT_SEED);
 const territory=seededRabbitWarrenAt(witness);assert.ok(territory);
 const owner=territory.rabbits.find(r=>r.code===(k?KERRAN_RABBIT_FORAGE_OWNER:sibling?FORAGE_CERT_SIBLING:FORAGE_CERT_OWNER));assert.ok(owner);
 const route=deriveRabbitForagePilotRoute(owner,territory.territory,rabbitSiteAt,(a,b)=>wildlifeLegOutsideIntercityRoad(a,b,WOLF_ROUTE_RADIUS_M));
 assert.ok(route);
 if(sibling){
   const pilot=territory.rabbits.find(r=>r.code===FORAGE_CERT_OWNER);assert.ok(pilot);
   const kept=deriveRabbitForagePilotRoute(pilot,territory.territory,rabbitSiteAt,
     (a,b)=>wildlifeLegOutsideIntercityRoad(a,b,WOLF_ROUTE_RADIUS_M));assert.ok(kept);
   const stationary=territory.rabbits.filter(r=>r.code!==owner.code&&r.code!==pilot.code);
   // 25 cm knot spacing: deduct 12.51 cm for each sampled path's possible
   // closest interior point. Independent of clock, camera and animation.
   const gapHome=Math.min(...route.knots.flatMap(p=>stationary.map(r=>greatCircleDistance(p,r.position))))-.1251;
   const gapRoute=Math.min(...route.knots.flatMap(p=>kept.knots.map(q=>greatCircleDistance(p,q))))-.2502;
   assert.ok(gapHome>=2*WOLF_ROUTE_RADIUS_M&&gapRoute>=2*WOLF_ROUTE_RADIUS_M,"Sibling route clearance");
 }
 if(k){
   const siblings=territory.rabbits.filter(r=>r.code!==owner.code);
   const gap=Math.min(...route.knots.flatMap(p=>siblings.map(r=>greatCircleDistance(p,r.position))))-.1251;
   assert.ok(gap>=2*WOLF_ROUTE_RADIUS_M,"Kerran sibling clearance over the entire route");
 }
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
 const order=wolfRequiredNativeTiles(translated);assert.ok(order);
 const tiles=await worldLayers(t,order),first=lane[0],receipts=tiles.map(r=>({key:r.tile.key,nativeAdaptive:r.nativeAdaptive}));
 const survey=wolfNativeCorridor(first,translated,tiles);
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
 const maxFloorDelta=Math.max(...support);
 assert.ok(maxFloorDelta<=.01,"Canonical render datum differs from visible support by >1cm");
 const legs=lane.slice(1).map((q,i)=>({
  outward:survey.certifies(lane[i],q,WOLF_ROUTE_RADIUS_M),reverse:survey.certifies(q,lane[i],WOLF_ROUTE_RADIUS_M),
 }));
 const passed=legs.every(c=>c.outward&&c.reverse);
 const hops=legs.flatMap((c,i)=>c.outward&&c.reverse?[]:[i]);
 const evidence={seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,sameCanonicalIdentities:territory.rabbits.map(p=>p.code),owner, route, locator:witness,length,
  body:{maxR,maxY,minY,usedRadius:WOLF_ROUTE_RADIUS_M,usedHeight:.819},receipts,
  physical:{...survey.checked,centerHeightProbes:support.length,maxFloorDelta,skirtTriangles:survey.renderOnlySkirtTriangles,tiles:survey.tileCount,failedLegs:hops},
  noMovementOnFailedProof:!passed, routeHash:digest(JSON.stringify(route))};
 await writeFile(process.env.ADVISOR_RABBIT_NATIVE_REPORT??new URL("../evidence/native-forage.json",import.meta.url),JSON.stringify(evidence,null,2)+"\n");
 console.log(JSON.stringify({...evidence,route:undefined},null,2));
 assert.ok(passed,"Actual swept terrain/solids failed, cannot enable forage pilot");
});
