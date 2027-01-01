import assert from "node:assert/strict";
import test from "node:test";
import {createCampaign} from "../src/campaign.ts";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {planResidenceShell} from "../src/residence-shell.ts";
import {MILLWELL_PILOT_ID,MILLWELL_PILOT_SEED} from "../src/residence-lived-in-plan.ts";
import {createResidenceDressingStream,createResidenceRoomLightSession,residenceDressingRooms} from "../src/residence-dressing-stream.ts";
import {createResidenceRoomLightDeltas} from "../src/residence-room-light-delta.ts";
import {selectWholeResidenceLights} from "../src/residence-room-light.ts";
import type {ThemedWorldProp} from "../src/themed-world-scene.ts";
const seed=MILLWELL_PILOT_SEED,owner=MILLWELL_PILOT_ID,campaign=createCampaign(1791362909000,seed);
const source=residenceInteriorSource({kind:"residence",code:owner,x:-30818.430299504722,z:14953.6824095376,y:22.172753280550335,
 yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3,storeys:1,roomCount:3},
 entranceX:-30818.717943948617,entranceZ:14953.562893101353},8)!;
const shell=planResidenceShell(buildResidenceEntryPlan(seed,source)!,1,3,{homeId:owner,roomCount:3})!,packet={shell};
const rooms=residenceDressingRooms(packet,owner);assert(rooms.length>=2);
const point=(r:typeof rooms[number])=>({acrossM:(r.rect[0]+r.rect[2])/2,inwardM:(r.rect[1]+r.rect[3])/2,aboveFloorM:r.floorYM});
const fixture=(r:typeof rooms[number]):ThemedWorldProp=>({id:r.key+"/ceiling-lantern-v1",art:{family:"residence-light",kind:"suspended-candle-lantern",variant:0},x:0,z:0,y:2,yaw:0,
 residenceLight:{roomKey:r.key,rangeM:2,outerConeDeg:20,intensity:1.9,color:[1,.72,.36]}});
test("whole home lamps are admitted once; moving between rooms must not switch any fixture; day off and independent manual ON/OFF",()=>{
 const records=new Map<string,string>(),storage={getItem:(k:string)=>records.get(k)??null,setItem:(k:string,v:string)=>{records.set(k,v);},removeItem:(k:string)=>{records.delete(k);}};
 const deltas=createResidenceRoomLightDeltas(storage,{campaign:campaign.id,seed,owner});
 const session=createResidenceRoomLightSession();let fixtures=0;
 const mount=()=>createResidenceDressingStream(packet,owner,()=>[],()=>{throw Error("no furnishing needed");},r=>{fixtures++;return fixture(r);},false,false,session.bind(owner,()=>true,undefined,keys=>deltas.initialChoices(keys)),undefined,undefined,true);
 const s=mount();
 const get=(r:typeof rooms[number],night:boolean,now:number)=>s.update(point(r),now,true,night);
 const lit=(rows:readonly ThemedWorldProp[])=>selectWholeResidenceLights(rows,owner,new Set(rows.map(r=>r.id))).map(r=>r.id);
 const day=get(rooms[0],false,0);assert.equal(day.length,rooms.length);assert.equal(lit(day).length,0);
 const night=get(rooms[0],true,250);assert.equal(lit(night).length,rooms.length);
 assert.deepEqual(lit(get(rooms[1],true,500)),lit(night));assert.equal(fixtures,rooms.length);assert.equal(records.size,0);
 assert(s.setRoomLight(rooms[1].key,false));assert.equal(deltas.setChoice(rooms[1].key,false,true),"saved");
 assert.equal(lit(get(rooms[0],true,750)).length,rooms.length-1);
 assert.equal(lit(get(rooms[0],false,1000)).length,0);
 assert(s.setRoomLight(rooms[0].key,true));assert.equal(deltas.setChoice(rooms[0].key,true,true),"saved");
 assert.deepEqual(lit(get(rooms[1],false,1250)),[rooms[0].key+"/ceiling-lantern-v1"]);
 const reboot=mount(),rows=reboot.update(point(rooms[0]),0,true,false);assert.deepEqual(lit(rows),[rooms[0].key+"/ceiling-lantern-v1"]);
 assert.equal(lit(reboot.update(point(rooms[1]),250,true,true)).length,rooms.length-1);
 assert.equal(lit(get(rooms[0],true,1400)).length,rooms.length-1);
 assert(!s.setRoomLight(rooms[1].key,true),"stale owner cannot switch");
 assert.equal(selectWholeResidenceLights(rows,owner,new Set()).length,0,"unadmitted fixture never emits");
 assert.equal(selectWholeResidenceLights(rows,"other",new Set(rows.map(r=>r.id))).length,0,"foreign owner never emits");
});
