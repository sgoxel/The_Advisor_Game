import assert from "node:assert/strict";
import { test } from "node:test";
import { tickAtLocalTime } from "../src/clock.ts";
import { horseHerdsFor, horseSiteAt, horseStateAt, horsesForPaddock, registeredHorsePaddocks, type HorseStable } from "../src/domestic-horses.ts";
import { villages } from "../src/geography.ts";
import { greatCircleDistance, lonLatToSource } from "../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";
import { resolvedHorsePaddocksFor } from "../src/world.ts";

function fixture() {
  const place = villages.find(p=>p.name==="Deep Sablewell")!, plan = settlementExteriorFor(place),
    paddock = resolvedHorsePaddocksFor(place).find(p=>p.id.endsWith("/PLOT/FIELD/0"))!,
    field = plan.plots.find(p=>p.id===paddock.id), farm = plan.plots.find(p=>p.service==="farmstead");
  assert.equal(field?.fieldForm,"paddock");
  assert.equal(paddock.widthM,field.widthM);
  assert.equal(paddock.depthM,field.depthM);
  assert.ok(paddock.widthM > 20 && paddock.depthM > 18 && farm?.ownerId);
  assert.deepEqual([paddock.farmsteadId,paddock.ownerId],[farm.id,farm.ownerId]);
  const stable:HorseStable = {id:`${place.code}/CONTROLLED-TEST/STABLE`,placeCode:place.code,
    ownerId:farm.ownerId,farmsteadId:farm.id,paddockId:paddock.id,stalls:4,horses:3};
  const groundWithWater = (x:number,z:number)=>({...horseSiteAt(paddock,x,z),waterM:64});
  return {place,paddock,stable,groundWithWater};
}

test("three fixture-owned horses occupy a genuinely resolved SEED paddock on legal ground",()=>{
  const {paddock:p,stable,groundWithWater}=fixture(), herd=horsesForPaddock(p,stable,groundWithWater);
  assert.ok(herd);
  assert.equal(herd.members.length,3);
  assert.equal(herd.waterDistanceM,64);
  assert.deepEqual([herd.ownerId,herd.stableId,herd.paddockId],[stable.ownerId,stable.id,p.id]);
  assert.equal(new Set(herd.members.map(h=>h.code)).size,3);
  const scale=sourceUnitsPerMetreAt(p.centre.z), c=Math.cos(p.yawRad),s=Math.sin(p.yawRad);
  for(const [i,h] of herd.members.entries()){
    const {x,z}=lonLatToSource(h.position.lon,h.position.lat), dx=(x-p.centre.x)/scale.x,dz=(z-p.centre.z)/scale.z;
    assert.ok(Math.abs(dx*c-dz*s)<p.widthM/2-1.79 && Math.abs(dx*s+dz*c)<p.depthM/2-1.79);
    const site=horseSiteAt(p,x,z);
    assert.ok(site.clear && Math.abs(site.elevation-h.position.elevation)<.001);
    for(const other of herd.members.slice(i+1))assert.ok(greatCircleDistance(h.position,other.position)>=3.35);
    const tick=(second:number)=>tickAtLocalTime(3,second,h.position.lon);
    assert.equal(horseStateAt(h,tick(3*3600)).action,"rest");
    const times=Array.from({length:10},(_,k)=>tick(9*3600+k*60));
    const morning=times.map(t=>horseStateAt(h,t));
    assert.ok(morning.some(s=>s.action==="graze"));
    assert.deepEqual(times.reverse().map(t=>horseStateAt(h,t)).reverse(),morning);
  }
  assert.deepEqual(horsesForPaddock(p,{...stable},groundWithWater),herd);
});

test("no stable, an unrelated registration or an overbooked stable admits no horses",()=>{
  const {place,paddock:p,stable,groundWithWater}=fixture();
  assert.deepEqual(horseHerdsFor(place),[],"a field, farmstead, or trough cannot invent a stable");
  assert.equal(horsesForPaddock(p,null,groundWithWater),null);
  for(const change of [{paddockId:"different"},{ownerId:""},{placeCode:"different"},
    {horses:0},{horses:5},{horses:6,stalls:6},{stalls:2}]){
    assert.equal(horsesForPaddock(p,{...stable,...change},groundWithWater),null);
  }
});

test("borrowed stable registrations fail before access queries and duplicate stable IDs cannot create stock",()=>{
  const {place,paddock:p,stable}=fixture();
  const mustNotQuery=()=>{throw new Error("ownership must be checked before land or water");};
  for(const mismatched of [
    {...stable,ownerId:stable.ownerId.replace(/\/3$/,"/4")},
    {...stable,farmsteadId:stable.farmsteadId+"/BORROWED"},
    {...stable,paddockId:stable.paddockId+"/OTHER"},
  ]) assert.equal(horsesForPaddock(p,mismatched,mustNotQuery),null);
  assert.equal(horsesForPaddock({...p,farmsteadId:""},stable,mustNotQuery),null);
  const pads=resolvedHorsePaddocksFor(place).filter(pad=>pad.farmsteadId===p.farmsteadId);
  assert.ok(pads.length>1,"use more than one real paddock at the same fixed farm");
  assert.equal(registeredHorsePaddocks(pads,id=>id===p.id?stable:null).length,1);
  const duplicate=(id:string)=>({...stable,paddockId:id});
  assert.deepEqual(registeredHorsePaddocks(pads,duplicate),[]);
  assert.deepEqual(registeredHorsePaddocks([...pads].reverse(),duplicate),[]);
  // A forged association cannot poison the uniquely lawful registration.
  assert.equal(registeredHorsePaddocks(pads,id=>id===p.id?stable:{...duplicate(id),farmsteadId:"false"}).length,1);
});

test("the genuine dry space, wet ground, reserved surface or steep ground does not stand in for a legal paddock",()=>{
  const {paddock:p,stable,groundWithWater}=fixture();
  assert.ok(horseSiteAt(p,p.centre.x,p.centre.z).waterM>200);
  assert.equal(horsesForPaddock(p,stable),null,"the fixture stable alone cannot replace a real water source");
  assert.equal(horsesForPaddock(p,stable,(x,z)=>({...groundWithWater(x,z),waterM:200.01})),null);
  assert.ok(horsesForPaddock(p,stable,(x,z)=>({...groundWithWater(x,z),waterM:200})));
  for(const bad of [{clear:false},{terrain:"tundra" as const},{gradient:Math.tan(16*Math.PI/180)}]){
    assert.equal(horsesForPaddock(p,stable,(x,z)=>({...groundWithWater(x,z),...bad})),null);
  }
  assert.equal(horsesForPaddock({...p,widthM:4,depthM:4},stable,groundWithWater),null,
    "one lawful slot cannot replace the three assigned horses");
});
