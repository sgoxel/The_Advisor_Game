import assert from "node:assert/strict";
import { test } from "node:test";
import {
  commitWildlifeChase, createWildlifeChaseLedger, projectWildlifeChase,
  restoreWildlifeChaseLedger, wildlifeChaseStateAt,
  type WildlifeChaseDecision, type WildlifeChaseIdentity,
} from "../src/wildlife-chase-outcome.ts";

const seed = "ADVISOR-0126-ALDERWICK";
const startTick = 218641;
const scope = {campaignId: "campaign/a", seed, foundation: "world/v5"};
const empty = createWildlifeChaseLedger(scope);
function proposal(i: number, changes: Partial<WildlifeChaseIdentity> = {}): WildlifeChaseDecision {
  const identity = { eventId: "test-window/" + i, predatorId: "wolf/1", preyId: "rabbit/1",
    homeId: "warren/1", startTick, ...changes };
  return { identity, tick: identity.startTick, phase: "encounter", routes: {
    escape: { branch: "escape", event: identity, endTick: identity.startTick + 30, terminal: "original-home", ref: {version:"native-test-v1", id:identity.eventId+"/escape"} },
    caught: { branch: "caught", event: identity, endTick: identity.startTick + 4, terminal: "legal-contact", ref: {version:"native-test-v1", id:identity.eventId+"/caught"} },
  } };
}

// These are isolated Simulation fixtures, not proof of eligible production prey
// or certification by native terrain, route and possession authorities.
const passes = () => true;

test("both controlled branches require two legal route certificates and end correctly", () => {
  const checked: string[] = [];
  const escaped = commitWildlifeChase(empty, proposal(1), route => { checked.push(route.branch); return true; });
  assert.deepEqual(checked, ["escape", "caught"]);
  const caught = commitWildlifeChase(empty, proposal(2), passes);
  assert.equal(escaped.events[0].branch, "escape");
  assert.equal(caught.events[0].branch, "caught");
  assert.equal(wildlifeChaseStateAt(caught, "rabbit/1", startTick - 1), null);
  assert.equal(wildlifeChaseStateAt(caught, "rabbit/1", startTick + 3)?.state, "in-progress");
  assert.equal(wildlifeChaseStateAt(caught, "rabbit/1", startTick + 4)?.state, "absent");
  assert.equal(wildlifeChaseStateAt(caught, "rabbit/1", startTick + 40000)?.state, "absent");
  assert.equal(wildlifeChaseStateAt(escaped, "rabbit/1", startTick + 29)?.state, "in-progress");
  const home = wildlifeChaseStateAt(escaped, "rabbit/1", startTick + 30);
  assert.equal(home?.state, "returned-home");
  assert.equal(home?.event.homeId, "warren/1");
  assert.equal(home?.event.preyId, "rabbit/1");
  assert.equal(wildlifeChaseStateAt(caught, "rabbit/2", startTick + 40000), null);
});

test("missing prey proof, illegal branch, mismatched home/actors, non-encounter phase and wrong tick fail closed", () => {
  const p = proposal(1);
  for (const failed of ["escape", "caught"]) {
    assert.equal(commitWildlifeChase(empty, p, route => route.branch !== failed), empty);
  }
  const malformed = [
    { ...p, tick: startTick + 1 },
    { ...p, phase: "recover" },
    { ...p, identity: { ...p.identity, preyId: "" } },
    { ...p, identity: { ...p.identity, preyId: "wolf/1" } },
    { ...p, routes: { ...p.routes, escape: undefined } },
    { ...p, routes: { ...p.routes, escape: { ...p.routes.escape, terminal: "legal-contact" } } },
    { ...p, routes: { ...p.routes, caught: { ...p.routes.caught, endTick: startTick } } },
    { ...p, routes: { ...p.routes, caught: { ...p.routes.caught,
      event: { ...p.identity, homeId: "wrong-home" } } } },
    { ...p, routes: { ...p.routes, caught: { ...p.routes.caught,
      event: { ...p.identity, preyId: "other-rabbit" } } } },
  ];
  for (const bad of malformed) assert.equal(commitWildlifeChase(empty, bad as WildlifeChaseDecision,
    () => { throw new Error("structurally invalid proposals must not be certified"); }), empty);
});

test("same-tick observation, true remote focus and later return preserve Simulation truth", () => {
  for (const [i, end, finished] of [[1, 30, "returned-home"], [2, 4, "absent"]] as const) {
    const ledger = commitWildlifeChase(empty, proposal(i), passes);
    const near = projectWildlifeChase(ledger, "rabbit/1", startTick + 2, 20);
    // No frustum visibility input: a local focus change does not cancel detail.
    assert.equal(projectWildlifeChase(ledger, "rabbit/1", startTick + 2, 80).detailedAnimation, true);
    for (const metres of [1000, 1200, -1, NaN, Infinity]) {
      const remote = projectWildlifeChase(ledger, "rabbit/1", startTick + 2, metres);
      assert.equal(remote.detailedAnimation, false);
      assert.deepEqual(remote.coarse, near.coarse);
    }
    assert.deepEqual(projectWildlifeChase(ledger, "rabbit/1", startTick + 2, 20), near);
    const later = projectWildlifeChase(ledger, "rabbit/1", startTick + end, 1200);
    assert.equal(later.coarse?.state, finished);
    assert.deepEqual(projectWildlifeChase(ledger, "rabbit/1", startTick + end, 20), later);
  }
});

