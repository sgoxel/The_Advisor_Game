import assert from "node:assert/strict";
import test from "node:test";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";

test("seeded cave loop has physical support and reciprocal traversal on both routes",()=>{
  const mouth={kind:"installed-surface-mouth",interiorId:"fixture/cave/loop",outsideSurfaceKey:"dry",widthM:3.3,approachDepthM:2,thresholdHeightM:25} as const;
  const seeds=Array.from({length:160},(_,i)=>"CAVE-LOOP-"+i);
  const found=seeds.find(s=>planCaveInterior(s,mouth)?.topology==="loop");
  assert.ok(found);
  const plan=planCaveInterior(found,mouth)!;
  assert.deepEqual(planCaveInterior(found,mouth),plan);
  assert.equal(plan.links.length,plan.rooms.length);
  const shell=buildCaveShell(plan,plan.rooms.map(r=>r.id));
  assert.ok(shell);
  const frame={project:(x:number,z:number,y:number)=>({x,y:y+25,z}),local:(x:number,z:number)=>({acrossM:x,inwardM:z})};
  const contact=buildCaveContact(shell,frame)!;
  assert.ok(contact);
  const collision=inspectionCollision({supports:(x,z)=>contact.ground(x,z,plan.interiorId,25.35),solids:b=>contact.solids(b,plan.interiorId)});
  const room=(id:string)=>plan.rooms.find(r=>r.id.endsWith("/"+id))!;
  const edges=[["C","HALL"],["C","POCKET-A"],["POCKET-A","RING-BEND"],["RING-BEND","HALL"]] as const;
  for(const [start,end] of edges){
    const a=room(start),b=room(end);
    assert.ok(nearbyCaveSections(plan,a.id).includes(b.id));
    assert.ok(nearbyCaveSections(plan,b.id).includes(plan.entranceId));
    const surface=(ratio:number)=>{
      const x=a.point[0]+(b.point[0]-a.point[0])*ratio,z=a.point[1]+(b.point[1]-a.point[1])*ratio;
      const hit=contact.ground(x,z,plan.interiorId,25.35);
      assert.ok(hit,`walkable floor at ${start}-${end} ${ratio}`);
      return {x,y:hit.heightM,z};
    };
    let previous=surface(0);
    for(let i=1;i<=70;i++){
      const next=surface(i/70);
      assert.equal(collision.clear(previous,next,INSPECTION_BODY),true,`walk ${start}-${end} ${i}`);
      assert.equal(collision.clear(next,previous,INSPECTION_BODY),true,`return ${end}-${start} ${i}`);
      previous=next;
    }
  }
});
