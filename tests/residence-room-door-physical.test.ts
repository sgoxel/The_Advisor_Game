import assert from "node:assert/strict";
import test from "node:test";
import {inspectionCollision,type InspectionSolid} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import type {ResidenceEntryPlan} from "../src/residence-entry-plan.ts";

const base:ResidenceEntryPlan={
  portalKey:"test",opening:{widthM:1.3,heightM:2.1},
  floor:{halfWidthM:2.78,depthM:8.78,material:"plank"},wallFinish:"timber",
  wallRuns:[[-2.78,0,-.65,0],[.65,0,2.78,0],[2.78,0,2.78,8.78],[2.78,8.78,-2.78,8.78],[-2.78,8.78,-2.78,0]],
};

test("opening the first rendered room leaf passes a swept capsule while jamb and second leaf stay solid",()=>{
  const shell=planResidenceShell(base,1,2.8,{homeId:"Kerran/home/fixture",roomCount:3});
  assert.ok(shell?.roomPlan);
  const theta=.54,c=Math.cos(theta),s=Math.sin(theta);
  const project=(x:number,z:number,y:number)=>({x:30+x*c-z*s,y:y+18,z:55+x*s+z*c});
  const local=(x:number,z:number)=>({acrossM:(x-30)*c+(z-55)*s,inwardM:-(x-30)*s+(z-55)*c});
  const mesh=buildResidenceShellMesh(shell,project);
  assert.ok(mesh);
  const [first,second]=shell.roomPlan.partitions;
  assert.deepEqual(mesh.roomLeaves.map(r=>r.doorKey),[first.doorKey,second.doorKey]);
  assert.ok(mesh.roomLeaves.every(r=>r.end-r.start===36));
  const angles=new Map<string,number>();
  let prop:InspectionSolid|undefined;
  const walk=buildResidenceWalkContact(shell,18,{project,local},key=>angles.get(key)??0,false,bounds=>
    prop&&prop.minX<=bounds.maxX&&prop.maxX>=bounds.minX&&prop.minY<=bounds.maxY&&
    prop.maxY>=bounds.minY&&prop.minZ<=bounds.maxZ&&prop.maxZ>=bounds.minZ?[prop]:[]);
  assert.ok(walk);
  const collision=inspectionCollision({
    supports:(x,z)=>walk.ground(x,z,.20,18.30)?.hit,
    solids:walk.solids,
  });
  const crosses=(x:number,z:number)=>collision.clear(project(x,z-.65,0),project(x,z+.65,0),INSPECTION_BODY);
  assert.equal(crosses(0,first.z),false,"closed leaf blocks the centre");
  assert.equal(crosses(.98,first.z),false,"fixed wall blocks beside the leaf");
  angles.set(first.doorKey,18);
  assert.equal(crosses(0,first.z),false,"partially opened visible leaf still blocks centre");
  angles.set(first.doorKey,86);
  assert.equal(crosses(0,first.z),true,"same floor and opening now support a continuous walk");
  const centre=project(0,first.z+.2,0);
  prop={minX:centre.x-.24,maxX:centre.x+.24,minY:centre.y,maxY:centre.y+.5,
    minZ:centre.z-.24,maxZ:centre.z+.24};
  assert.equal(crosses(0,first.z),false,"a prop remains solid in the opened passage");
  prop=undefined;
  assert.equal(crosses(0,first.z),true,"clearing the prop leaves the rotating door unchanged");
  assert.equal(crosses(.98,first.z),false,"opening a door does not remove its jamb and wall");
  assert.equal(crosses(0,second.z),false,"opening the first leaf does not change a different leaf");
  assert.equal(collision.clear(project(-1,first.z+.65,0),project(0,first.z+.65,0),INSPECTION_BODY),false,"player cannot walk through the rotated open leaf");
  const threshold=project(0,first.z,0);
  assert.equal(walk.ground(threshold.x,threshold.z,.20,18.30)?.hit?.heightM,18);
});
