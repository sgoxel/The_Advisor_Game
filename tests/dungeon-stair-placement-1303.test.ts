import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,finalSurfaceAt} from "../src/world.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {wildernessCell,type WildernessSite} from "../src/wilderness.ts";
import {isSunkenStair,sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {resolveDungeonStairPlacement,MAX_DUNGEON_STAIR_SHIFT_M} from "../src/dungeon-stair-placement.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {wrapSourceX} from "../src/planet.ts";
import {LocalRenderFrame,convertTileGeometryToEnu} from "../src/render-frame.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {caveMouthFootprint,cavePortalFrame,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {caveSurfaceApproach} from "../src/cave-mouth-approach.ts";

type Row=readonly [gx:number,gz:number,attempt:number,originalX:number,originalZ:number,yaw:number,legacyRejected:boolean];
// Actual public 4d99b503 native generator audit, not synthetic coordinates.
// First 15/16 seeded Sunken Stair sites in bounded ordinary regions. Record
// the original owner seam outcome and identity so valid sites cannot move.
const alderwick:readonly Row[]=[
 [824,24,0,-51075.33793562649,6266.6620163321495,5.515240436302081,false],
 [827,24,1,-50349.15629976986,6224.843652188778,2.5830872929516078,false],
 [830,24,0,-49644.79714238643,6161.20280957222,3.787364476827695,false],
 [833,24,1,-48673.60033929351,6364.399612665176,2.949606435870417,false],
 [833,24,2,-48818.74915438891,6223.250893652439,.17453292519943295,false],
 [838,24,1,-47378.020287692496,6379.9796642661095,5.515240436302081,true],
 [822,25,1,-51479.855455934965,6634.144592106342,2.6878070480712677,true],
 [822,25,2,-51671.01372110846,6438.98623085022,5.462880558742251,false],
 [830,25,0,-49518.65273302792,6543.347218930721,1.7453292519943295,false],
 [832,25,0,-49089.352686464816,6464.647361576557,3.106686068549907,false],
 [832,25,1,-48981.88659501077,6572.113453030586,4.729842272904633,true],
 [838,25,2,-47397.886680901065,6620.113367140293,4.782202150464463,true],
 [820,26,2,-52196.1106850505,6681.889266908169,4.258603374866164,true],
 [828,26,1,-49999.712103366866,6834.287944674492,5.1487212933832724,true],
 [829,26,0,-49742.19477379322,6831.805178165436,5.044001538263612,false],
];
const kerran:readonly Row[]=[
 [899,53,2,-31884.82258462905,13685.177463412285,1.2740903539558606,false],
 [905,53,0,-30434.53122377391,13599.468824267387,2.949606435870417,true],
 [905,53,2,-30460.538729548418,13569.461222410202,1.3788101090755203,true],
 [909,53,0,-29190.888650655757,13819.111397385597,1.902408884673819,false],
 [911,53,1,-28827.028509378408,13670.97153866291,1.064650843716541,false],
 [912,53,0,-28581.584047555916,13660.41600048542,1.6929693744344996,false],
 [912,53,2,-28624.20840418335,13613.791547775269,.9599310885968813,true],
 [894,54,2,-33268.53411650655,13837.465931534767,1.4835298641951802,true],
 [898,54,2,-32006.35261726384,14075.64743077755,3.368485456349056,true],
 [900,54,0,-31548.41367483139,14021.586373209953,2.111848394913139,true],
 [896,55,1,-32689.0053138733,14160.994734168053,1.064650843716541,false],
 [899,55,0,-31887.58238410953,14194.417663931847,5.88175957922089,true],
 [899,55,2,-31914.511515021335,14163.488436937332,4.310963252425994,false],
 [905,55,2,-30274.624108314514,14271.37593972683,4.625122517784973,false],
 [912,55,0,-28512.522404313066,14237.477547645569,3.0543261909900763,true],
 [912,55,2,-28534.516051530813,14219.483996510506,5.462880558742251,false],
];
const rows=WORLD_SEED==="ADVISOR-0126-ALDERWICK"?alderwick:WORLD_SEED==="ADVISOR-0126-KERRAN"?kerran:undefined;
assert(rows,"run this exact audit for Alderwick or Kerran");
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const getSite=(row:Row):WildernessSite=>{
 const [gx,gz,attempt]=row,id=WORLD_SEED+"/WILDERNESS/"+gx+"/"+gz+"/"+attempt;
 const site=wildernessCell(gx,gz).find(s=>s.code===id);
 assert(site&&isSunkenStair(site),id);return site;
};
test("every audited generated Sunken Stair has its original identity, valid native owner, and real leaf/contact packet",()=>{
 let moved=0,stayed=0,checkedTreads=0;
 for(const row of rows){
  const [gx,gz,attempt,x,z,yaw,rejected]=row,site=getSite(row),id=site.code;
  assert.equal(site.yaw,yaw);
  const original={...site,x,z};
  assert.equal(Boolean(sunkenStairApproach(original)),!rejected,id+" legacy geometric owner");
  const scale=sourceUnitsPerMetreAt(z),deltaM=Math.hypot(wrapSourceX(site.x-x)/scale.x,(site.z-z)/scale.z);
  if(rejected){assert(deltaM>0&&deltaM<=MAX_DUNGEON_STAIR_SHIFT_M+1e-7,id);moved++;}
  else{assert.equal(site.x,x,id);assert.equal(site.z,z,id);stayed++;}
  const approach=sunkenStairApproach(site);assert(approach,id);
  const tile=inspectionTile(approach.anchor.x,approach.anchor.z);assert(tile);
  assert.equal(inspectionTile(site.x,site.z)?.key,tile.key,id);
  assert.deepEqual(resolveDungeonStairPlacement(site,sunkenStairApproach,finalSurfaceAt),site,id+" stable on repeat");
  const frame=new LocalRenderFrame(approach.anchor.x,approach.anchor.z);
  const natural=rebuildNaturalSurface(tile,empty());
  let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
  if(natural.replaced)data.terrain=natural.geometry;
  data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
  appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
  const receipts=data.sunkenStairMouthReceipts?.filter(r=>r.interiorId===id);
  assert.equal(receipts?.length,1,id+" real emitted gate");const leaf=receipts![0];
  assert.equal(leaf.sourceX,approach.anchor.x);assert.equal(leaf.sourceZ,approach.anchor.z);
  const plan=planSunkenStairInterior(WORLD_SEED,approach);assert(plan,id);
  const packet=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,leaf,plan,frame,"sunken-stair",buildSunkenStairShell);
  assert(packet,id+" paired fine render/contact aperture");
  const basis=cavePortalFrame(leaf,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2));assert(basis);
  const p=basis.project(0,-1.5,0),surface=packet.collision.support(p.x,p.z);
  assert(surface?.walkable,id+" actual ground outside");
  assert(caveSurfaceApproach(caveMouthFootprint(leaf),{acrossM:0,inwardM:-1.5,feetHeightM:surface.heightM,grounded:true,surfaceKey:tile.key}),id+" reachable input");
  for(const tread of approach.treads){
   const b=(tread.startM+tread.endM)*.5,q=packet.movement.project(0,b,0);
   const hit=packet.first.contact.ground(q.x,q.z,id,q.y+1);
   assert(hit&&Math.abs(hit.heightM-(leaf.thresholdHeightM+tread.heightM))<1e-6,id);
   assert.equal(packet.first.contact.ground(q.x,q.z,id+"foreign",q.y+1),undefined);
   checkedTreads++;
  }
  console.log(JSON.stringify({id,deltaM,leaf:[leaf.sourceX,leaf.sourceZ,leaf.thresholdHeightM,leaf.yawRad],owner:tile.key}));
 }
 assert.equal(moved,rows.filter(r=>r[6]).length);assert.equal(stayed,rows.length-moved);assert.equal(checkedTreads,13*rows.length);
 console.log(JSON.stringify({seed:WORLD_SEED,actualGenerated:rows.length,relocated:moved,untouched:stayed,checkedTreads}));
});
test("bounded resolver refuses wet/foreign or unsupported source and never changes POI kind",()=>{
 const site=getSite(rows[0]),original=finalSurfaceAt(site.x,site.z);
 assert.equal(resolveDungeonStairPlacement(site,()=>undefined,finalSurfaceAt),undefined);
 const wet={...original,water:{...original.water,kind:"river" as const}};
 assert.equal(resolveDungeonStairPlacement(site,sunkenStairApproach,()=>wet),undefined);
 assert.equal(resolveDungeonStairPlacement(site,sunkenStairApproach,finalSurfaceAt,()=>false),undefined);
 assert.equal(resolveDungeonStairPlacement({...site,kind:"ruin"},sunkenStairApproach,finalSurfaceAt),undefined);
});
