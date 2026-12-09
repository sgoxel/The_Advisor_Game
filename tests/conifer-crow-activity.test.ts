import assert from "node:assert/strict";
import {test} from "node:test";
import {crowAtlasProof} from "../src/conifer-crow-atlas.generated.ts";
import {tickAtFantasyTime,timeZoneOffsetHours} from "../src/clock.ts";
import {coniferCrowAt} from "../src/conifer-crow-activity.ts";
const rows=crowAtlasProof.rows;
const seed="ADVISOR-0126-ALDERWICK";
test("four original IDs, staggered daylight flights and same-tick/return identity",()=>{
 let first=[];
 for(const r of rows){
  const route=r;
  const read=(s:number)=>coniferCrowAt(route,seed,tickAtFantasyTime(2,s-timeZoneOffsetHours(route.launch.lon)*3600))!;
  assert.deepEqual(read(0).position,route.launch);
  assert.deepEqual(read(17*3600).position,route.launch);
  const day=Array.from({length:400},(_,i)=>[7*3600+i,read(7*3600+i)] as const);
  const flight=day.find(x=>x[1].activity==="flight")!;
  first.push(flight[0]);
  assert.equal(flight[1].id,r.id);
  assert.ok(day.some(x=>x[1].activity==="landing"));
  assert.ok(day.some(x=>x[1].activity==="ground"&&x[1].position===route.landing));
  assert.ok(day.slice(day.indexOf(flight)+30).some(x=>x[1].position===route.launch));
  assert.ok(day.every(x=>x[1].position.elevation<=route.launch.elevation+2.71));
  read(86399);
  assert.deepEqual(read(flight[0]),flight[1]);
  assert.deepEqual(read(86400).position,route.launch);
 }
 assert.equal(new Set(rows.map((r:any)=>r.id)).size,4);
 assert.ok(new Set(first).size>=3);
});
