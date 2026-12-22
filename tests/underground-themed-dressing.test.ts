import assert from "node:assert/strict";
import {test} from "node:test";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
import {planCaveInterior} from "../src/cave-room-plan.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {planMineInterior} from "../src/mine-route-plan.ts";
import {buildMineShell,readStockMineTimber} from "../src/mine-shell-geometry.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "../src/medieval-world-prop-recipes.ts";
import {planUndergroundThemedDressing,UNDERGROUND_DRESSING_ZONE_LIMIT,type UndergroundDressingInput} from "../src/underground-themed-dressing.ts";

const MOUTH:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"CANONICAL-FIXTURE/WILDERNESS/2/4/6",
  outsideSurfaceKey:"CANONICAL-FIXTURE/PATCH",widthM:3.1,approachDepthM:2,thresholdHeightM:60};
function fixture(){
  const seed=Array.from({length:32},(_,i)=>"THEMED-"+i).find(s=>planCaveInterior(s,MOUTH)?.shape==="branched-hall")!;
  assert.ok(seed);
  const plan=planCaveInterior(seed,MOUTH)!;
  const room=plan.rooms.find(q=>q.role==="hall")!;
  const active=plan.rooms.map(q=>q.id),shell=buildCaveShell(plan,active)!;
  const native={kind:"installed-underground-section" as const,interiorId:MOUTH.interiorId,outsideSurfaceKey:MOUTH.outsideSurfaceKey,
    sectionId:room.id,serial:19,ground:shell.ground};
  const keepouts={interiorId:native.interiorId,sectionId:room.id,serial:19,complete:true,rects:[]} as const;
  const input:UndergroundDressingInput={seed,kind:"cave",mouth:MOUTH,native,keepouts};
  return {input,plan,room,shell};
}
test("authored cave hall uses exact installed floor, stable section IDs and natural-only models",()=>{
  const {input,plan,room,shell}=fixture();
  const poses=planUndergroundThemedDressing(input);
  assert.ok(poses.length>0&&poses.length<=UNDERGROUND_DRESSING_ZONE_LIMIT);
  assert.deepEqual(poses,planUndergroundThemedDressing({...input,native:{...input.native,serial:25},keepouts:{...input.keepouts,serial:25}}));
  assert.equal(new Set(poses.map(p=>p.id)).size,poses.length);
  for(const p of poses){
    assert.equal(p.sectionId,room.id);assert.ok(p.z>=6);
    assert.equal(MEDIEVAL_WORLD_PROP_RECIPES[p.model].theme,"cave-natural");
    const m=shell.ground(p.x,p.z,plan.interiorId);
    assert.ok(m);assert.equal(m.owner,p.sectionId);assert.equal(m.heightM,p.floorYM);
  }
});
test("same-serial rails, lights, stairs and path exclusions clear rim footprints without synthetic owner or stale contact fallback",()=>{
  const {input}=fixture(),poses=planUndergroundThemedDressing(input),p=poses[0];assert.ok(p);
  const clears=["rail","stair","light","walking-lane"] as const;
  for(const kind of clears){
    const plan=planUndergroundThemedDressing({...input,keepouts:{...input.keepouts,rects:[{kind,x0:p.x-.18,x1:p.x+.18,z0:p.z-.18,z1:p.z+.18}]}});
    assert.ok(!plan.some(q=>q.id===p.id));
    for(const q of plan)assert.ok(Math.abs(q.x-p.x)>.65||Math.abs(q.z-p.z)>.65);
  }
  assert.deepEqual(planUndergroundThemedDressing({...input,keepouts:{...input.keepouts,serial:input.native.serial-1}}),[]);
  assert.deepEqual(planUndergroundThemedDressing({...input,keepouts:{...input.keepouts,complete:false}}),[]);
  for(const ground of [()=>undefined,()=>({owner:"unknown",heightM:-3,slope:0}),
    ()=>({owner:input.native.sectionId,heightM:-3,slope:.86}),()=>({owner:input.native.sectionId,heightM:10,slope:0})]){
    assert.deepEqual(planUndergroundThemedDressing({...input,native:{...input.native,ground}}),[]);
  }
  const sectionId=input.native.sectionId+"/unowned-anchor";
  assert.deepEqual(planUndergroundThemedDressing({...input,native:{...input.native,sectionId},keepouts:{...input.keepouts,sectionId}}),[]);
});
test("worked mine uses its own active work zone and declines flat-only art on the unaltered grade",()=>{
  const seed="WORK-MINE",plan=planMineInterior(seed,MOUTH)!;
  const shell=buildMineShell(plan,plan.shell.rooms.map(p=>p.id))!;
  const timber=readStockMineTimber(shell)!;
  assert.equal(timber.length,plan.braces.length*3);
  const make=(sectionId:string):UndergroundDressingInput=>({seed,kind:"mine",mouth:MOUTH,
    native:{kind:"installed-underground-section",interiorId:MOUTH.interiorId,outsideSurfaceKey:MOUTH.outsideSurfaceKey,
      sectionId,serial:19,ground:shell.ground},
    keepouts:{interiorId:MOUTH.interiorId,sectionId,serial:19,complete:true,
      rects:timber.map(q=>({kind:"structure",x0:q.x0,x1:q.x1,z0:q.z0,z1:q.z1}))}});
  const work=planUndergroundThemedDressing(make(plan.workChamber));
  assert.ok(work.length>0&&work.length<=UNDERGROUND_DRESSING_ZONE_LIMIT);
  for(const p of work){
    assert.equal(p.model,"mine-tailings");assert.equal(p.theme,"mine-worked");
    const contact=shell.ground(p.x,p.z,MOUTH.interiorId);
    assert.equal(contact?.owner,plan.workChamber);assert.equal(contact?.heightM,p.floorYM);assert.equal(contact?.slope,.18);
  }
  assert.deepEqual(planUndergroundThemedDressing(make(plan.shell.entranceId)),[]);
  assert.deepEqual(planUndergroundThemedDressing(make(plan.entryChamber)),[]);
  assert.deepEqual(planUndergroundThemedDressing(make(plan.tunnelSections[0])),[]);
});
