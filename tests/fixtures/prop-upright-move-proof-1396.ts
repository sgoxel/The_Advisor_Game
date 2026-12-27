import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {createRequire} from "node:module";
import {createPropSolver,type PropAmmoBackend} from "../../src/prop-physics-solver.ts";
import {PROP_PHYSICS_PROFILES as profiles,type PropVec3} from "../../src/prop-physics-profile.ts";
import {eligiblePilotMove,pilotMoveIsDefault,pilotMoveYaw,settledPilotMove,readSavedPilotMoves,saveAcceptedPilotMove,type PilotMoveScope,type PilotMove,type PilotMovePeer} from "../../src/residence-prop-move.ts";
import {applyEvidencePin,runEvidenceSafeSave} from "../../src/evidence-clock.ts";
import type {PilotFracture} from "../../src/residence-prop-save.ts";

// Exact local packaged backend that the ordinary room uses, not a mock.
async function packagedAmmo():Promise<PropAmmoBackend>{
 const path=resolve("public/advisor-physics/ammo.js"),mod={exports:{}};
 const factory=new Function("module","exports","require","__filename","__dirname",readFileSync(path,"utf8")+";return module.exports;")(
  mod,mod.exports,createRequire(import.meta.url),path,dirname(path));
 return factory({wasmBinary:new Uint8Array(readFileSync("public/advisor-physics/ammo.wasm"))});
}
function memory(){
 const records=new Map<string,string>();let writes=0,removes=0;
 return {records,get writes(){return writes;},get removes(){return removes;},getItem:(k:string)=>records.get(k)??null,
  setItem(k:string,v:string){writes++;records.set(k,v);},removeItem(k:string){removes++;records.delete(k);}};
}
function mount(A:PropAmmoBackend,scope:PilotMoveScope,moves:ReadonlyMap<string,PilotMove>){
 const solver=createPropSolver(A,4,4),{halfWidthM:w,nearM:n,farM:f,table}=scope.room,L=f-n,mid=(n+f)*.5,W=w*2;
 const add=(id:string,sizeM:PropVec3,at:PropVec3)=>assert(solver.add(id,{...profiles.bearingWall,sizeM},at));
 add("floor",[W,.20,L],[0,-.10,mid]);
 add("left",[.16,2.55,L],[-w-.08,1.275,mid]);add("right",[.16,2.55,L],[w+.08,1.275,mid]);
 add("back",[W,2.55,.16],[0,1.275,f+.08]);add("front",[W,2.55,.16],[0,1.275,n-.08]);
 const [l,N,r,F,h]=table;add("table",[r-l,h,F-N],[(l+r)*.5,h*.5,(N+F)*.5]);
 for(const s of scope.specs)assert(solver.addPassive(s.id,profiles[s.profile],moves.get(s.id)?.centreM??s.centreM,pilotMoveYaw(moves.get(s.id))));
 return solver;
}
function settle(solver:ReturnType<typeof mount>,id:string){
 for(let i=0;i<600;i++){
  solver.step(1/120);
  const q=solver.snapshot(id)!;
  if(q.awake===false)return {q,seconds:(i+1)/120};
 }
 assert.fail("actual packaged solver did not reach a sleeping body within the bounded test");
}
function currentPeers(solver:ReturnType<typeof mount>,scope:PilotMoveScope,id:string):PilotMovePeer[]{
 return scope.specs.filter(s=>s.id!==id).map(s=>({id:s.id,centreM:solver.snapshot(s.id)!.centreM,broken:false}));
}
export async function proveUprightMove(scope:PilotMoveScope){
 const A=await packagedAmmo(),eligible=scope.specs.filter(s=>eligiblePilotMove(s)&&profiles[s.profile].shape==="box");assert.equal(eligible.length,1);
 const spec=eligible[0],id=spec.id,store=memory(),fractures=new Map<string,PilotFracture>();
 assert.equal(readSavedPilotMoves(store,scope,fractures).size,0);assert.equal(store.writes,0);
 const solver=mount(A,scope,new Map());
 let moved:PilotMove,peers:PilotMovePeer[];
 let distance:number,seconds:number;
 try{
  const before=solver.snapshot(id)!;assert.equal(before.awake,false);
  assert(solver.promote(id));
  assert.equal(solver.impulse("not-a-native-prop",[6,0,0]),false);
  assert.equal(settledPilotMove(spec,before,before),undefined,"looking/no-motion is not a change");
  assert(solver.impulse(id,[6,0,0]),"same normal light-crate push impulse");
  solver.step(1/120);assert.equal(settledPilotMove(spec,solver.snapshot(id)!,before),undefined,"awake intermediate cannot be saved");
  const settled=settle(solver,id);seconds=settled.seconds;
  assert.equal(settled.q.awake,false);moved=settledPilotMove(spec,settled.q,before)!;assert(moved);
  distance=Math.hypot(moved.centreM[0]-before.centreM[0],moved.centreM[2]-before.centreM[2]);
  assert(distance>=.01&&distance<.06);
  assert.equal(settledPilotMove(spec,{...settled.q,orientation:[.1,0,0,.994987]},before),undefined);
  assert.equal(settledPilotMove(spec,settled.q,{...before,orientation:[.1,0,0,.994987]}),undefined);
  assert.equal(settledPilotMove(spec,{...settled.q,centreM:[moved.centreM[0],.8,moved.centreM[2]]},before),undefined);
  peers=currentPeers(solver,scope,id);
 }finally{solver.dispose();}
 assert.equal(saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,false),"refused");
 const blocked=runEvidenceSafeSave(applyEvidencePin({used:false},12),()=>saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,true));
 assert.equal(blocked.result,"blocked");assert.equal(store.writes,0);
 const saved=runEvidenceSafeSave({used:false},()=>saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,true));
 assert.equal(saved.result,"saved","native room/support/sweep/peer bounds must admit the actual settled displacement");
 assert.equal(saved.state.durableWrite,true);assert.equal(store.writes,1);
 assert.equal(saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,true),"unchanged");assert.equal(store.writes,1);
 const bytes=[...store.records];
 const h=profiles[spec.profile].sizeM[1]*.5;
 for(const centreM of [[.2,h,.72],[scope.room.halfWidthM-.1,h,.72],[1.25,h+.1,.72],
  [scope.specs[1].centreM[0],h,scope.specs[1].centreM[2]],[1.3,h,scope.room.farM-.05]] as PropVec3[]){
  assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,{centreM},peers!,fractures,true),"refused");
 }
 assert.equal(saveAcceptedPilotMove(store,scope,id,undefined,{centreM:[moved!.centreM[0]+.01,h,moved!.centreM[2]]},peers!,fractures,true),"refused","stale writer cannot replace newer move");
 assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,{centreM:[moved!.centreM[0]+.01,h,moved!.centreM[2]]},
  peers!.map((q,i)=>i===0?{...q,centreM:moved!.centreM}:q),fractures,true),"refused","actual moved peer blocks save");
 assert.deepEqual([...store.records],bytes);assert.equal(store.writes,1);
 assert.equal(readSavedPilotMoves(store,{...scope,campaign:scope.campaign+"-new"},fractures).size,0);
 assert.equal(readSavedPilotMoves(store,{...scope,seed:"ADVISOR-0126-ALDERWICK"},fractures).size,0);
 // Even if a future eligible profile gains terminal authority, a terminal
 // receipt wins over an older movement. This artificial map is a negative
 // precedence control, not a claim the nonfragile box can break.
 const terminal=new Map([[id,{centreM:moved!.centreM,pieces:3}]]);
 assert.equal(readSavedPilotMoves(store,scope,terminal).size,0);
 assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,moved!,peers!,terminal,true),"refused");
 const restored=readSavedPilotMoves(store,scope,fractures);assert.deepEqual(restored,new Map([[id,moved!]]));
 // It is a new room/solver instance using the same native retained pose;
 // passive installation and later promotion both preserve the exact centre.
 const reboot=mount(A,scope,restored);
 try{
  const before=reboot.snapshot(id)!;
  assert(before.centreM.every((n,i)=>Math.abs(n-moved!.centreM[i])<1e-6));
  assert.deepEqual(before.orientation,[0,0,0,1]);assert(reboot.promote(id));
  assert(reboot.snapshot(id)!.centreM.every((n,i)=>Math.abs(n-moved!.centreM[i])<1e-6));
  assert(reboot.impulse(id,[-6,0,0]));
  const returned=settledPilotMove(spec,settle(reboot,id).q,before)!;assert(returned);
  assert(pilotMoveIsDefault(spec,returned),"actual reverse push restores the procedural placement");
  store.records.set("other-campaign-unrelated","retain");
  assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,returned,currentPeers(reboot,scope,id),fractures,true),"saved");
  assert.equal(store.writes,1);assert.equal(store.removes,1);
  assert.deepEqual([...store.records],[["other-campaign-unrelated","retain"]]);
  assert.equal(readSavedPilotMoves(store,scope,fractures).size,0);
 }finally{reboot.dispose();}
 return {id,centreM:moved!.centreM,distance,seconds};
}

