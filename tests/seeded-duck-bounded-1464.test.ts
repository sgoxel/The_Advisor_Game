import assert from "node:assert/strict";
import test from "node:test";
import {WORLD_SEED} from "../src/config.ts";
import {macroLakes,macroSampleAt} from "../src/macro-geography.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {duckOffset,wildDucksAt} from "../src/wild-duck-raft.ts";
import {selectDuckRaftForLake,seededWildDuckRaftForLake,worldWildDuckRaftAt,worldDuckShoreAt,wildDuckRaftNearFocus} from "../src/world-wild-ducks.ts";
test("bounded actual SEED lake eligibility and focus preserve lawful placements; no fixed count",t=>{
 const lakes=macroLakes.slice(0,8),eligible:string[]=[];let checks=0;
 assert(lakes.length>0);
 for(const lake of lakes){
  const same=(p:Parameters<typeof macroSampleAt>[0])=>{const q=macroSampleAt(p);return q.domain==="Lake"&&q.code===lake.code;};
  const raft=seededWildDuckRaftForLake(lake.code);
  assert.deepEqual(selectDuckRaftForLake(lake,same,worldWildDuckRaftAt),raft);
  if(!raft)continue;
  eligible.push(lake.code);assert.equal(seededWildDuckRaftForLake(lake.code),raft);
  const dry=worldDuckShoreAt(raft.shore);assert(dry.water===null&&dry.clearOfReservations);
  assert(raft.members.length>0);
  for(const day of [1,2])for(const sec of [0,30,21600,45000]){
   const tick=tickAtLocalTime(day,sec,raft.shore.lon),states=wildDucksAt(raft,tick);
   assert.deepEqual(wildDucksAt(raft,tick),states);assert.equal(states.length,raft.members.length);
   for(const m of states){const wet=worldDuckShoreAt(m.position);assert(wet.water?.id===lake.code&&wet.clearOfReservations&&wet.water.depthM>=.2);assert(Math.abs(wet.water.surfaceElevation-m.position.elevation)<=.005);checks++;}
  }
  assert.equal(wildDuckRaftNearFocus(raft.shore,12)?.code,raft.code);
  assert.equal(wildDuckRaftNearFocus(raft.shore,80),null);
  assert.notEqual(wildDuckRaftNearFocus(duckOffset(raft.shore,0,200),12)?.code,raft.code);
 }
 let attempts=0;const first=lakes[0]!;
 assert.equal(selectDuckRaftForLake(first,p=>{const q=macroSampleAt(p);return q.domain==="Lake"&&q.code===first.code;},()=>{attempts++;return null;}),null);assert(attempts<=16);
 assert.equal(seededWildDuckRaftForLake("unregistered-owner"),null);
 t.diagnostic(JSON.stringify({seed:WORLD_SEED,checked:lakes.length,eligible,checks,rejectedAttempts:attempts}));
});
