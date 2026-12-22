import assert from "node:assert/strict";
import {test} from "node:test";
import {MILLWELL_PILOT_ID as home,MILLWELL_PILOT_SEED as seed,type ResidenceLivedInPlan} from "../src/residence-lived-in-plan.ts";
import {planMillwellPhysicsProps,propActivationReady,type PropActivationRequest} from "../src/prop-physics-pilot.ts";
import {PROP_PHYSICS_PROFILES as profiles} from "../src/prop-physics-profile.ts";
const room:ResidenceLivedInPlan={halfWidthM:2.78,nearM:0,farM:2.926,material:"masonry-and-timber",condition:"maintained",
 table:[-2.42,2.076,-1.27,2.696,.76],stool:[-2.06,1.456,-1.61,1.906,.46]};
test("four Millwell candidates do not occupy the central door route or wall",()=>{
 const props=planMillwellPhysicsProps(seed,home,room);
 assert.deepEqual(props.map(x=>x.profile),["crate","loadedCrate","barrel","vase"]);
 assert.equal(new Set(props.map(x=>x.id)).size,4);
 for(const x of props){const [a,y,b]=x.centreM,[w,h,d]=profiles[x.profile].sizeM;
 assert(Math.abs(a)-w/2>=.80);
 assert(Math.abs(a)+w/2<=room.halfWidthM-.12);
 assert(b+d/2<=room.farM-.12&&b-d/2>=room.nearM+.12);
 if(x.slot==="table-vase")assert.equal(y-h/2,room.table[4]);
 else assert.equal(y-h/2,0);
 }
});
test("the ownership recipe ignores renderer, request order and unload; another room is not silently promoted",()=>{
 const a=planMillwellPhysicsProps(seed,home,room);
 const b=planMillwellPhysicsProps(seed,home,{...room,condition:"worn"});
 assert.deepEqual(a,b);assert.deepEqual(planMillwellPhysicsProps(seed,home+"/other",room),[]);
 assert.deepEqual(planMillwellPhysicsProps("different",home,room),[]);
 assert.deepEqual(planMillwellPhysicsProps(seed,home,{...room,farM:2.1}),[]);
});
const prop=planMillwellPhysicsProps(seed,home,room)[0],owner={seed,interiorId:home,tileKey:"sample",serial:4};
const witness={owner,objectId:prop.id,revision:2};
const ready:PropActivationRequest={...witness,withinPhysicsSector:true,admission:true,graphics:witness,collision:witness};
test("promotion requires both exact-stage witnesses and budget; no early static removal",()=>{
 assert(propActivationReady({...owner},ready));
 for(const partial of [{...ready,graphics:undefined},{...ready,collision:undefined},{...ready,admission:false},
  {...ready,withinPhysicsSector:false},{...ready,collision:{...witness,revision:1}},
  {...ready,graphics:{...witness,objectId:"neighbor"}}]) assert(!propActivationReady(owner,partial));
});
test("late staging cannot steal a collider from a rebuilt tile, neighbor or unloaded sector",()=>{
 assert(!propActivationReady(undefined,ready));
 assert(!propActivationReady({...owner,serial:5},ready));
 assert(!propActivationReady({...owner,tileKey:"neighbor"},ready));
 assert(!propActivationReady({...owner,interiorId:"different"},ready));
 assert(!propActivationReady(owner,{...ready,collision:{...witness,owner:{...owner,serial:3}}}));
});
