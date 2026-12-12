import assert from "node:assert/strict";
import {test} from "node:test";
import {tickAtLocalTime} from "../src/clock.ts";
import {buffaloStatesAt,resolveBuffaloHerd,type BuffaloByre,type BuffaloSite,type BuffaloWallowAssignment} from "../src/domestic-buffalo.ts";
import {villages} from "../src/geography.ts";
import {enuToPosition,greatCircleDistance,positionToEnu,type LonLat} from "../src/planet.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";

const place=villages.find(p=>p.name==="Deep Sablewell")!,owner=settlementExteriorFor(place).plots.find(p=>p.service==="farmstead")!.ownerId!;
const origin={...place.canonicalPosition,elevation:12},at=(east:number,north:number)=>enuToPosition({east,north,up:0},origin);
const wallowId=`${place.code}/CONTROLLED-TEST/WALLOW`,byre:BuffaloByre={id:`${place.code}/CONTROLLED-TEST/BYRE`,
  placeCode:place.code,ownerId:owner,wallowId,capacity:3};
const wallow:BuffaloWallowAssignment={id:wallowId,placeCode:place.code,ownerId:owner,byreId:byre.id,
  lanes:[-4,0,4].map(east=>({home:at(east,0),end:at(east,8)}))};
function site(p:LonLat):BuffaloSite{
  const north=positionToEnu({...p,elevation:12},origin).north,depthM=Math.max(0,(north-4)*.1);
  return {terrain:"grassland",clear:true,gradient:.1,groundM:12-depthM,
    water:depthM>1e-5?{wallowId,surfaceM:12}:null};
}

test("three owned buffalo use separate legal corridors and take seed-timed turns in shallow water",()=>{
  const herd=resolveBuffaloHerd(byre,wallow,site);
  assert.ok(herd);
  assert.deepEqual(resolveBuffaloHerd({...byre},wallow,site),herd);
  assert.equal(herd.ownerId,owner);
  assert.equal(new Set(herd.members.map(m=>m.code)).size,3);
  const tick=(day:number,second:number)=>tickAtLocalTime(day,second,origin.lon);
  assert.ok(buffaloStatesAt(herd,tick(4,3*3600)).every(m=>m.action==="rest"));
  const expected=Object.fromEntries(herd.members.map(m=>[m.code,new Set<string>()]));
  let firstWallow=-1;
  for(let k=0;k<650;k++){
    const snapshot=buffaloStatesAt(herd,tick(4,12*3600+k));
    assert.ok(snapshot.filter(m=>m.action==="wallow").length<=1);
    snapshot.forEach(m=>{
      expected[m.code].add(m.action);
      if(m.action==="wallow"){
        assert.ok(m.depthM>.39&&m.depthM<.41);
        if(firstWallow<0)firstWallow=k;
      }
    });
    for(const [i,a] of snapshot.entries())for(const b of snapshot.slice(i+1))
      assert.ok(greatCircleDistance(a.position,b.position)>3.9);
  }
  for(const m of herd.members)assert.deepEqual(expected[m.code],new Set(["graze","walk","wade","wallow"]));
  assert.ok(firstWallow>=0);
  const frozen=buffaloStatesAt(herd,tick(4,12*3600+firstWallow));
  const next=buffaloStatesAt(herd,tick(4,13*3600));
  assert.deepEqual(next.map(m=>m.position),herd.members.map(m=>m.steps[0].position));
  assert.deepEqual(buffaloStatesAt(herd,tick(4,12*3600+firstWallow)),frozen);
  assert.throws(()=>buffaloStatesAt(herd,-1),RangeError);
});

test("missing ownership, undersized group or crossed corridors fail closed",()=>{
  assert.equal(resolveBuffaloHerd(null,wallow,site),null);
  assert.equal(resolveBuffaloHerd({...byre,ownerId:"other"},wallow,site),null);
  assert.equal(resolveBuffaloHerd({...byre,capacity:2},wallow,site),null);
  assert.equal(resolveBuffaloHerd(byre,{...wallow,lanes:wallow.lanes.slice(0,2)},site),null);
  const lanes=[{home:at(-4,0),end:at(4,8)},wallow.lanes[1],{home:at(4,0),end:at(-4,8)}];
  assert.equal(resolveBuffaloHerd(byre,{...wallow,lanes},site),null);
});

test("deep or foreign water, a steep bank, a road or an absent wallow rejects the herd",()=>{
  for(const change of [
    (s:BuffaloSite)=>s.water?{...s,water:{...s.water,surfaceM:13}}:s,
    (s:BuffaloSite)=>s.water?{...s,water:{...s.water,wallowId:"another"}}:s,
    (s:BuffaloSite)=>s.water?{...s,gradient:.3}:s,
    (s:BuffaloSite)=>({...s,water:null}),
  ])assert.equal(resolveBuffaloHerd(byre,wallow,p=>change(site(p))),null);
  assert.equal(resolveBuffaloHerd(byre,wallow,p=>{
    const n=positionToEnu({...p,elevation:12},origin).north;
    return {...site(p),clear:n<1.5||n>2.5};
  }),null);
});
