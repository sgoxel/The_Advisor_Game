import assert from "node:assert/strict";
import {test} from "node:test";
import {tickAtLocalTime} from "../src/clock.ts";
import {greatCircleDistance,positionToEnu,type CanonicalPosition} from "../src/planet.ts";
import {pigeonsAt,resolvePigeonFlock,type PigeonRoost} from "../src/settlement-pigeons.ts";

const origin={lon:.33,lat:.42,elevation:13.25};
const roost:PigeonRoost={placeCode:"controlled-settlement",featureCode:"controlled-well",origin,widthM:3,depthM:3,yawRad:.4};
function roofOrGround(p:CanonicalPosition){
  const {east,north}=positionToEnu({...p,elevation:origin.elevation},origin),
    c=Math.cos(roost.yawRad),s=Math.sin(roost.yawRad);
  return Math.abs(east*c+north*s)<=1.5&&Math.abs(east*s-north*c)<=1.5?origin.elevation:10;
}
const tick=(s:number)=>tickAtLocalTime(4,s,origin.lon);

test("a fitted roost supports a small fixed flock with separated flight sectors",()=>{
  const flock=resolvePigeonFlock(roost,roofOrGround);
  assert.ok(flock && flock.members.length>=3 && flock.members.length<=4);
  const moves=new Set<string>();
  let peak=0,maxRange=0;
  for(let i=0;i<150;i++){
    const states=pigeonsAt(flock,tick(12*3600+i));
    for(const [n,bird] of states.entries()){
      moves.add(bird.action);
      const clearance=bird.position.elevation-roofOrGround(bird.position);
      assert.ok(clearance>=-1e-6);
      if(bird.action==="perch")assert.equal(clearance,0);
      peak=Math.max(peak,bird.position.elevation-origin.elevation);
      for(const other of states.slice(n+1))assert.ok(greatCircleDistance(bird.position,other.position)>1.10);
      maxRange=Math.max(maxRange,greatCircleDistance(bird.position,origin));
    }
  }
  assert.ok(peak>=2.6 && peak<=3.31);
  assert.ok(maxRange>5.5 && maxRange<6.6);
  assert.deepEqual([...moves].sort(),["fly","land","perch","takeoff"]);
});

test("roof without known support, blocked air, or an undersized roof cannot place a flock",()=>{
  assert.equal(resolvePigeonFlock({...roost,widthM:1.2},roofOrGround),null);
  assert.equal(resolvePigeonFlock(roost,()=>null),null);
  assert.equal(resolvePigeonFlock(roost,()=>origin.elevation-.3),null);
  assert.equal(resolvePigeonFlock(roost,p=>greatCircleDistance(origin,p)>1.2?origin.elevation+4:roofOrGround(p)),null);
});

test("look-away, changed lookup order and dawn/dusk keep stable identities and positions",()=>{
  const first=resolvePigeonFlock(roost,roofOrGround)!,second=resolvePigeonFlock({...roost},roofOrGround)!;
  assert.deepEqual(first,second);
  const keys=[25199,25200,43224,43312,64799,64800,86399,86400];
  const states=keys.map(t=>pigeonsAt(first,tick(t)));
  for(const i of [6,3,1,5,2,0,4,7])assert.deepEqual(pigeonsAt(second,tick(keys[i])),states[i]);
  for(const i of [0,1,4,5,6,7])assert.deepEqual(states[i],states[0]);
  assert.notEqual(resolvePigeonFlock({...roost,placeCode:"other-settlement"},roofOrGround)?.code,first.code);
});
