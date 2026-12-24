import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,finalSurfaceAt,digest} from "../src/world.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {wildernessCell,type WildernessSite} from "../src/wilderness.ts";
import {isForgottenVault,isBuriedGate,sunkenStairApproach} from "../src/sunken-stair-approach.ts";
import {resolveDungeonStairPlacement,MAX_DUNGEON_STAIR_SHIFT_M} from "../src/dungeon-stair-placement.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {wrapSourceX,sourceToLonLat} from "../src/planet.ts";
import {LocalRenderFrame,convertTileGeometryToEnu} from "../src/render-frame.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {caveMouthFootprint,cavePortalFrame,prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {caveSurfaceApproach} from "../src/cave-mouth-approach.ts";

type Row=readonly [gx:number,gz:number,attempt:number,originalX:number,originalZ:number,yaw:number,kind:number,legacyRejected:boolean];
// Actual integrated 1886054f baseline generated sites, sampled before extending placement admission.
const alderwick:readonly Row[]=[
 [833,31,1,-48887.498563289635,7946.501484751701,0.3316125578789226,0,true],
 [832,32,1,-49073.50337028501,8272.49667775631,2.6354471705114375,0,false],
 [833,30,0,-48865.420372009314,7712.579676032066,4.939281783143953,1,true],
 [833,30,2,-48891.11042058465,7682.889531373978,4.4156830075456535,1,false],
 [818,24,0,-52718.99132990837,6163.008718132973,0.3316125578789226,0,false],
 [819,24,0,-52316.62453812364,6305.375413835049,5.305800926062761,0,false],
 [819,24,1,-52465.78106248379,6156.218889474869,1.064650843716541,1,true],
 [820,24,0,-51994.713829934604,6371.286122024059,2.792526803190927,0,false],
 [820,24,2,-52017.01878505943,6352.981262981892,4.572762640225144,1,false],
 [821,24,1,-51852.22191649678,6261.77813154459,2.897246558310587,0,true],
 [823,24,0,-51434.26790201663,6163.732049942017,3.9968039870670142,1,true],
 [826,24,1,-50562.29078674318,6271.70926129818,6.19591884457987,0,false],
 [826,24,2,-50439.44692677261,6390.553025186062,5.305800926062761,1,true],
 [827,24,0,-50242.31282413006,6331.687127828598,0.4363323129985824,0,true],
 [829,24,0,-49878.0896449089,6187.910403132439,4.520402762665313,1,true],
 [831,24,1,-49215.63828706741,6338.36176097393,4.939281783143953,1,true],
 [832,24,2,-49094.96207249163,6199.0378794670105,2.949606435870417,0,false],
 [834,24,4,-48634.234941363364,6147.765010595322,0.8552113334772214,0,true],
 [836,24,1,-47918.37721711399,6355.622830927372,4.991641660703783,1,false],
 [837,24,0,-47781.57028144595,6232.429670512676,4.886921905584122,1,true],
];
const kerran:readonly Row[]=[
 [895,53,2,-32780.55951094628,13813.44053709507,3.5779249665883754,1,true],
 [900,53,1,-31502.80156505112,13807.198386907578,5.1487212933832724,0,false],
 [902,53,5,-31007.82318687437,13794.176861166954,2.740166925631097,1,false],
 [903,53,0,-30875.428947567954,13666.571004390717,2.2165681500327987,0,false],
 [910,53,2,-29142.602502584472,13611.397545456886,0.6457718232379019,1,false],
 [914,53,0,-28008.112699866302,13717.887252092361,2.2165681500327987,0,true],
 [896,54,0,-32524.956995487202,14069.04305255413,0.22689280275926285,1,false],
 [901,54,1,-31272.29009354114,14037.709858417511,5.777039824101231,1,false],
 [905,54,1,-30247.646679759044,14038.35327219963,0.12217304763960307,0,true],
 [912,54,1,-28460.77655231956,14033.22339963913,1.3788101090755203,0,false],
 [895,55,2,-32858.080240368865,14243.919711589813,6.19591884457987,0,true],
 [901,55,0,-31400.332004189473,14165.667947769165,1.1693705988362006,0,true],
 [906,55,1,-30188.36688840391,14097.633063554764,3.2637657012293966,1,true],
 [907,55,2,-29899.131575465217,14130.868376493454,2.844886680750757,0,false],
 [894,56,0,-33155.355649471276,14462.64439857006,4.625122517784973,0,true],
 [894,56,2,-33181.97962176801,14432.020330190659,2.6354471705114375,0,true],
 [897,56,1,-32327.238970279734,14522.76107776165,2.321287905152458,1,false],
 [902,56,0,-31102.494995594057,14467.505052447319,3.5779249665883754,1,true],
 [905,56,3,-30362.170519471216,14435.829432487488,0.7504915783575616,1,true],
 [898,57,1,-32028.176656961463,14821.823391079903,3.159045946109736,1,true],
];
const rows=WORLD_SEED==="ADVISOR-0126-ALDERWICK"?alderwick:WORLD_SEED==="ADVISOR-0126-KERRAN"?kerran:undefined;
assert(rows,"run this exact audit for Alderwick or Kerran");
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const getSite=(row:Row):WildernessSite=>{
 const [gx,gz,attempt]=row,id=WORLD_SEED+"/WILDERNESS/"+gx+"/"+gz+"/"+attempt;
 const site=wildernessCell(gx,gz).find(s=>s.code===id);
 assert(site&&(row[6]===0?isForgottenVault(site):isBuriedGate(site)),id);return site;
};
test("every audited generated Forgotten Vault and Buried Gate has its original identity, valid native owner, and real leaf/contact packet",()=>{
 let moved=0,stayed=0,unsupported=0,checkedTreads=0;
 for(const row of rows){
  const [gx,gz,attempt,x,z,yaw,,rejected]=row,id=WORLD_SEED+"/WILDERNESS/"+gx+"/"+gz+"/"+attempt;
  // The original Kerran Grey Vault cannot meet the certified native terrain
  // admission even without the extra road/cell/neighbor checks. Its marker
  // must not falsely promise an entrance; the cell admits its next seed candidate.
  if(id==="ADVISOR-0126-KERRAN/WILDERNESS/895/55/2"){
   const raw:WildernessSite={code:id,name:"Grey Forgotten Vault",kind:"dungeon",x,z,yaw,variant:digest(WORLD_SEED+"/"+gx+"/"+gz+"/"+attempt+"/FORM"),radiusM:24,description:"audit",
    canonicalPosition:{...sourceToLonLat(x,z),elevation:finalSurfaceAt(x,z).groundHeight}};
   assert(isForgottenVault(raw)&&rejected);
   assert.equal(sunkenStairApproach(raw),undefined);
   assert.equal(resolveDungeonStairPlacement(raw,sunkenStairApproach,finalSurfaceAt),undefined);
   assert.equal(wildernessCell(gx,gz).find(s=>s.code===id),undefined);
   assert.equal(wildernessCell(gx,gz).find(s=>s.code.endsWith("/3"))?.kind,"wild-meadow");
   unsupported++;continue;
  }
  const site=getSite(row);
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
 assert.equal(unsupported,WORLD_SEED.endsWith("KERRAN")?1:0);assert.equal(moved,rows.filter(r=>r[7]).length-unsupported);assert.equal(stayed,rows.length-moved-unsupported);assert.equal(checkedTreads,13*(rows.length-unsupported));
 console.log(JSON.stringify({seed:WORLD_SEED,actualGenerated:rows.length-unsupported,relocated:moved,untouched:stayed,unsupported,checkedTreads}));
});
test("bounded resolver refuses wet/foreign or unsupported source and never changes POI kind",()=>{
 const site=getSite(rows[0]),original=finalSurfaceAt(site.x,site.z);
 assert.equal(resolveDungeonStairPlacement(site,()=>undefined,finalSurfaceAt),undefined);
 const wet={...original,water:{...original.water,kind:"river" as const}};
 assert.equal(resolveDungeonStairPlacement(site,sunkenStairApproach,()=>wet),undefined);
 assert.equal(resolveDungeonStairPlacement(site,sunkenStairApproach,finalSurfaceAt,()=>false),undefined);
 assert.equal(resolveDungeonStairPlacement({...site,kind:"ruin"},sunkenStairApproach,finalSurfaceAt),undefined);
});
