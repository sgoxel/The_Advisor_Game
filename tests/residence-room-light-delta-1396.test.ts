import assert from "node:assert/strict";
import test from "node:test";
import {createCampaign} from "../src/campaign.ts";
import {applyEvidencePin,runEvidenceSafeSave} from "../src/evidence-clock.ts";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED} from "../src/residence-lived-in-plan.ts";
import {createResidenceDressingStream,createResidenceRoomLightSession,residenceDressingRooms} from "../src/residence-dressing-stream.ts";
import {createResidenceRoomLightDeltas} from "../src/residence-room-light-delta.ts";

const seed=MILLWELL_PILOT_SEED,owner=MILLWELL_PILOT_ID,createdAt=1791362909000;
const campaign=createCampaign(createdAt,seed);
const scope={campaign:campaign.id,seed,owner};
// Existing measured native Millwell source from the earlier verified fixture.
// No browser or native renderer claim in this fast persistence test.
const measured={kind:"residence",code:owner,x:-30818.430299504722,z:14953.6824095376,y:22.172753280550335,
 yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3,storeys:1,roomCount:3},
 entranceX:-30818.717943948617,entranceZ:14953.562893101353};
const source=residenceInteriorSource(measured,8)!;
const base=buildResidenceEntryPlan(seed,source)!;
const shell=planResidenceShell(base,1,3,{homeId:owner,roomCount:3})!;
const packet={shell},rooms=residenceDressingRooms(packet,owner);
assert(rooms.length>=2);
const target=rooms[0],sibling=rooms[1],keys=rooms.map(r=>r.key);
const point=(r:typeof target)=>({acrossM:(r.rect[0]+r.rect[2])/2,inwardM:(r.rect[1]+r.rect[3])/2,aboveFloorM:r.floorYM});
const memory=()=>{
 const records=new Map<string,string>();let writes=0,removes=0;
 return {records,get writes(){return writes;},get removes(){return removes;},
  getItem:(k:string)=>records.get(k)??null,setItem(k:string,v:string){writes++;records.set(k,v);},
  removeItem(k:string){removes++;records.delete(k);}};
};
function mount(store:ReturnType<typeof memory>,session:ReturnType<typeof createResidenceRoomLightSession>,
 current:()=>boolean,identity=scope){
 const deltas=createResidenceRoomLightDeltas(store,identity);
 const stream=createResidenceDressingStream(packet,owner,()=>[],()=>{throw Error("fixture-only");},
  r=>({id:r.key+"/test-lamp",art:{family:"residence-light",kind:"suspended-candle-lantern",variant:0},x:0,y:2,z:0,yaw:0,
  residenceLight:{roomKey:r.key,rangeM:2,outerConeDeg:40,intensity:2,color:[1,.72,.36]}}),false,false,
  session.bind(owner,current,ks=>deltas.initialOff(ks)));
 return {stream,deltas};
}
const enabled=(s:ReturnType<typeof mount>["stream"],key:string)=>s.lightSwitches().find(r=>r.roomKey===key)?.enabled;

