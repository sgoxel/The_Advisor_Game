import test from "node:test";
import assert from "node:assert/strict";
import {createResidenceDressingStream,type ResidenceDressingStreamRoom} from "../src/residence-dressing-stream.ts";
import type {ThemedWorldProp} from "../src/themed-world-scene.ts";
const owner="test-home",A=owner+"/a",B=owner+"/b";
type Row={roomKey:string;storey:number;id:string};
const packet={shell:{floors:[{level:0,panels:[[-3,0,3,15]],yM:0}],storeys:1,roomPlan:{rooms:[{id:A,near:0,far:3},{id:B,near:11,far:15}]}}} as unknown as Parameters<typeof createResidenceDressingStream>[0];
const point=(inwardM:number)=>({acrossM:0,inwardM,aboveFloorM:0});
const row=(roomKey:string,id=roomKey+"/prop"):Row=>({roomKey,storey:0,id});
const prop=(r:Row):ThemedWorldProp=>({id:r.id,art:{family:"residence",kind:"travel-trunk",variant:0},x:0,y:0,z:0,yaw:0});
const fixture=(r:ResidenceDressingStreamRoom):ThemedWorldProp=>({id:r.key+"/lamp",art:{family:"residence-light",kind:"suspended-candle-lantern",variant:0},x:0,y:2,z:0,yaw:0,residenceLight:{roomKey:r.key,rangeM:2,outerConeDeg:40,intensity:2,color:[1,.72,.36]}});
const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
function make(perRoom=true){
 let lease:object|undefined={},calls:string[]=[],sync:string[]=[];
 const reads:{resolve:(rows:readonly Row[]|undefined)=>void;reject:(error:Error)=>void}[]=[];
 const provider={lease:()=>lease,load:(room:ResidenceDressingStreamRoom)=>new Promise<readonly Row[]|undefined>((resolve,reject)=>{calls.push(room.key);reads.push({resolve,reject});})};
 const stream=createResidenceDressingStream(packet,owner,keys=>{const k=[...keys??[A,B]];sync.push(...k);return k.map(x=>row(x));},prop,fixture,perRoom,false,undefined,undefined,provider);
 return {stream,calls,sync,reads,newLease(){lease={};},close(){lease=undefined;}};
}
test("one selected room read pending; current admitted update installs only once and preserves light switch",async()=>{
 const m=make();assert.equal(m.stream.update(point(1),0,true).length,0);await flush();
 assert.deepEqual(m.calls,[A]);assert.deepEqual(m.stream.evidence().generated,[]);
 assert(m.stream.setRoomLight(A,false));assert.equal(m.stream.update(point(1),150,true).length,0);
 m.reads[0].resolve([row(A)]);await flush();
 assert.equal(m.stream.props.length,0,"promise cannot install");
 const p=m.stream.update(point(1),151,true);assert.equal(p.length,2,"settled selected room installs on next frame without artificial interval wait");
 assert(p.some(x=>x.residenceLight?.roomKey===A&&x.residenceLight.enabled===false));
 assert.deepEqual(m.stream.evidence().generated,[A]);assert.deepEqual(m.sync,[]);
 assert.equal(m.stream.update(point(1),450,true).length,2);assert.deepEqual(m.calls,[A]);
});
test("moved out of range, then other room; no stale installation, reentry starts only exact selected read",async()=>{
 const m=make();m.stream.update(point(1),0,true);await flush();
 m.stream.update(point(13),150,true);assert.deepEqual(m.calls,[A]);
 m.reads[0].resolve([row(A)]);await flush();
 m.stream.update(point(13),300,true);await flush();
 assert.deepEqual(m.calls,[A,B]);assert.equal(m.stream.props.length,0);
 m.reads[1].resolve([row(B)]);await flush();
 assert.equal(m.stream.update(point(13),450,true).length,2);assert.deepEqual(m.stream.evidence().generated,[B]);
 m.stream.update(point(1),600,true);await flush();assert.deepEqual(m.calls,[A,B,A]);
 m.reads[2].resolve([row(A)]);await flush();
 assert.equal(m.stream.update(point(1),750,true).length,4);assert.deepEqual(m.stream.evidence().generated,[B,A]);
});
test("closed/replaced native lease cannot install; invalid point and denied admission never consume rows",async()=>{
 const m=make();m.stream.update(point(1),0,true);await flush();
 m.close();m.reads[0].resolve([row(A,A+"/stale")]);await flush();
 assert.equal(m.stream.update(point(1),150,true).length,0);
 m.newLease();m.stream.update(point(1),300,true);await flush();assert.deepEqual(m.calls,[A,A]);
 m.reads[1].resolve([row(A)]);await flush();
 assert.equal(m.stream.update(point(NaN),450,true).length,0);
 assert.equal(m.stream.update(point(1),600,false).length,0);
 assert.equal(m.stream.update(point(1),750,true).length,2);
 assert(!m.stream.props.some(x=>x.id.endsWith("/stale")));
});
test("rejected or malformed descriptors fall back to real generator, never fabricate an empty room",async()=>{
 for(const failure of ["reject","wrong-room","duplicate","miss"]){
  const m=make();m.stream.update(point(1),0,true);await flush();
  if(failure==="reject")m.reads[0].reject(new Error("storage unavailable"));
  else m.reads[0].resolve(failure==="wrong-room"?[row(B)]:failure==="duplicate"?[row(A),row(A)]:undefined);
  await flush();const p=m.stream.update(point(1),150,true);assert.equal(p.length,2);assert.deepEqual(m.sync,[A]);assert.deepEqual(m.stream.evidence().generated,[A]);
 }
});
test("verified empty is distinct from failure; legacy multi-room generator stays synchronous",async()=>{
 const m=make();m.stream.update(point(1),0,true);await flush();m.reads[0].resolve([]);await flush();
 assert.equal(m.stream.update(point(1),150,true).length,1);assert.deepEqual(m.sync,[]);assert.deepEqual(m.stream.evidence().generated,[A]);
 const legacy=make(false);assert.equal(legacy.stream.update(point(1),0,true).length,2);await flush();
 assert.deepEqual(legacy.calls,[]);assert.deepEqual(legacy.sync,[A,B]);assert.equal(legacy.stream.update(point(13),150,true).length,4);assert.deepEqual(legacy.sync,[A,B]);
});
