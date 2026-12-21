import test from "node:test";
import assert from "node:assert/strict";
import {wildernessCell} from "../src/wilderness.ts";
import {finalSurfaceAt} from "../src/world.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {isSunkenStair,sunkenStairApproach} from "../src/sunken-stair-approach.ts";

const fixture=(x:number,z:number,id:number)=>{
 const site=wildernessCell(x,z).find(s=>s.code.endsWith("/"+id));
 assert(site);
 return site;
};
test("two existing Sunken Stair mouths have a bounded real-owner descent and stable tread identities",()=>{
 const sites=[fixture(828,31,1),fixture(830,31,2)];
 const plans=sites.map(s=>{
   assert.equal(s.kind,"dungeon");
   const p=sunkenStairApproach(s);
   assert(p,"stair must lie in a single certified owner");
   const repeated=sunkenStairApproach(s)!;
   assert.equal(p.interiorId,s.code);
   assert.deepEqual(p.anchor,repeated.anchor);
   assert.deepEqual(p.treads,repeated.treads);
   assert.equal(p.treads.length,10);
   let height=0,end=0;
   for(const step of p.treads){
     assert.equal(step.startM,end);
     assert.ok(step.endM>step.startM&&height>step.heightM);
     assert.ok(height-step.heightM<INSPECTION_BODY.maxStepM);
     height=step.heightM;
     end=step.endM;
   }
   assert.equal(p.landing.startM,end);
   assert.equal(p.landing.heightM,height);
   assert.ok(Math.abs(p.landing.heightM+1.8)<1e-8);
   const p0=p.point(0,-2);
   const ground=finalSurfaceAt(p0.x,p0.z);
   assert.ok(ground.walkable&&ground.water.kind==="none");
   return p;
 });
 assert.notEqual(plans[0].interiorId,plans[1].interiorId);
 assert.notEqual(plans[0].ownerKey,plans[1].ownerKey);
});
test("other dungeon archetypes and missing or shifted owners do not use the Sunken Stair recipe",()=>{
 const other=fixture(833,31,1),target=fixture(828,31,1);
 assert.equal(other.kind,"dungeon");
 assert.equal(isSunkenStair(other),false);
 assert.equal(sunkenStairApproach(other),undefined);
 // Force only the archetype for a negative fixture: its real ground position crosses the owner seam.
 assert.equal(sunkenStairApproach({...other,variant:target.variant}),undefined);
 assert.equal(sunkenStairApproach({...target,x:NaN}),undefined);
 assert.equal(sunkenStairApproach({...target,kind:"ruin"}),undefined);
});
import {planSunkenStairInterior,sunkenStairFloor} from "../src/sunken-stair-plan.ts";
import {nearbyCaveSections} from "../src/cave-room-plan.ts";
test("both real mouths choose independent large, connected profiles with the exit pinned",()=>{
 const seed="ADVISOR-0126-ALDERWICK";
 const build=(site:ReturnType<typeof fixture>)=>{
   const approach=sunkenStairApproach(site)!;
   const p=planSunkenStairInterior(seed,approach)!;
   assert.deepEqual(p,planSunkenStairInterior(seed,approach));
   assert.equal(p.shape,"branched-hall");
   assert.equal(p.rooms.filter(r=>r.role==="pocket").length,2);
   const hall=p.rooms.find(r=>r.role==="hall")!;
   assert.ok(hall.radiusM>=4.4);
   assert.deepEqual(nearbyCaveSections(p,p.entranceId),[p.entranceId,p.rooms[1].id]);
   assert.ok(nearbyCaveSections(p,hall.id).includes(p.entranceId));
   const visited=new Set([p.entranceId]);
   for(let i=0;i<p.rooms.length;i++)for(const l of p.links){
     if(visited.has(l.from))visited.add(l.to);
     if(visited.has(l.to))visited.add(l.from);
   }
   assert.equal(visited.size,p.rooms.length);
   assert.equal(sunkenStairFloor(5),approach.landing.heightM);
   assert.ok(sunkenStairFloor(29)! < approach.landing.heightM);
   return p;
 };
 const a=build(fixture(828,31,1)),b=build(fixture(830,31,2));
 assert.notDeepEqual(a.rooms.map(r=>r.point),b.rooms.map(r=>r.point));
});
