import assert from "node:assert/strict";
import { test } from "node:test";
import { planResidenceThemedDressing, type DressingExclusion, type DressingRoom, type DressingSlot, type DressingSupport,
 type ResidenceDressingInput } from "../src/residence-themed-dressing.ts";

const room:DressingRoom={key:"kitchen",storey:0,condition:"maintained",zones:["kitchen","larder","living","wash","hearth-side"],
 bounds:{x0:-3,x1:3,y0:0,y1:2.9,z0:0,z1:5}};
const own={roomKey:room.key,storey:room.storey};
const floor:DressingSupport={...own,key:"floor",kind:"floor",y:0,contact:room.bounds};
const chestTop:DressingSupport={...own,key:"fixture/top",kind:"surface",y:.81,contact:{x0:-2.2,x1:-1,z0:2.4,z1:3.2}};
const backWall:DressingSupport={...own,key:"back/solid/3",kind:"wall",direction:2,plane:5,along0:-2.5,along1:-.6,y0:.3,y1:2.75};
const westWall:DressingSupport={...own,key:"west/solid/4",kind:"wall",direction:1,plane:-3,along0:3.5,along1:4.9,y0:.2,y1:2.7};
const supports=[floor,chestTop,backWall,westWall] as const;
const entry:DressingExclusion={kind:"door",bounds:{x0:-.49,x1:.49,y0:0,y1:2.12,z0:-.25,z1:.75}};
const route:DressingExclusion={kind:"passage",bounds:{x0:-.4,x1:.4,y0:0,y1:2.1,z0:.75,z1:4.7}};
const stair:DressingExclusion={kind:"stair",bounds:{x0:1.4,x1:2.95,y0:0,y1:2.9,z0:3.7,z1:5.1}};
const fixture:DressingExclusion={kind:"fixture",bounds:{...chestTop.contact,y0:0,y1:chestTop.y}};
const candidates:DressingSlot[]=[
 {...own,key:"larder/front",zone:"larder",supportKey:"floor",x:1.32,y:0,z:1.5,direction:0,allowed:["food-hutch"]},
 {...own,key:"linen/01",zone:"wash",supportKey:"fixture/top",x:-1.7,y:.81,z:2.81,direction:0,allowed:["folded-linen"]},
 {...own,key:"pots/wall",zone:"kitchen",supportKey:"back/solid/3",x:-1.55,y:1.43,z:5,direction:2,allowed:["kitchen-rack"]},
 {...own,key:"west/shelf",zone:"living",supportKey:"west/solid/4",x:-3,y:1.43,z:4.22,direction:1,allowed:["simple-shelf"]},
];
const valid:ResidenceDressingInput={seed:"KERRAN",interiorId:"tile/F/home/1",room,supports,anchors:candidates,
 exclusions:[entry,route,stair,fixture]};
const byName=(out:ReturnType<typeof planResidenceThemedDressing>)=>Object.fromEntries(out.map(p=>[p.slotKey,p]));

test("exact floor, physical table support and two cardinal wall anchors yield stable world-local poses",()=>{
 const out=planResidenceThemedDressing(valid),items=byName(out);
 assert.equal(out.length,4);
 assert.deepEqual(items["larder/front"].centerM,[1.32,.725,1.5]);
 assert.equal(items["linen/01"].bounds.y0,chestTop.y);
 assert.equal(items["pots/wall"].bounds.z1,5);assert.equal(items["pots/wall"].yawRad,Math.PI);
 assert.equal(items["west/shelf"].bounds.x0,-3);assert.equal(items["west/shelf"].yawRad,Math.PI/2);
 assert.deepEqual(out,planResidenceThemedDressing({...valid,supports:[...supports].reverse(),anchors:[...candidates].reverse(),
   exclusions:[...valid.exclusions].reverse()}));
 const worn=planResidenceThemedDressing({...valid,room:{...room,condition:"worn"}});
 assert.deepEqual(worn.map(p=>p.id),out.map(p=>p.id));assert(worn.every(p=>p.recipe.condition==="worn"));
 assert(out.every(p=>p.recipe.condition==="maintained"&&p.recipe.physics==="static-dressing"));
 const changed=planResidenceThemedDressing({...valid,interiorId:"tile/F/home/2"});
 assert(changed.every((p,i)=>p.id!==out[i].id));
 const fallback={...valid,room:{...room,condition:undefined}};
 assert.deepEqual(planResidenceThemedDressing(fallback),planResidenceThemedDressing(fallback));
});

test("door/passage/stair and window envelopes stay free; reserve exact mounted wall and real furniture support",()=>{
 const window:DressingExclusion={kind:"window",bounds:{x0:-1.9,x1:-1.1,y0:1.05,y1:2.15,z0:4.94,z1:5.09}};
 const rejected:DressingSlot[]=[
  {...candidates[0],key:"in-door",x:.2,z:.51},
  {...candidates[0],key:"door-edge",x:.95,z:.87},
  {...candidates[0],key:"in-corridor",x:.1,z:2.2},
  {...candidates[0],key:"on-stair",x:2.29,z:4.22},
  {...candidates[1],key:"floating-off-edge",x:-1.01},
  {...candidates[1],key:"floating-above-surface",y:.85},
  {...candidates[2],key:"window-cutout"},
  {...candidates[2],key:"not-at-wall",z:4.88},
  {...candidates[2],key:"wrong-normal",direction:0},
  {...candidates[2],key:"too-low",y:.64,z:5},
  {...candidates[3],key:"over-wall-support-span",z:3.53},
 ];
 assert.deepEqual(planResidenceThemedDressing({...valid,anchors:rejected,exclusions:[...valid.exclusions,window]}),[]);
 const low={...candidates[0],key:"under-sill",zone:"living" as const,x:-1.55,z:4.65,allowed:["travel-trunk" as const]};
 assert.equal(planResidenceThemedDressing({...valid,anchors:[low],exclusions:[...valid.exclusions,window]}).length,1);
});

test("foreign-room and duplicate grants fail closed; no fixture overlap and priority wins on one spot",()=>{
 const wrong:DressingSupport={...floor,key:"foreign",roomKey:"attic",storey:1};
 const sameSpot={...candidates[0],key:"winner",priority:10};
 const out=planResidenceThemedDressing({...valid,supports:[...supports,wrong,{...chestTop}],limit:2, anchors:[
   {...candidates[0],key:"first-fixture",x:-1.65,z:2.81},
   {...candidates[0],key:"cross-room",supportKey:"foreign",x:-1.91,z:1.35},
   {...candidates[0],key:"cross-storey",storey:1,x:-1.91,z:1.35},
   candidates[1],candidates[0],sameSpot,candidates[2],
   {...candidates[3],key:"duplicate"}, {...candidates[3],key:"duplicate",z:4.5},
 ]});
 assert.deepEqual(out.map(p=>p.slotKey),["winner","pots/wall"]);
 assert.deepEqual(planResidenceThemedDressing({...valid,exclusions:[{...entry,bounds:{...entry.bounds,y0:NaN}}]}),[]);
});
