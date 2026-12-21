import assert from "node:assert/strict";
import test from "node:test";
import {planResidenceRooms} from "../src/residence-room-plan.ts";

test("authored one-floor rooms share openings and stable distinct per-home leaf IDs", () => {
  const first = planResidenceRooms("Kerran/HOME/42", 1, 3, 2.78, 8.78, 2.63);
  assert.ok(first);
  assert.equal(first.rooms.length, 3);
  assert.equal(first.partitions.length, 2);
  assert.equal(first.rooms[0].near, 0);
  assert.equal(first.rooms.at(-1)?.far, 8.78);
  for (const [index, partition] of first.partitions.entries()) {
    assert.deepEqual(partition.rooms, [first.rooms[index].id, first.rooms[index+1].id]);
    assert.equal(first.rooms[index].far, first.rooms[index+1].near);
    assert.equal(partition.z, first.rooms[index].far);
    assert.equal(partition.floor, 0);
    assert.equal(partition.opening.right - partition.opening.left, 1);
    assert.equal(partition.opening.height, 2.1);
  }
  const keys = first.partitions.map(p=>p.doorKey);
  assert.equal(new Set(keys).size, 2);
  assert.deepEqual(planResidenceRooms("Kerran/HOME/42", 1, 3, 2.78, 8.78, 2.63), first);
  assert.ok(planResidenceRooms("Kerran/HOME/43", 1, 3, 2.78, 8.78, 2.63)?.partitions.every(p=>!keys.includes(p.doorKey)));
});

test("single-room, undersized and multistorey envelopes safely keep the prior shell", () => {
  assert.equal(planResidenceRooms("shack", 1, 1, 2.78, 8.78, 2.63), undefined);
  assert.equal(planResidenceRooms("shallow", 1, 3, 2.78, 6.4, 2.63), undefined);
  assert.equal(planResidenceRooms("stairs", 2, 3, 3.78, 8.78, 2.63), undefined);
  assert.equal(planResidenceRooms("no-plan", 1, undefined, 2.78, 8.78, 2.63), undefined);
});
