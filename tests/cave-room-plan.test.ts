import test from "node:test";
import assert from "node:assert/strict";
import {planCaveInterior,nearbyCaveSections,type CaveInteriorPlan} from "../src/cave-room-plan.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"Alderwick/Cliff/36/ENTRANCE",
  outsideSurfaceKey:"Alderwick/Cliff/36/dry-mouth",widthM:3.3,approachDepthM:2,thresholdHeightM:25};

test("fixed two seeds produce one S route and one connected branched hall; origin and grades stay safe",()=>{
  const candidates=["CAVE-A","CAVE-B"].map(seed=>({
    seed,plan:planCaveInterior(seed,mouth) as CaveInteriorPlan
  }));
  assert.deepEqual(new Set(candidates.map(c=>c.plan.shape)),new Set(["branched-hall","s-corridor"]));
  for(const {seed,plan} of candidates){
    assert.deepEqual(planCaveInterior(seed,mouth),plan);
    assert.deepEqual(plan.rooms[0].point,[0,0,0]);
    assert.ok(plan.rooms.slice(1).every(room=>room.point[2]<0&&room.clearanceM>=2.15));
    assert.ok(plan.links.every(link=>Math.abs(link.grade)<.29&&link.widthM>=1.65));
    assert.equal(plan.links.length,plan.rooms.length-1);
    const seen=new Set([plan.entranceId]);
    while(seen.size<plan.rooms.length){
      const old=seen.size;
      for(const edge of plan.links){if(seen.has(edge.from))seen.add(edge.to);if(seen.has(edge.to))seen.add(edge.from);}
      assert.ok(seen.size>old,"every cavity reachable from the one mouth");
    }
    if(plan.shape==="branched-hall"){
      assert.ok(plan.rooms.some(room=>room.role==="hall"&&room.radiusM>=3.8));
      assert.equal(plan.rooms.filter(room=>room.role==="pocket").length,2);
    }else{
      assert.ok(plan.rooms[2].point[0]*plan.rooms[3].point[0]<0,"corridor bends cross the mouth axis");
      assert.equal(plan.rooms.some(room=>room.role==="hall"),false);
    }
  }
});

test("only entry and adjacent sections are selected, with the exit retained from the hall",()=>{
  const plan=["CAVE-A","CAVE-B"].map(s=>planCaveInterior(s,mouth)!).find(p=>p.shape==="branched-hall")!;
  assert.deepEqual(nearbyCaveSections(plan,plan.entranceId),plan.rooms.slice(0,2).map(r=>r.id));
  const hall=plan.rooms.find(r=>r.role==="hall")!;
  const far=nearbyCaveSections(plan,hall.id);
  assert.ok(far.includes(plan.entranceId)&&far.includes(hall.id));
  assert.ok(far.length<plan.rooms.length);
  assert.deepEqual(nearbyCaveSections(plan,"another cave"),[]);
});

test("fixed canonical Alderwick entrance identities do not collapse to one cave topology",()=>{
  const seed="ADVISOR-0126-ALDERWICK";
  const floor=(coord:string)=>planCaveInterior(seed,{...mouth,interiorId:seed+"/COUNTRYSIDE/"+coord+"/0/ENTRANCE"})!;
  const s=floor("-193/84"),hall=floor("-193/44");
  assert.equal(s.shape,"s-corridor");
  assert.equal(hall.shape,"branched-hall");
  assert.ok(hall.rooms.some(r=>r.role==="hall"&&r.radiusM>=3.8));
  assert.equal(hall.rooms.filter(r=>r.role==="pocket").length,2);
  assert.deepEqual(floor("-193/44"),hall);
});
