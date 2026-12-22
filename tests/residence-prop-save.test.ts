import test from "node:test";
import assert from "node:assert/strict";
import {readPilotFractures,writePilotFractures,type PilotFracture,type PilotSaveScope} from "../src/residence-prop-save.ts";

const scope:PilotSaveScope={campaign:"campaign-a",seed:"seed-A",interior:"room-A",halfWidthM:2.7,nearM:0,farM:3,
 specs:[{id:"vase-a",slot:"table-vase",profile:"vase",centreM:[-1.765,.95,2.36]},
 {id:"crate-a",slot:"light-crate",profile:"crate",centreM:[1.24,.26,.72]}]};
const broken:PilotFracture={centreM:[-2.61,1.20,2.36],pieces:3};
const expected=new Map([["vase-a",broken]]);
function fixture(){
 const records=new Map<string,string>();
 return {records,getItem:(k:string)=>records.get(k)??null,setItem:(k:string,v:string)=>{records.set(k,v);}};
}
test("broken pose survives a fresh read, isolated by campaign, SEED and room",()=>{
 const s=fixture();
 assert(writePilotFractures(s,scope,expected));
 assert.deepEqual(readPilotFractures(s,scope),expected);
 assert.deepEqual(readPilotFractures(s,{...scope,campaign:"campaign-b"}),new Map());
 assert.deepEqual(readPilotFractures(s,{...scope,seed:"seed-other"}),new Map());
 assert.deepEqual(readPilotFractures(s,{...scope,interior:"room-other"}),new Map());
 const raw=[...s.records.values()][0];assert(writePilotFractures(s,scope,expected));
 assert.equal([...s.records.values()][0],raw);
});
test("invalid or duplicate records are not restored and cannot overwrite a valid snapshot",()=>{
 const s=fixture();
 assert(writePilotFractures(s,scope,expected));
 const [key,raw]=[...s.records][0];
 for(const replacement of [
  new Map([["unknown",broken]]),
  new Map([["crate-a",broken]]),
  new Map([["vase-a",{...broken,pieces:4}]]),
  new Map<string,PilotFracture>([["vase-a",{...broken,centreM:[9,0,0]}]]),
 ]) assert.equal(writePilotFractures(s,scope,replacement),false);
 assert.equal(s.getItem(key),raw);
 const body=JSON.parse(raw);
 s.setItem(key,JSON.stringify({...body,broken:[body.broken[0],body.broken[0]]}));
 assert.equal(readPilotFractures(s,scope).size,0);
 s.setItem(key,"x".repeat(4097));assert.equal(readPilotFractures(s,scope).size,0);
 s.setItem(key,JSON.stringify({...body,version:2}));assert.equal(readPilotFractures(s,scope).size,0);
});
test("a blocked store reports write failure, never a saved break",()=>{
 const s={getItem(){throw Error("blocked");},setItem(){throw Error("blocked");}};
 assert.equal(writePilotFractures(s,scope,expected),false);
 assert.equal(readPilotFractures(s,scope).size,0);
});
