import assert from "node:assert/strict";
import test from "node:test";
import {nearbyWilderness} from "../src/wilderness.ts";
import {planMineInterior,mineSectionZone,nearbyMineSections} from "../src/mine-route-plan.ts";
import {buildMineShell} from "../src/mine-shell-geometry.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
const seed="ADVISOR-0126-ALDERWICK";
function fixture(id:string,x:number,z:number):CaveMouthFootprint{
 const s=nearbyWilderness(x,z,2,8).find(p=>p.code===seed+"/COUNTRYSIDE/"+id+"/0/ENTRANCE");
 assert.ok(s?.kind==="mine","fixture must resolve to current canonical mine");
 return {kind:"installed-surface-mouth",interiorId:s.code,outsideSurfaceKey:"fixed dry approach",
   widthM:3.3,approachDepthM:2,thresholdHeightM:s.canonicalPosition.elevation};
}
const primary=fixture("-190/45",-48508.49072508867,11652.718504769502);
const secondary=fixture("-189/43",-48291.178690933724,11101.165368902432);
test("two exact mines produce repeatable threshold, entrance chamber, braced tunnel and work chamber",()=>{
 const p=planMineInterior(seed,primary),q=planMineInterior(seed,secondary);
 assert.ok(p&&q);
 assert.deepEqual(p,planMineInterior(seed,primary));
 assert.notEqual(p.shell.interiorId,q.shell.interiorId);
 // SEED controls dimensions, not merely labels.
 assert.ok(new Set([seed,"ADVISOR-0126-KERRAN","MINE-ALT-1","MINE-ALT-2"].map(s=>planMineInterior(s,primary)?.variant)).size>1);
 for(const plan of [p,q]){
  const initial=nearbyMineSections(plan,plan.shell.entranceId);
  assert.deepEqual(initial,[plan.shell.entranceId,plan.entryChamber]);
  assert.ok(!initial.includes(plan.workChamber));
  assert.ok(nearbyMineSections(plan,plan.workChamber).includes(plan.shell.entranceId));
  assert.deepEqual(plan.shell.rooms.slice(0,6).map(x=>mineSectionZone(plan,x.id)),
    ["entry chamber","entry chamber","timber tunnel","timber tunnel","timber tunnel","work chamber"]);
  assert.equal(plan.braces.length,6);
 }
});
test("emitted timber shares physical contact while centre walk stays clear to work chamber and returns",()=>{
 const plan=planMineInterior(seed,primary)!;
 const shell=buildMineShell(plan,plan.shell.rooms.map(r=>r.id)),first=buildMineShell(plan,nearbyMineSections(plan,plan.shell.entranceId));
 assert.ok(shell&&first);
 assert.ok(shell.braces.length===6&&first.braces.length===0);
 const frame={project:(x:number,z:number,y:number)=>({x,y,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
 const contact=buildCaveContact(shell,frame);
 assert.ok(contact);
 const id=plan.shell.interiorId;
 const cast=inspectionCollision({supports:(x,z)=>contact.ground(x,z,id,1),solids:b=>contact.solids(b,id)});
 const floor=(x:number,z:number)=>{
  const f=contact.ground(x,z,id,1);
  assert.ok(f);
  return {x,y:f.heightM,z};
 };
 const end=plan.shell.rooms.find(r=>r.id===plan.workChamber)!.point[1];
 for(let z=.3;z<end-.25;z+=.09){
  const a=floor(0,z),b=floor(0,z+.09);
  assert.equal(cast.clear(a,b,INSPECTION_BODY),true);
  assert.equal(cast.clear(b,a,INSPECTION_BODY),true);
 }
 const point=plan.braces[0].z;
 assert.equal(cast.clear(floor(0,point),floor(1.15,point),INSPECTION_BODY),false,"native timber frame blocks side passage");
 assert.equal(first.ground(0,end,id),undefined);
 assert.equal(shell.ground(0,end,"another open mine"),undefined);
});

