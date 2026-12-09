import assert from "node:assert/strict";
import { test } from "node:test";
import { localDayIndex, tickAtLocalTime } from "../src/clock.ts";
import { dogWalkStart, domesticDogAt, domesticDogPresentationAt, resolveDomesticDog, type DogGround } from "../src/domestic-dog.ts";
import { villages } from "../src/geography.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { greatCircleDistance, positionToEnu, sourceToLonLat, wrapSourceX } from "../src/planet.ts";
import { settlementHomeFor } from "../src/settlement-exterior.ts";
import { domesticDogForSettlementHome, seededDogHousehold } from "../src/world-domestic-dog.ts";
import { finalSurfaceAt, resolvedSettlementHomeDoorFor } from "../src/world.ts";

const place = villages[0], index = 37;
function fixedFixture() {
  const home = seededDogHousehold(place, index), door = resolvedSettlementHomeDoorFor(place, index);
  assert.ok(home && door);
  const plot = settlementHomeFor(place, index);
  assert.equal(home.ownerId, plot.ownerId);
  assert.equal(home.homeId, plot.id);
  assert.notDeepEqual(home.home, door);
  const units = sourceUnitsPerMetreAt(door.z), s = Math.sin(home.facingRad), c = Math.cos(home.facingRad);
  const endpoint = (sideM: number, frontM: number) => ({
    x: wrapSourceX(door.x + (frontM * s + sideM * c) * units.x),
    z: door.z + (frontM * c - sideM * s) * units.z,
  });
  // Fixed controlled route attached to one real owned doorway; no route or event search.
  const route = [home.home, endpoint(0, 2.3), endpoint(0, 3.3), endpoint(1.5, 4.3)];
  // This narrow segment is a controlled clearance certificate, not emitted building evidence.
  const certifies: DogGround["certifies"] = (a, b, radius) => {
    assert.equal(radius, .45);
    return Math.hypot(wrapSourceX(b.x - a.x) / units.x, (b.z - a.z) / units.z) <= .50001;
  };
  const record = { id: "fixture-dog", ownerId: home.ownerId, homeId: home.homeId, settlementId: home.settlementId };
  return { home, record, route, certifies };
}

test("one registered dog leaves and returns to the exact SEED home at fixed Fantasy ticks", () => {
  const f = fixedFixture(), build = () => domesticDogForSettlementHome(place, index, f.record, f.route, f.certifies);
  const dog = build(), reloaded = build();
  assert.ok(dog && reloaded);
  const day = 3, tick = (s: number) => tickAtLocalTime(day, s, dog.lon);
  const start = dogWalkStart(dog, localDayIndex(tick(43200), dog.lon), "morning");
  const endpoint = dog.lane.at(-1)!;
  assert.ok(endpoint.distance > 3.9 && endpoint.distance < 4.1);
  const duration = Math.ceil(endpoint.distance / 1.25);
  const ticks = [-1, 0, 2, duration, duration + 18, 2 * duration + 17, 2 * duration + 18].map(t => tick(start + t));
  const states = ticks.map(t => domesticDogAt(dog, t));
  assert.deepEqual(states.map(s => s.action), ["home", "outbound", "outbound", "sniff", "returning", "returning", "home"]);
  assert.deepEqual(states[0], states[6]);
  assert.ok(greatCircleDistance(states[0].position, states[3].position) > 3.5);
  assert.deepEqual(states[3].position, states[4].position, "turnaround does not teleport");
  const localDay = localDayIndex(tick(43200), dog.lon);
  assert.equal(domesticDogAt(dog, tick(dogWalkStart(dog, localDay, "afternoon") + 1)).action, "outbound");
  for (const t of [0, duration + 18]) {
    const a = domesticDogAt(dog, tick(start + t)), b = domesticDogAt(dog, tick(start + t + 1));
    const delta = positionToEnu(b.position, a.position);
    const projected = delta.east * Math.sin(a.bearing) + delta.north * Math.cos(a.bearing);
    assert.ok(projected > .99 * Math.hypot(delta.east, delta.north) && projected > .9,
      "each walking direction faces its actual next step");
  }
  assert.ok(states.every(s => s.code === dog.code && s.ownerId === f.record.ownerId));
  assert.equal(states[0].position.elevation, finalSurfaceAt(f.home.home.x, f.home.home.z).surfaceHeight);
  for (const i of [6, 3, 0, 4, 2, 5, 1]) assert.deepEqual(domesticDogAt(reloaded, ticks[i]), states[i]);
  assert.deepEqual(domesticDogAt(dog, tick(86399)), domesticDogAt(dog, tick(86400)));
  const noon = domesticDogAt(dog, tick(43200));
  assert.deepEqual(noon.position, { ...sourceToLonLat(f.home.home.x, f.home.home.z), elevation: states[0].position.elevation });
  assert.throws(() => domesticDogAt(dog, -1), RangeError);
});

