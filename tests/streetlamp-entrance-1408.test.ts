import assert from "node:assert/strict";
import test from "node:test";

const seed=process.env.ADVISOR_LAMP_FIXTURE_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const { lampDoorLandingBlocked, lampEntranceRectBlocked, lampGateCorridorBlocked }=await import("../src/streetlamp-entrance-clearance.ts"),
 {metresToSource,sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts"),
 {featuresFor,tileForPosition,finalSurfaceAt,WORLD_SEED}=await import("../src/world.ts"),
 {villages}=await import("../src/geography.ts"),
 {settlementExteriorFor}=await import("../src/settlement-exterior.ts"),
 {mainStreetLampAnchors}=await import("../src/street-lighting.ts"),
 {buildPropForTest}=await import("../src/geometry.ts");
assert.equal(WORLD_SEED,seed,"seed must be installed before all world-dependent modules");
type Feature=ReturnType<typeof featuresFor>[number];
const outsidePath=(lamp:Feature,path:Feature)=>
 !lampEntranceRectBlocked(lamp,{x:path.x,z:path.z,yawRad:path.yawRad!},1.2,path.length!/metresToSource(1));
const samePosition=(a:{x:number;z:number},b:{x:number;z:number})=>a.x===b.x&&a.z===b.z;
const ownerSuffix="/STREET/MAIN/LAMP/11";
const greyford={x:-48947.80152198323,z:11612.063049227596};

test("metre-space reserve includes the entire rotated path, true landing and gate aperture",()=>{
 const p={x:1,z:2,yawRad:Math.PI/2},m=sourceUnitsPerMetreAt(p.z),
  local=(x:number,z:number)=>({x:p.x+z*m.x,z:p.z-x*m.z});
 assert.ok(lampEntranceRectBlocked(local(.14,.1),p,1.2,2.014));
 assert.equal(lampEntranceRectBlocked(local(1.2,.1),p,1.2,2.014),false);
 assert.ok(lampDoorLandingBlocked(local(.8,.75),p,p.yawRad,1.35));
 assert.equal(lampDoorLandingBlocked(local(3,.75),p,p.yawRad,1.35),false);
 assert.ok(lampGateCorridorBlocked(local(3.3,2.9),p,p.yawRad));
 assert.equal(lampGateCorridorBlocked(local(5,2.9),p,p.yawRad),false);
});

test("native Alderwick Greyford streetlamp moves from its actual access path without changing owner, path, or opening",{skip:seed!=="ADVISOR-0126-ALDERWICK"},()=>{
 const tile=tileForPosition(greyford.x,greyford.z,15),features=featuresFor(tile,true),
  path=features.find(f=>f.kind==="path"&&f.code.endsWith("/RESIDENCE/65"))!,
  house=features.find(f=>f.kind==="residence"&&f.code.endsWith("/RESIDENCE/65"))!,
  lamp=features.find(f=>f.kind==="street-lamp"&&f.code.endsWith(ownerSuffix))!,
  anchor=mainStreetLampAnchors(settlementExteriorFor(villages[0])).find(a=>a.id.endsWith(ownerSuffix))!;
 assert.ok(path&&house&&lamp&&anchor);
 assert.equal(house.name,"Greyford House");
 assert.equal(house.entranceX,-48947.8206371778);
 assert.equal(house.entranceZ,11612.13401039607);
 assert.equal(path.x,-48947.81176483581);assert.equal(path.z,11612.068610213475);
 assert.equal(path.length,.13190845724232492);assert.equal(path.yawRad,3.0118833614742013);
 assert.ok(anchor.candidates.some(c=>samePosition(c,greyford)));
 assert.ok(lampEntranceRectBlocked(greyford,{...path,yawRad:path.yawRad!},1.2,path.length!/metresToSource(1)));
 assert.notDeepEqual([lamp.x,lamp.z],[greyford.x,greyford.z]);
 assert.ok(anchor.candidates.some(c=>samePosition(c,lamp)));
 assert.equal(lamp.yawRad,anchor.yaw);
 assert.equal(lamp.widthM,.6);assert.equal(lamp.depthM,.6);
 assert.ok(outsidePath(lamp,path));
 const ground=finalSurfaceAt(lamp.x,lamp.z);assert.equal(ground.water.kind,"none");assert.ok(ground.walkable);assert.equal(lamp.y,ground.groundHeight);
 // Real emitted prop and real authored access path, not fake collision meshes.
 const geo=buildPropForTest(lamp,8),old=buildPropForTest({...lamp,...greyford},8);
 assert.deepEqual(geo.closeDetail,old.closeDetail);
 assert.ok(geo.closeDetail.indices.length>0&&geo.nightGlow.indices.length>0&&geo.lampPools.indices.length>0);
 assert.ok(buildPropForTest(path,8).structures.indices.length>0);
 const fine=featuresFor(tileForPosition(lamp.x,lamp.z,17),true).filter(f=>f.code===lamp.code);
 assert.equal(fine.length,1);assert.deepEqual(fine[0],lamp);
 assert.ok(!featuresFor(tileForPosition(lamp.x,lamp.z,14),true).some(f=>f.code===lamp.code));
 // Known unchanged native neighboring lamp 10; no arbitrary blanket move.
 const peer=features.find(f=>f.kind==="street-lamp"&&f.code.endsWith("/MAIN/LAMP/10"))!;
 assert.deepEqual([peer.x,peer.z],[-48949.621317186415,11611.339998077048]);
 console.log("GREYFORD_NATIVE",JSON.stringify({old:greyford,new:{x:lamp.x,z:lamp.z},candidate:anchor.candidates.findIndex(c=>samePosition(c,lamp)),path:[path.x,path.z,path.length!/metresToSource(1)],poleTriangles:geo.closeDetail.indices.length/3}));
});

test("native Kerran first 20 original street anchors retain nonblocking lamps, seed identity and real paths",{skip:seed!=="ADVISOR-0126-KERRAN"},()=>{
 const anchors=mainStreetLampAnchors(settlementExteriorFor(villages[0])).slice(0,20),tiles=new Map<string,ReturnType<typeof tileForPosition>>();
 for(const a of anchors)for(const b of a.candidates.slice(0,1)){const tile=tileForPosition(b.x,b.z,15);tiles.set(tile.key,tile);}
 const features=[...tiles.values()].flatMap(t=>featuresFor(t,true)), paths=features.filter(f=>f.kind==="path"), lamps=features.filter(f=>f.kind==="street-lamp");
 assert.equal(tiles.size,5);assert.equal(paths.length,58);assert.equal(lamps.length,15);
 assert.equal(new Set(lamps.map(l=>l.code)).size,lamps.length);
 for(const lamp of lamps){
   assert.ok(lamp.code.startsWith(seed));
   assert.ok(paths.every(p=>outsidePath(lamp,p)),lamp.code);
   const g=finalSurfaceAt(lamp.x,lamp.z);assert.equal(g.water.kind,"none");assert.ok(g.walkable);
 }
 console.log("KERRAN_NATIVE",JSON.stringify({tiles:tiles.size,paths:paths.length,lamps:lamps.length,clearance:lamps.length*paths.length}));
});
