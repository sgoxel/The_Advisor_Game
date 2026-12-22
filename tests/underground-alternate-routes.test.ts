import assert from "node:assert/strict";
import test from "node:test";
import {planMineInterior} from "../src/mine-route-plan.ts";
import {buildMineShell} from "../src/mine-shell-geometry.ts";
import {planSunkenStairInterior,buildSunkenStairShell} from "../src/sunken-stair-plan.ts";
import {SUNKEN_STAIR_VERSION} from "../src/sunken-stair-approach.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import type {CaveInteriorPlan} from "../src/cave-room-plan.ts";

const project=(x:number,z:number,y:number)=>({x,y:y+25,z});
const local=(x:number,z:number)=>({acrossM:x,inwardM:z});
function prove(plan:CaveInteriorPlan,packet:Parameters<typeof buildCaveContact>[0],testEdges:readonly (readonly [string,string])[]){
 const contact=buildCaveContact(packet,{project,local})!;
 assert.ok(contact);
 const coll=inspectionCollision({supports:(x,z)=>contact.ground(x,z,plan.interiorId,25.35),solids:b=>contact.solids(b,plan.interiorId)});
 const get=(id:string)=>plan.rooms.find(r=>r.id.endsWith("/"+id))!;
 for(const [a,b] of testEdges){
  const A=get(a),B=get(b);assert(A&&B);
  const point=(i:number)=>{
   const x=A.point[0]+(B.point[0]-A.point[0])*i/84,z=A.point[1]+(B.point[1]-A.point[1])*i/84;
   const g=contact.ground(x,z,plan.interiorId,25.35);
   assert.ok(g,`${a}→${b}: no floor at ${i}`);return {x,y:g.heightM,z};
  };
  let prev=point(0);
  for(let i=1;i<=84;i++){
   const p=point(i);
   assert.equal(coll.clear(prev,p,INSPECTION_BODY),true,`${a}→${b}: blocked at ${i}`);
   assert.equal(coll.clear(p,prev,INSPECTION_BODY),true,`${b}→${a}: blocked at ${i}`);
   prev=p;
  }
 }
}

test("mine side spur and reconnecting loop preserve physical timber-bay paths",()=>{
 const mouth={kind:"installed-surface-mouth",interiorId:"fixture/mine",outsideSurfaceKey:"dry",widthM:3.3,approachDepthM:2,thresholdHeightM:25} as const;
 const possible=Array.from({length:150},(_,i)=>"mine-layout-"+i).map(s=>planMineInterior(s,mouth)!);
 const tree=possible.find(p=>p.shell.topology==="tree"&&p.shell.shape==="branched-hall")!;
 const loop=possible.find(p=>p.shell.topology==="loop")!;
 assert.ok(tree&&loop);
 assert.equal(tree.shell.links.length,tree.shell.rooms.length-1);
 assert.equal(loop.shell.links.length,loop.shell.rooms.length);
 const a=buildMineShell(tree,tree.shell.rooms.map(r=>r.id))!;
 const b=buildMineShell(loop,loop.shell.rooms.map(r=>r.id))!;
 assert.ok(a&&b&&a.braces.length===6&&b.braces.length===6);
 prove(tree.shell,a,[["TIMBER-B","SIDE-A"]]);
 prove(loop.shell,b,[["TIMBER-B","SIDE-A"],["SIDE-A","SIDE-B"],["SIDE-B","TIMBER-C"],["TIMBER-B","TIMBER-C"]]);
});

test("dungeon branch and loop physically join the main hall without changing stairs",()=>{
 const mouth={interiorId:"fixture/dungeon",ownerKey:"ground",recipeVersion:SUNKEN_STAIR_VERSION} as const;
 const possible=Array.from({length:150},(_,i)=>"dungeon-layout-"+i).map(s=>planSunkenStairInterior(s,mouth)!);
 const tree=possible.find(p=>p.topology==="tree")!,loop=possible.find(p=>p.topology==="loop")!;
 assert.ok(tree&&loop);
 assert.equal(tree.links.length,tree.rooms.length-1);
 assert.equal(loop.links.length,loop.rooms.length);
 const a=buildSunkenStairShell(tree,tree.rooms.map(r=>r.id))!;
 const b=buildSunkenStairShell(loop,loop.rooms.map(r=>r.id))!;
 assert.ok(a&&b);
 prove(tree,a,[["JUNCTION","LEFT-POCKET"]]);
 prove(loop,b,[["JUNCTION","LEFT-POCKET"],["LEFT-POCKET","SIDE-PASSAGE"],["SIDE-PASSAGE","CAVERN"],["JUNCTION","CAVERN"]]);
});