test("wrong ownership, no pet record or incomplete continuous clearance admit no dog", () => {
  const { record, route, certifies } = fixedFixture();
  for (const invalid of [null, { ...record, ownerId: "other" }, { ...record, homeId: "other" },
    { ...record, settlementId: "other" }, { ...record, id: "" }]) {
    assert.equal(domesticDogForSettlementHome(place, index, invalid, route, certifies), null);
  }
  assert.equal(domesticDogForSettlementHome(place, index, record, route, null), null);
  assert.equal(domesticDogForSettlementHome(place, index + 1, record, route, certifies), null);
  const barrier = route[0].z + (route[1].z - route[0].z) * .17;
  assert.equal(domesticDogForSettlementHome(place, index, record, route,
    (a, b, r) => certifies(a, b, r) && !(a.z < barrier && b.z > barrier)), null,
  "the canonical ground endpoints are both valid, but the occupied span is not");
});

test("route and seed evidence stay bounded; unknown and over-grade stations fail closed", () => {
  const { home, route, record, certifies } = fixedFixture();
  const ground = { at: () => ({ elevation: 42, grade: 0 }), certifies };
  const build = (seed: string, dogRoute = route, dogGround: DogGround = ground) =>
    resolveDomesticDog(home, record, dogRoute, dogGround, seed, "test-generation");
  assert.notEqual(build("seed-1")!.code, build("seed-2")!.code);
  assert.equal(build(""), null);
  assert.equal(build("seed", route.slice(1)), null);
  assert.equal(build("seed", [...route.slice(0, 2), route[1], ...route.slice(2)]), null);
  assert.equal(build("seed", [route[0], { ...route[1], x: route[1].x + 9000 }]), null);
  assert.equal(build("seed", route, { ...ground, at: () => null }), null);
  assert.equal(build("seed", route, { ...ground, at: () => ({ elevation: 42, grade: .9 }) }), null);
});


test("fractional render samples follow the fixed certified lane and preserve integer authority",()=>{
  const {record,route,certifies}=fixedFixture();
  const dog=domesticDogForSettlementHome(place,index,record,route,certifies)!;
  const tick=(s:number)=>tickAtLocalTime(3,s,dog.lon), start=dogWalkStart(dog,localDayIndex(tick(43200),dog.lon),"morning");
  const end=dog.lane.at(-1)!;
  const duration=Math.ceil(end.distance/1.25);
  for(const t of [start+2,start+duration+18,start+2*duration+17]){
    const list=Array.from({length:16},(_,i)=>domesticDogPresentationAt(dog,tick(t),i/16));
    assert.deepEqual(list[0].state,domesticDogAt(dog,tick(t)));
    assert.ok(list.every(v=>v.state.action===list[0].state.action));
    for(let i=1;i<list.length;i++){
      const distance=greatCircleDistance(list[i].state.position,list[i-1].state.position);
      assert.ok(distance>0&&distance<.081);
      assert.ok(list[i].travelM>list[i-1].travelM);
    }
    assert.deepEqual(domesticDogPresentationAt(dog,tick(t),.25),list[4]);
  }
  assert.throws(()=>domesticDogPresentationAt(dog,tick(start),1),RangeError);
  assert.throws(()=>domesticDogPresentationAt(dog,tick(start),NaN),RangeError);
});