test("actual measured room identities: sparse OFF survives eviction and new document, ON removes only the exact record",()=>{
 const store=memory(),session=createResidenceRoomLightSession();let serial=1;
 const a=mount(store,session,()=>serial===1);
 assert.equal(enabled(a.stream,target.key),true);assert.equal(store.writes,0);assert.equal(store.removes,0);
 assert(!a.stream.setRoomLight(target.key,true));assert(!a.stream.setRoomLight(owner+"/unknown",false));
 assert.equal(a.deltas.set(owner+"/unknown",true,false,true),"refused");
 assert.equal(a.deltas.set(target.key,true,false,false),"refused");
 assert.equal(a.deltas.set(target.key,true,true,true),"unchanged");
 assert.equal(store.writes,0);
 assert(a.stream.setRoomLight(target.key,false));assert.equal(a.stream.props.length,0,"switch before admission never loads a room");
 const saved=runEvidenceSafeSave({used:false},()=>a.deltas.set(target.key,true,false,true));
 assert.equal(saved.result,"saved");assert.equal(saved.state.durableWrite,true);
 assert.equal(a.deltas.set(target.key,true,false,true),"unchanged");assert.equal(store.writes,1);
 assert.equal(enabled(a.stream,sibling.key),true);
 serial=2;assert(!a.stream.setRoomLight(target.key,true));
 const b=mount(store,session,()=>serial===2);
 assert.equal(enabled(b.stream,target.key),false);
 const reboot=mount(store,createResidenceRoomLightSession(),()=>true);
 assert.equal(enabled(reboot.stream,target.key),false);assert.equal(enabled(reboot.stream,sibling.key),true);
 assert.equal(reboot.stream.props.length,0);
 for(let i=0;i<8;i++)reboot.stream.update(point(target),i*250,true,true);
 assert(reboot.stream.props.some(q=>q.residenceLight?.roomKey===target.key&&q.residenceLight.enabled===false));
 assert.equal(store.writes,1,"admit and look around do not write");
 assert(reboot.stream.setRoomLight(sibling.key,false));
 assert.equal(reboot.deltas.set(sibling.key,true,false,true),"saved");assert.equal(store.writes,2);
 const sameSeedNew={...scope,campaign:createCampaign(createdAt+1,seed).id};
 assert.equal(mount(store,createResidenceRoomLightSession(),()=>true,sameSeedNew).stream.lightSwitches().every(r=>r.enabled),true);
 const foreignSeed={...scope,seed:"ADVISOR-0126-ALDERWICK",campaign:createCampaign(createdAt,"ADVISOR-0126-ALDERWICK").id};
 const foreign=mount(store,createResidenceRoomLightSession(),()=>true,foreignSeed);
 assert(foreign.stream.lightSwitches().every(r=>r.enabled));assert.equal(foreign.deltas.set(target.key,true,false,true),"refused");
 assert.equal(store.writes,2);
 assert(reboot.stream.setRoomLight(target.key,true));
 assert.equal(reboot.deltas.set(target.key,false,true,true),"saved");
 assert.equal(reboot.deltas.set(target.key,false,true,true),"unchanged");
 assert.equal(store.removes,1);assert.equal(store.records.size,1);
 const final=mount(store,createResidenceRoomLightSession(),()=>true);
 assert.equal(enabled(final.stream,target.key),true);assert.equal(enabled(final.stream,sibling.key),false);
});

test("evidence, stale/native denied and failed default restoration never write or erase other states",()=>{
 const store=memory(),session=createResidenceRoomLightSession();
 const a=mount(store,session,()=>true);
 assert(a.stream.setRoomLight(target.key,false));
 const blocked=runEvidenceSafeSave(applyEvidencePin({used:false},12),()=>a.deltas.set(target.key,true,false,true));
 assert.equal(blocked.result,"blocked");assert.equal(store.writes,0);
 assert(mount(store,createResidenceRoomLightSession(),()=>true).stream.lightSwitches().every(r=>r.enabled));
 assert.equal(a.deltas.set(target.key,true,false,true),"saved");
 const bytes=[...store.records];
 const failing={...store,removeItem(){throw Error("blocked");}};
 const page=createResidenceRoomLightSession(),b=mount(failing,page,()=>true);
 assert.equal(enabled(b.stream,target.key),false);assert(b.stream.setRoomLight(target.key,true));
 assert.equal(b.deltas.set(target.key,false,true,true),"refused");
 assert.deepEqual([...store.records],bytes);
 assert.equal(enabled(mount(failing,page,()=>true).stream,target.key),true,"session override survives failed write");
 assert.equal(enabled(mount(store,createResidenceRoomLightSession(),()=>true).stream,target.key),false,"only confirmed durable state survives reload");
 const [key,raw]=bytes[0];store.records.set(key,raw+" ");
 const corrupt=createResidenceRoomLightDeltas(store,scope);assert.equal(corrupt.initialOff(keys).size,0);
 assert.equal(corrupt.set(target.key,true,false,true),"refused");
 assert.equal(store.records.get(key),raw+" ");assert.equal(store.writes,1);assert.equal(store.removes,0);
 const unknown=createResidenceRoomLightDeltas(store,scope);
 assert.equal(unknown.initialOff([owner+"/foo",owner+"/foo"]).size,0);
 assert.equal(unknown.set(owner+"/foo",true,false,true),"refused");
});