/** The same actual backend and real room fixture, with genuine yaw preserved
 * at both fresh passive restoration and promotion. No mock orientation. */
export async function proveUprightCylinderMove(scope:PilotMoveScope){
 const A=await packagedAmmo(),eligible=scope.specs.filter(s=>eligiblePilotMove(s)&&profiles[s.profile].shape==="cylinder");
 assert.equal(eligible.length,1);const spec=eligible[0],id=spec.id,store=memory(),fractures=new Map<string,PilotFracture>();
 const h=profiles[spec.profile].sizeM[1]*.5;let moved:PilotMove,returned:PilotMove,peers:PilotMovePeer[];
 const samePose=(q:NonNullable<ReturnType<ReturnType<typeof mount>["snapshot"]>>,value:PilotMove)=>{
  const yaw=pilotMoveYaw(value)!;assert(Number.isFinite(yaw));
  assert(q.centreM.every((n,i)=>Math.abs(n-value.centreM[i])<1e-6),"actual collider centre restored");
  const expected=[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],sign=q.orientation[3]*expected[3]<0?-1:1;
  assert(q.orientation.every((n,i)=>Math.abs(sign*n-expected[i])<1e-6),"actual retained yaw preserved, not normalized away");
 };
 const negative=createPropSolver(A,1,4);
 try{
  assert(!negative.addPassive("rotated-box",profiles.crate,[0,.26,0],.1));
  assert(!negative.addPassive("fragile",profiles.vase,[0,.19,0],.1));
  assert(!negative.addPassive("noncircular",{...profiles.barrel,sizeM:[.56,.84,.55]},[0,.42,0],.1));
  assert(!negative.addPassive("tilted-com",{...profiles.barrel,centerOfMassM:[.01,-.12,0]},[0,.42,0],.1));
  assert.equal(negative.passiveCount(),0);
 }finally{negative.dispose();}
 const solver=mount(A,scope,new Map());
 try{
  const before=solver.snapshot(id)!;
  assert(solver.promote(id)&&solver.impulse(id,[6,0,0]));solver.step(1/120);
  assert.equal(settledPilotMove(spec,solver.snapshot(id)!,before),undefined);
  const {q}=settle(solver,id);
  moved=settledPilotMove(spec,q,before)!;assert(moved&&"yawRad" in moved&&moved.yawRad!==0);
  assert(moved.centreM[0]===q.centreM[0]&&moved.centreM[2]===q.centreM[2],"retain exact real horizontal centre");
  assert(Math.hypot(q.centreM[0]-before.centreM[0],q.centreM[2]-before.centreM[2])>=.01);
  assert.equal(settledPilotMove(spec,{...q,orientation:[.001,0,0,.9999995]},before),undefined);
  assert.equal(settledPilotMove(spec,{...q,centreM:before.centreM},before),undefined,"rotation only is not accepted translation");
  assert.equal(settledPilotMove(spec,{...q,velocityMps:[.01,0,0]},before),undefined);
  peers=currentPeers(solver,scope,id);
 }finally{solver.dispose();}
 assert.equal(saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,false),"refused");
 assert.equal(runEvidenceSafeSave(applyEvidencePin({used:false},12),()=>saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,true)).result,"blocked");
 assert.equal(saveAcceptedPilotMove(store,scope,id,undefined,moved!,peers!,fractures,true),"saved");
 assert.equal(store.writes,1);assert([...store.records.keys()][0].endsWith("prop-upright-cylinder-transform-v1"));
 const original=[...store.records];
 assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,{centreM:[.2,h,2],yawRad:.1},peers!,fractures,true),"refused");
 assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,{centreM:moved!.centreM,yawRad:Math.PI},peers!,fractures,true),"refused");
 assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,{centreM:moved!.centreM},peers!,fractures,true),"refused");
 assert.deepEqual([...store.records],original);
 assert.equal(readSavedPilotMoves(store,{...scope,campaign:scope.campaign+"-new"},fractures).size,0);
 assert.equal(readSavedPilotMoves(store,{...scope,seed:"ADVISOR-0126-ALDERWICK"},fractures).size,0);
 assert.equal(readSavedPilotMoves(store,scope,new Map([[id,{centreM:moved!.centreM,pieces:3}]])).size,0);
 const restored=readSavedPilotMoves(store,scope,fractures);assert.deepEqual(restored,new Map([[id,moved!]]));
 const reboot=mount(A,scope,restored);
 try{
  const before=reboot.snapshot(id)!;samePose(before,moved!);assert(reboot.promote(id));samePose(reboot.snapshot(id)!,moved!);
  assert(reboot.impulse(id,[-6,0,0]));const {q}=settle(reboot,id);
  returned=settledPilotMove(spec,q,before)!;assert(returned&&"yawRad" in returned&&returned.yawRad!==0);
  assert(!pilotMoveIsDefault(spec,returned),"real reverse residual cannot be erased");
  assert.equal(saveAcceptedPilotMove(store,scope,id,undefined,returned,currentPeers(reboot,scope,id),fractures,true),"refused");
  assert.equal(saveAcceptedPilotMove(store,scope,id,moved!,returned,currentPeers(reboot,scope,id),fractures,true),"saved");
  assert.equal(store.writes,2);assert.equal(store.removes,0);
 }finally{reboot.dispose();}
 const reverse=readSavedPilotMoves(store,scope,fractures);assert.deepEqual(reverse,new Map([[id,returned!]]));
 const last=mount(A,scope,reverse);
 try{samePose(last.snapshot(id)!,returned!);assert(last.promote(id));samePose(last.snapshot(id)!,returned!);}finally{last.dispose();}
 assert(pilotMoveIsDefault(spec,{centreM:spec.centreM,yawRad:0}));
 assert(!pilotMoveIsDefault(spec,{centreM:spec.centreM,yawRad:1e-9}));
 return {id,centreM:moved!.centreM,reverseCentreM:returned!.centreM,yaw:pilotMoveYaw(moved!),reverseYaw:pilotMoveYaw(returned!)};
}
