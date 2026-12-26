import assert from "node:assert/strict";
import test from "node:test";
import { villages } from "../src/geography.ts";
import { LazySimulation, residentAt } from "../src/simulation.ts";
import { ResidentQueryQueue, residentViewportDistance, residentViewSearchWindow,
  RESIDENT_ACTOR_FIRST_LOOK_BUDGET, RESIDENT_ACTOR_SCAN_BUDGET, type ResidentViewport } from "../src/resident-query.ts";
import { SOURCE_PRESENTATION_POLE_DISTANCE } from "../src/planet.ts";

const tick = 36274242, place = villages[0], limit = 8,
  budget = RESIDENT_ACTOR_FIRST_LOOK_BUDGET,
  old = { x: -48952.123292586046, z: 11611.631580568626, radius: 6.851425245507681 },
  viewport: ResidentViewport = { x: -48949.06789251967, z: 11610.278793849777,
    halfWidth: .76 * 1920 / 1080, halfDepth: .76 / Math.sin(Math.PI / 3), yaw: -.22 },
  freshRadius = 8.47602802392531, viewportRadius = 1.843113003017339;
const request = (view: ResidentViewport, radius = freshRadius) => ({
  x: view.x, z: view.z, radius, limit, actors: true, placeCode: place.code, viewport: view,
});
test("same-tick pan invalidates close-up priority while preserving the existing broad prefetch window", () => {
  assert.equal(budget, 32); assert.equal(RESIDENT_ACTOR_SCAN_BUDGET, 160);
  const first = residentViewSearchWindow(undefined, request({ ...viewport, x: old.x, z: old.z }, old.radius), viewportRadius),
    second = residentViewSearchWindow(first, request(viewport), viewportRadius);
  assert.equal(second.x, old.x); assert.equal(second.z, old.z); assert.equal(second.radius, old.radius);
  assert.deepEqual(second.viewport, viewport); assert.notEqual(second.key, first.key);
  assert.equal(residentViewSearchWindow(second, request({ ...viewport, x: viewport.x + .01 }), viewportRadius), second);
  assert.notEqual(residentViewSearchWindow(second, request({ ...viewport, yaw: 0 }), viewportRadius).key, second.key);
  const queue = new ResidentQueryQueue(2400, 24);
  queue.offer({ ...first, tick });
  const firstJob = queue.take()!;
  assert.ok(queue.complete(firstJob.id, { residents: [], query: { settlements: 1, candidateResidents: 32,
    evaluatedResidents: 32, returnedResidents: 0, bounded: true } }, tick));
  assert.equal(queue.readyFor(first.key, tick), true);
  queue.offer({ ...second, tick }); assert.equal(queue.readyFor(second.key, tick), false);
  assert.equal(queue.take()!.key, second.key);
  // Non-actor inspectors keep their original broad key reuse; the narrower
  // priority hint does not apply to unrelated query modes.
  const inspector = residentViewSearchWindow(undefined, { ...old, placeCode: place.code, actors: false, limit: 24 }, viewportRadius);
  assert.equal(residentViewSearchWindow(inspector, { ...request(viewport), actors: false, viewport: undefined, limit: 24 }, viewportRadius), inspector);
});

test("actual Edaston old and fresh bounded queries miss the camera; viewport priority admits the original real resident", () => {
  const sim = new LazySimulation(); sim.setFocus(place); sim.advance(tick);
  const run = (x: number, z: number, radius: number, view?: ResidentViewport) => {
    const output = sim.focusedResidents(x, z, radius, limit, undefined, true, undefined, () => {}, () => {},
      view ? { evaluations: budget, viewport: view } : budget);
    assert.ok(sim.stats.query.evaluatedResidents <= budget); assert.equal(sim.stats.query.bounded, true);
    assert.equal(new Set(output.map(r => r.code)).size, output.length);
    return output;
  };
  const oldRows = run(old.x, old.z, old.radius), fresh = run(viewport.x, viewport.z, freshRadius);
  assert.deepEqual(oldRows.filter(r => r.grounded && !r.indoors).map(r => r.index), [39,40,41,43,56,64]);
  assert.ok(!oldRows.some(r => r.index === 1) && !fresh.some(r => r.index === 1));
  assert.ok(!oldRows.some(r => r.grounded && !r.indoors && residentViewportDistance(viewport,r.x,r.z) <= 1));
  const prio = run(old.x, old.z, old.radius, viewport),
    edaston = prio.find(r => r.index === 1);
  assert.ok(edaston && edaston.grounded && !edaston.indoors && edaston.task === "Trading");
  assert.deepEqual(edaston, residentAt(place, 1, tick));
  assert.equal(residentViewportDistance(viewport, edaston.x, edaston.z), 0);
  for (const row of prio) {
    const known = oldRows.find(r=>r.code===row.code) ?? fresh.find(r=>r.code===row.code);
    if(known) assert.deepEqual(row,known);
  }
  const panned = {...viewport, x:-48951.55263052776,z:11611.018213525163},
    panRows = run(old.x,old.z,old.radius,panned);
  const visible = panRows.find(r=>r.index===64);
  assert.ok(visible && visible.grounded && !visible.indoors);
  assert.deepEqual(visible,residentAt(place,64,tick)); assert.equal(residentViewportDistance(panned,visible.x,visible.z),0);
  // The priority hint is not an actor or visibility authority: an actual
  // remote empty view returns no invented rows, even with the same actor cap.
  const empty={...viewport,x:0,z:SOURCE_PRESENTATION_POLE_DISTANCE-1};
  assert.deepEqual(sim.focusedResidents(empty.x,empty.z,16,limit,undefined,true,undefined,()=>{},()=>{},
    {evaluations:budget,viewport:empty}),[]);
  assert.equal(sim.stats.query.evaluatedResidents,0);
});
