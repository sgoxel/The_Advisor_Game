import assert from "node:assert/strict";
import test from "node:test";
import {localDayIndex,tickAtLocalTime} from "../src/clock.ts";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "../src/config.ts";
import {CANONICAL_PLANET_RADIUS as R,greatCircleDistance,type LonLat} from "../src/planet.ts";
import {resolveWildFrogChorus,wildFrogsAt,type FrogBankSample} from "../src/wild-frog-chorus.ts";
import {wildFrogModel} from "../src/wild-frog-model.ts";

const anchor={shore:{lon:.3,lat:0},waterCode:"controlled-bank",towardWater:0};
const dry:FrogBankSample={terrain:"grassland",grade:.03,elevation:3.1,unreserved:true,walkable:true,water:null};
const wet:FrogBankSample={terrain:"lake",grade:0,elevation:2.9,unreserved:true,walkable:false,
  water:{kind:"lake",code:anchor.waterCode,depthM:.3}};
const known=(p:LonLat)=>p.lat*R>1?wet:dry;
const resolve=(sample=known,seed=WORLD_SEED)=>resolveWildFrogChorus(anchor,seed,WORLD_FOUNDATION_VERSION,sample);
const day=localDayIndex(86400,anchor.shore.lon)-localDayIndex(0,anchor.shore.lon)+1,
  tick=(s:number)=>tickAtLocalTime(day,s,anchor.shore.lon);

test("stable bank chorus has separate dry lanes and swims nowhere in the first slice",()=>{
  const chorus=resolve()!;
  assert.ok(chorus && chorus.members.length>=2 && chorus.members.length<=4);
  assert.deepEqual(resolve(),chorus);
  assert.notEqual(resolve(known,"test-alternate")?.code,chorus.code);
  let maxLift=0,maxDistance=0;
  const actions=new Set();
  for(let s=0;s<90;s++){
    const members=wildFrogsAt(chorus,tick(s));
    for(const [i,a] of members.entries()){
      assert.equal(known(a.position).water,null);
      for(const b of members.slice(i+1)) assert.ok(greatCircleDistance(a.position,b.position)>1.09);
      maxLift=Math.max(maxLift,a.liftM);
      maxDistance=Math.max(maxDistance,greatCircleDistance(a.position,chorus.members[i].bank));
      actions.add(a.action);
    }
  }
  assert.ok(Math.abs(maxDistance-1.2)<1e-5);
  assert.ok(Math.abs(maxLift-.13)<1e-5);
  assert.deepEqual([...actions].sort(),["bask","croak","hop"]);
});

test("cold dry sites, salt water, roads and small impassable steps fail closed",()=>{
  for(const terrain of ["tundra","desert"] as const)
    assert.equal(resolve(p=>p.lat*R>1?wet:{...dry,terrain}),null);
  assert.equal(resolve(()=>dry),null);
  assert.equal(resolve(p=>p.lat*R>1?{...wet,water:{...wet.water!,kind:"ocean"}}:dry),null);
  assert.equal(resolve(p=>p.lat*R>1?wet:{...dry,grade:.28}),null);
  assert.equal(resolve(p=>p.lat*R>1?wet:p.lat*R<-.5?{...dry,unreserved:false}:dry),null);
  assert.equal(resolve(p=>p.lat*R>1?wet:p.lat*R<-.5?{...dry,elevation:3.25}:dry),null);
});

test("offscreen time, arbitrary lookup order and day rollover preserve frog state",()=>{
  const first=resolve()!,second=resolve()!;
  const expected=[9,26,58,155,730].map(s=>wildFrogsAt(first,tick(s)));
  [4,1,3,0,2].forEach(i=>assert.deepEqual(wildFrogsAt(second,tick([9,26,58,155,730][i])),expected[i]));
  assert.deepEqual(wildFrogsAt(second,tick(86399)),wildFrogsAt(second,tick(86400)));
});

test("authored frog poses are grounded and both mesh tiers keep metric scale",()=>{
  for(const pose of ["bask","hop","croak"] as const) {
    const near=wildFrogModel("hero",pose),far=wildFrogModel("close",pose);
    assert.ok(near.triangles>far.triangles && near.triangles<=900 && far.triangles<=450);
    for(const m of [near,far]) {
      const heights=Array.from(m.positions).filter((_,i)=>i%3===1);
      assert.ok(Math.min(...heights)>=-1e-6 && Math.min(...heights)<.006);
      assert.ok(Math.max(...heights)>.085 && Math.max(...heights)<.12);
      assert.equal(m.colors.length,m.triangles*12);
    }
  }
});

test("forward and return use opposite bearings at the same hop apex",()=>{
  const c=resolve()!, frames=Array.from({length:90},(_,s)=>wildFrogsAt(c,tick(s))[0]);
  const apex=frames.filter(s=>Math.abs(s.liftM-.13)<1e-9);
  assert.equal(apex.length,2);
  assert.deepEqual(apex[0].position,apex[1].position);
  assert.equal(Math.abs(apex[0].bearing-apex[1].bearing),Math.PI);
});
