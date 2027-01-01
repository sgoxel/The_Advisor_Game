import test from "node:test";
import assert from "node:assert/strict";
import {residencePaneCircuitPlan} from "../src/residence-window-circuit-plan.ts";
import type {ResidenceWindowPlan} from "../src/residence-window-plan.ts";
const rooms=[
 {key:"floor0-left",storey:0,rect:[-3.7,0,-.9,5] as const,floorYM:0},
 {key:"floor0-back",storey:0,rect:[-3.7,5,-.9,9.7] as const,floorYM:0},
 {key:"floor1-left",storey:1,rect:[-3.7,0,-.9,5] as const,floorYM:2.8},
 {key:"floor1-back",storey:1,rect:[-3.7,5,-.9,9.7] as const,floorYM:2.8},
];
const plan:ResidenceWindowPlan={width:8,depth:10,height:5.6,thickness:.3,storeys:2,windows:[
 {id:"paneA",side:3,left:2.6,right:3.4,bottom:1,top:2},
 {id:"paneB",side:3,left:2.6,right:3.4,bottom:3.8,top:4.8},
 {id:"paneC",side:3,left:-3.4,right:-2.6,bottom:3.8,top:4.8},
 {id:"crosses",side:3,left:-.5,right:.5,bottom:3.8,top:4.8},
 {id:"floorCross",side:3,left:2.6,right:3.4,bottom:2.5,top:3.1},
]};
test("full aperture extent resolves current floor without conflating pane and room identity",()=>{
 assert.deepEqual(residencePaneCircuitPlan(plan,rooms),[
  {paneId:"paneA",roomKey:"floor0-left",storey:0},
  {paneId:"paneB",roomKey:"floor1-left",storey:1},
  {paneId:"paneC",roomKey:"floor1-back",storey:1},
  {paneId:"crosses",storey:1},
  {paneId:"floorCross",storey:0},
 ]);
});
test("ambiguous overlapping room, stale floor, duplicate identity and invalid window never guess a circuit",()=>{
 assert.equal(residencePaneCircuitPlan(plan,[...rooms,{...rooms[2],key:"ambiguous"}])?.[1].roomKey,undefined);
 assert.equal(residencePaneCircuitPlan(plan,rooms.map(r=>r.storey?{...r,floorYM:3.1}:r))?.[1].roomKey,undefined);
 assert.equal(residencePaneCircuitPlan(plan,[...rooms,rooms[0]]),undefined);
 assert.equal(residencePaneCircuitPlan({...plan,windows:[...plan.windows,plan.windows[0]]},rooms),undefined);
});
