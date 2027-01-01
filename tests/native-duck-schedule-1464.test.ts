import assert from "node:assert/strict";
import test from "node:test";
import { WORLD_SEED } from "../src/config.ts";
import { macroLakes } from "../src/macro-geography.ts";
import { localDayIndex, localSecondOfDay, tickAtLocalTime } from "../src/clock.ts";
import { greatCircleDistance } from "../src/planet.ts";
import { duckOffset, duckSwimCycleAt, wildDucksAt } from "../src/wild-duck-raft.ts";
import { seededWildDuckRaftForLake, wildDuckRaftNearFocus, worldDuckShoreAt } from "../src/world-wild-ducks.ts";

test("actual native lake ownership, wet motion, midnight and focus cache across local days", () => {
  const selected = [];
  for (const lake of macroLakes.slice(0,8)) {
    const raft = seededWildDuckRaftForLake(lake.code);
    if (raft) selected.push({lake,raft});

  }
  // Accept every actual owner in the bounded sample, never a fixed quota.
  assert.equal(new Set(selected.map(row=>row.lake.code)).size,selected.length);
  const evidence=[];
  for (const {lake,raft} of selected) {
    assert.equal(seededWildDuckRaftForLake(lake.code),raft,"same cached immutable object");
    const bank=worldDuckShoreAt(raft.shore);
    assert.equal(bank.water,null);
    assert.ok(bank.clearOfReservations&&["grassland","beach"].includes(bank.terrain));
    assert.equal(wildDuckRaftNearFocus(raft.shore,12),raft);
    assert.equal(wildDuckRaftNearFocus(raft.shore,80),null);
    assert.equal(wildDuckRaftNearFocus(duckOffset(raft.shore,0,200),12),null);
    assert.equal(wildDuckRaftNearFocus(raft.shore,12),raft);
    const lon=raft.shore.lon,times=[0,1,24,25,36,49,59,76,88,100,119,21600,43200,64800,86399];
    let wetChecks=0;
    const actions=new Set<string>(),ids=raft.members.map(m=>m.code);
    for (const day of [1,2]) {
      for (const sec of times) {
        const tick=tickAtLocalTime(day,sec,lon);
        assert.ok(Number.isSafeInteger(tick)&&tick>=0);
        assert.equal(localSecondOfDay(tick,lon),sec);
        assert.equal(localDayIndex(tickAtLocalTime(day+1,sec,lon),lon),localDayIndex(tick,lon)+1);
        const states=wildDucksAt(raft,tick);
        assert.deepEqual(states,wildDucksAt(raft,tick));
        assert.deepEqual(states.map(s=>s.code),ids);
        for (const state of states) {
          actions.add(state.action);
          const phase=duckSwimCycleAt(raft,state.code,tick);
          assert.ok(Number.isInteger(phase)&&phase>=0&&phase<120);
          const wet=worldDuckShoreAt(state.position);
          assert.ok(wet.clearOfReservations&&wet.water&&wet.water.depthM>=0.2);
          assert.equal(wet.water.id,lake.code);
          assert.ok(Math.abs(wet.water.surfaceElevation-state.position.elevation)<=0.005);
          wetChecks++;
        }
      }
    }
    assert.deepEqual([...actions].sort(),["dabble","preen","swim"]);
    const before=wildDucksAt(raft,tickAtLocalTime(1,86399,lon));
    const after=wildDucksAt(raft,tickAtLocalTime(2,0,lon));
    for(let i=0;i<before.length;i++){
      assert.equal(before[i].action,"preen");
      assert.equal(after[i].action,"preen");
      assert.ok(greatCircleDistance(before[i].position,after[i].position)<0.001);
      assert.equal(before[i].code,after[i].code);
    }
    evidence.push({lake:lake.code,raft:raft.code,members:ids.length,wetChecks});
  }
  assert.equal(seededWildDuckRaftForLake("unregistered-lake-owner"),null);
  console.info(JSON.stringify({seed:WORLD_SEED,owners:evidence}));
});