test("save/reopen preserves one exact outcome; duplicate, altered and conflicting history reject", () => {
  for (const i of [1, 2]) {
    const p = proposal(i), ledger = commitWildlifeChase(empty, p, passes);
    const snapshot = JSON.parse(JSON.stringify(ledger));
    const read = (_: typeof scope, ref: {version:string;id:string}) => Object.values(p.routes)
      .find(r => r.ref.version === ref.version && r.ref.id === ref.id) ?? null;
    const reopened = restoreWildlifeChaseLedger(scope, snapshot, read);
    assert.ok(reopened);
    assert.deepEqual(reopened, ledger);
    for (const replay of [p, proposal(i, { preyId: "candidate/2" }), proposal(i, { startTick: startTick + 500 })]) {
      assert.equal(commitWildlifeChase(reopened, replay, () => { throw new Error("may not reroll"); }), reopened);
    }
    assert.equal(restoreWildlifeChaseLedger({...scope, seed:"different-world"}, snapshot, read), null);
    assert.equal(restoreWildlifeChaseLedger({...scope,campaignId:"campaign/b"}, snapshot, read), null);
    assert.equal(restoreWildlifeChaseLedger({...scope,foundation:"world/v6"}, snapshot, read), null);
    assert.equal(restoreWildlifeChaseLedger(scope, {...snapshot,version:1}, read), null);
    const outcome = snapshot.events[0];
    assert.equal(restoreWildlifeChaseLedger(scope, {...snapshot,events:[{...outcome,endTick:outcome.endTick+18000}]}, read), null);
    for (const branch of ["escape","caught"] as const) {
      const invalid = {...outcome,routeRefs:{...outcome.routeRefs,[branch]:{...outcome.routeRefs[branch],version:"unknown"}}};
      assert.equal(restoreWildlifeChaseLedger(scope, {...snapshot,events:[invalid]}, read), null);
    }
    const remote = projectWildlifeChase(reopened, p.identity.preyId, startTick+2, 1300);
    assert.equal(remote.detailedAnimation,false);
    assert.deepEqual(remote.coarse,projectWildlifeChase(ledger,p.identity.preyId,startTick+2,30).coarse);
    assert.deepEqual(projectWildlifeChase(reopened,p.identity.preyId,outcome.endTick,30),
      projectWildlifeChase(ledger,p.identity.preyId,outcome.endTick,1300));
    assert.equal(restoreWildlifeChaseLedger(scope, { ...snapshot, events: [outcome, outcome] }, read), null);
    assert.equal(restoreWildlifeChaseLedger(scope, { ...snapshot, events: [{
      ...outcome, branch: i === 1 ? "caught" : "escape",
    }] }, read), null);
    assert.equal(restoreWildlifeChaseLedger(scope, { ...snapshot, events: [{ ...outcome, endTick: startTick }] }, read), null);
  }
});

test("an active chase reserves both actors; a caught actor cannot be chased again or become predator", () => {
  const caught = commitWildlifeChase(empty, proposal(2), passes);
  for (const p of [
    proposal(3, { startTick: startTick + 1, preyId: "rabbit/2" }),
    proposal(3, { startTick: startTick + 2, predatorId: "wolf/2" }),
    proposal(3, { startTick: startTick + 500 }),
    proposal(3, { startTick: startTick + 500, predatorId: "rabbit/1", preyId: "rabbit/2" }),
  ]) assert.equal(commitWildlifeChase(caught, p, passes), caught);
  const escaped = commitWildlifeChase(empty, proposal(1), passes);
  assert.equal(commitWildlifeChase(escaped, proposal(3, { startTick: startTick + 29 }), passes), escaped);
  assert.equal(commitWildlifeChase(escaped, proposal(3, { startTick: startTick + 30 }), passes).events.length, 2);
});

test("10,000 distinct eligible identities produce a deterministic near-half split", t => {
  const counts = { escape: 0, caught: 0 };
  for (let i = 0; i < 10000; i++) {
    const p = proposal(i, { startTick: startTick + i, predatorId: "wolf/" + i % 200,
      preyId: "rabbit/" + i % 300 });
    const a = commitWildlifeChase(empty, p, passes);
    assert.deepEqual(commitWildlifeChase(empty, p, passes), a);
    counts[a.events[0].branch]++;
  }
  t.diagnostic(JSON.stringify(counts));
  assert.ok(Math.abs(counts.escape / 10000 - 0.5) <= 0.02);
});
