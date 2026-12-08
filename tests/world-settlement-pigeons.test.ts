import assert from "node:assert/strict";
import {test} from "node:test";
import {tickAtLocalTime} from "../src/clock.ts";
import {cities,villages} from "../src/geography.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {featuresFor,finalSurfaceAt,tileForPosition} from "../src/world.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {pigeonsAt} from "../src/settlement-pigeons.ts";
import {compilePigeonObstacleColumns,seededPigeonFlockForVillage,worldPigeonFlockForVillage} from "../src/world-settlement-pigeons.ts";

const place=villages.find(v=>v.name==="Deep Sablewell")!;

test("fixed real village admits four pigeons with canonical static obstacle envelopes",()=>{
  const f=worldPigeonFlockForVillage(place);
  assert.ok(f);
  assert.equal(f.members.length,4);
  const plan=settlementExteriorFor(place),plot=plan.plots.find(p=>p.kind==="well")!;
  const emitted=plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(p=>p.kind==="well"&&p.code.endsWith("/"+plot.id));
  assert.ok(emitted);
  assert.equal(f.roost.featureCode,emitted.code);
  assert.equal(f.roost.origin.elevation,finalSurfaceAt(emitted.x,emitted.z).groundHeight+3.25);
  const fromCache=seededPigeonFlockForVillage(place);
  assert.deepEqual(fromCache,f);
  assert.equal(seededPigeonFlockForVillage(place),fromCache);
  const start=tickAtLocalTime(3,43200,f.roost.origin.lon);
  const observations=[0,20,45,122,80,49].map(t=>pigeonsAt(f,start+t));
  for(const i of [5,2,0,4,1,3])assert.deepEqual(pigeonsAt(fromCache!,start+[0,20,45,122,80,49][i]),observations[i]);
});

test("a village whose well was not emitted and a city do not receive placeholder birds",()=>{
  const alde= villages.find(v=>v.name==="Alderwick")!;
  assert.ok(alde);
  assert.equal(seededPigeonFlockForVillage(alde),null);
  assert.equal(seededPigeonFlockForVillage(cities[0]),null);
});

test("columns include building height and tree crown margins and exclude the chosen roof from broad phase",()=>{
  const tree={kind:"tree",code:"controlled-tree",x:0,z:0,y:2,variant:0} as const;
  const scale=sourceUnitsPerMetreAt(tree.z);
  const house={kind:"residence",code:"controlled-house",x:20*scale.x,z:0,y:10,variant:0,
    widthM:8,depthM:10,yawRad:Math.PI/2} as const;
  const roof={kind:"well",code:"chosen-roof",x:50*scale.x,z:0,y:12,variant:0} as const;
  const top=compilePigeonObstacleColumns([tree,house,roof],roof.code);
  assert.ok(top);
  assert.equal(top(4.5*scale.x,0),14,"wing buffer includes the crown edge");
  assert.equal(top(5*scale.x,0),-Infinity);
  assert.equal(top(house.x+4.8*scale.x,0),14.3);
  assert.equal(top(house.x+7*scale.x,0),-Infinity);
  assert.equal(top(roof.x,roof.z),-Infinity);
  assert.equal(compilePigeonObstacleColumns([{...tree,y:NaN}],roof.code),null);
  assert.equal(compilePigeonObstacleColumns(Array.from({length:321},(_,i)=>({...tree,code:String(i)})),roof.code),null);
});

test("the presentation's focus only looks up nearby stock and does not reroll a flock",async()=>{
  const {pigeonFlockInView,pigeonVillageNear}=await import("../src/pigeon-focus.ts");
  const {lonLatToSource,enuToPosition}=await import("../src/planet.ts");
  const f=seededPigeonFlockForVillage(place)!;
  const {x,z}=lonLatToSource(f.roost.origin.lon,f.roost.origin.lat);
  const away=enuToPosition({east:200,north:0,up:0},f.roost.origin),a=lonLatToSource(away.lon,away.lat);
  assert.equal(pigeonVillageNear(x,z),place.code);
  assert.equal(pigeonFlockInView(f,x,z,4),f);
  assert.equal(pigeonFlockInView(f,x,z,20),f);
  assert.equal(pigeonFlockInView(f,x,z,38),null);
  assert.equal(pigeonFlockInView(f,a.x,a.z,4),null);
  assert.equal(pigeonFlockInView(f,x,z,4),f);
});
