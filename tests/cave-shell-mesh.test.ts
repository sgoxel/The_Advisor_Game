import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {buildCaveShell,CAVE_CELL_M} from "../src/cave-shell-mesh.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:"Alderwick/Cliff/36/ENTRANCE",
 outsideSurfaceKey:"dry ledge",widthM:3.3,approachDepthM:2,thresholdHeightM:25};
const plans=["CAVE-A","CAVE-B"].map(s=>planCaveInterior(s,mouth)!);

test("emitted floor on both seeded variants is continuous to every chamber, and only active underground ownership samples it",()=>{
  for(const plan of plans){
    const shell=buildCaveShell(plan,plan.rooms.map(r=>r.id));
    assert.ok(shell);
    assert.ok(shell.cellCount>0&&shell.geometry.indices.length<32_000&&shell.frontierFaces===0);
    assert.equal(shell.supports.length,shell.cellCount);
    const {positions,indices}=shell.geometry;
    for(const [start,end] of shell.supports){
      assert.equal(end-start,6);
      for(let i=start;i<end;i++){
        const v=indices[i]*3;
        assert.ok(Math.abs(positions[v+1]+.18*positions[v+2])<2e-6);
        assert.ok(shell.geometry.normals[v+1]>.98,"floor triangles face the interior");
      }
    }
    for(const edge of plan.links){
      const a=plan.rooms.find(r=>r.id===edge.from)!,b=plan.rooms.find(r=>r.id===edge.to)!;
      for(let i=0;i<=40;i++){
        const t=i/40,x=a.point[0]+(b.point[0]-a.point[0])*t,z=a.point[1]+(b.point[1]-a.point[1])*t;
        for(const [dx,dz] of [[0,0],[-.20,0],[.20,0],[0,.20]]){
          const ground=shell.ground(x+dx,z+dz,plan.interiorId);
          assert.ok(ground,"connector footprint stays supported");
          assert.ok(Math.abs(ground.heightM+.18*(z+dz))<1e-6);
        }
      }
    }
    assert.equal(shell.ground(0,2,undefined),undefined);
    assert.equal(shell.ground(0,2,"adjacent-cave"),undefined);
    assert.equal(shell.ground(0,-CAVE_CELL_M,plan.interiorId),undefined);
  }
});

test("entrance receives a bounded floor and solid streaming frontier; unbuilt hall has no support",()=>{
  const plan=plans.find(p=>p.shape==="branched-hall")!;
  const start=buildCaveShell(plan,nearbyCaveSections(plan,plan.entranceId));
  const complete=buildCaveShell(plan,plan.rooms.map(r=>r.id));
  assert.ok(start&&complete);
  assert.ok(start.cellCount<complete.cellCount&&start.frontierFaces>0);
  const hall=plan.rooms.find(r=>r.role==="hall")!;
  assert.equal(start.ground(hall.point[0],hall.point[1],plan.interiorId),undefined);
  assert.ok(start.ground(0,1,plan.interiorId));
});

test("physical sweep uses emitted walls and roof; wrong portal cannot choose an underground floor",()=>{
  const plan=plans[0]!,shell=buildCaveShell(plan,nearbyCaveSections(plan,plan.entranceId));
  assert.ok(shell);
  const frame={project:(x:number,z:number,y:number)=>({x,y:y+25,z}),
    local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
  const contact=buildCaveContact(shell,frame);
  assert.ok(contact);
  assert.equal(contact.ground(0,2,undefined,30),undefined,"outdoor identity does not snap down");
  assert.equal(contact.ground(0,2,"different cave",30),undefined);
  const low=contact.ground(0,2,plan.interiorId,25);
  assert.ok(low&&Math.abs(low.heightM-24.64)<1e-6);
  const cast=inspectionCollision({
    supports:()=>({heightM:24.64,walkable:true,slope:.18}),
    solids:box=>contact.solids(box,plan.interiorId),
  });
  const a=frame.project(0,2,-.36),b=frame.project(0,3,-.54);
  assert.equal(cast.clear(a,b,INSPECTION_BODY),true,"unbroken centre-lane path");
  assert.equal(cast.clear(a,frame.project(2.8,2,-.36),INSPECTION_BODY),false,"real wall blocks even with valid synthetic horizontal support");
  assert.equal(cast.clear(a,frame.project(0,2,1.5),INSPECTION_BODY),false,"real roof blocks an upward sweep");
});
