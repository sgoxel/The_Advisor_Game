import assert from "node:assert/strict";
import {test} from "node:test";
import {CHIMNEY_SMOKE_LIMITS,chimneyMouthsInView,chimneyPuff,residentialChimneyMouth} from "../src/chimney-smoke.ts";
import {villages} from "../src/geography.ts";
import {buildPropForTest,buildTile} from "../src/geometry.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {sourceToLonLat,wrapSourceX} from "../src/planet.ts";
import {settlementHomeFor} from "../src/settlement-exterior.ts";
import {featuresFor,resolvedSettlementHomeDoorFor,tileForPosition} from "../src/world.ts";

test("a fixed resolved home emits an exact mouth at the top of its rendered chimney only at close detail",()=>{
  const place=villages.find(p=>p.name==="Alderwick")!,plot=settlementHomeFor(place,37);
  const door=resolvedSettlementHomeDoorFor(place,37)!;
  assert.ok(door);
  const tiles=[door,...plot.candidates].map(x=>tileForPosition(x.x,x.z));
  const tile=tiles.find(t=>featuresFor(t).some(f=>f.code.endsWith("/"+plot.id)))!;
  const house=featuresFor(tile).find(f=>f.code.endsWith("/"+plot.id))!;
  assert.ok(house?.widthM&&house.depthM);
  const mouth=residentialChimneyMouth(house,tile.size)!;
  assert.ok(mouth);
  const u=sourceUnitsPerMetreAt(house.z);
  const geo=buildPropForTest(house,2).detail.positions;
  const top=Math.max(...Array.from(geo).filter((_,i)=>i%3===1));
  assert.ok(Math.abs(house.y+top-mouth.elevation)<1e-5);
  const verts=Array.from({length:geo.length/3},(_,i)=>[geo[i*3],geo[i*3+1],geo[i*3+2]])
    .filter(p=>Math.abs(p[1]-top)<1e-6);
  const mid=(j:number)=>(Math.max(...verts.map(p=>p[j]))+Math.min(...verts.map(p=>p[j])))/2;
  assert.ok(Math.abs(wrapSourceX(mouth.x-house.x)/u.x-mid(0))<1e-5);
  assert.ok(Math.abs((mouth.z-house.z)/u.z-mid(2))<1e-5);
  assert.ok(buildTile(tile).chimneyMouths?.some(a=>a.code===mouth.code));
  assert.equal(residentialChimneyMouth(house,16),null);
  assert.equal(residentialChimneyMouth({...house,kind:"tree"},2),null);
  console.log("CHIMNEY_FIXTURE "+JSON.stringify({code:mouth.code,position:sourceToLonLat(mouth.x,mouth.z)}));
});

test("visible smoke is close-only, deduplicated, bounded, and deterministic by phase",()=>{
  const home={x:0,z:0,elevation:6,code:"sample"};
  const dozens=Array.from({length:30},(_,i)=>({...home,code:String(i)}));
  assert.equal(chimneyMouthsInView([...dozens,home,home],0,0,2.75).length,CHIMNEY_SMOKE_LIMITS.chimneys);
  assert.deepEqual(chimneyMouthsInView([home,home],0,0,2.75),[home]);
  assert.deepEqual(chimneyMouthsInView([home],0,0,12.742),[home],"nearest normal menu preset");
  assert.deepEqual(chimneyMouthsInView(dozens,0,0,13),[]);
  assert.deepEqual(chimneyMouthsInView(dozens,6,0,2.75),[]);
  assert.deepEqual(chimneyPuff("sample",1,4),chimneyPuff("sample",1,4));
  assert.notDeepEqual(chimneyPuff("sample",1,4),chimneyPuff("sample",1,7));
  assert.ok(Array.from({length:56},(_,i)=>chimneyPuff("sample",1,i/10))
    .every(p=>p.height>0&&p.height<1.72&&p.opacity>=0&&p.opacity<.28));
});
