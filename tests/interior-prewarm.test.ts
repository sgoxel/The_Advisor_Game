import test from "node:test";
import assert from "node:assert/strict";
import { InteriorPrewarmResidency, rectangularInteriorDistanceSquaredM as d, selectInteriorPrewarm as s } from "../src/interior-prewarm.ts";
test("front, side and rear share the five-metre proximity rule",()=>{
  for(const [x,z] of [[8,0],[-8,0],[0,14],[0,-14]]) assert.equal(d(x,z,[4,10],"exterior-wall"),16);
  assert.equal(d(10,0,[4,10],"exterior-wall"),36);
  assert.equal(d(7,14,[4,10],"exterior-wall"),25);
});
test("underground preparations are anchored only to the surface entrance area",()=>{
  assert.equal(d(0,0,[1,2],"surface-entrance"),0);
  assert.equal(d(0,40,[1,2],"surface-entrance"),1444);
});
test("gates strictly below 5 m, deterministic and at most one pending",()=>{
  const a={interiorId:"a",distanceSquaredM:16,mayPrepare:true,preparation:"missing" as const};
  const b={...a,interiorId:"b"};
  assert.equal(s("ground-fps",false,[b,a]),a);
  assert.equal(s("ground-fps",true,[a]),undefined);
  for(const view of ["map","globe","roof"] as const) assert.equal(s(view,false,[a]),undefined);
  for(const distanceSquaredM of [25,36,Infinity,NaN,-1]) assert.equal(s("ground-fps",false,[{...a,distanceSquaredM}]),undefined);
  assert.equal(s("ground-fps",false,[{...a,preparation:"pending"},b]),undefined);
  assert.equal(s("ground-fps",false,[{...a,mayPrepare:false},b]),b);
});

const home = { interiorId: "home", recipeVersion: "1", distanceSquaredM: 16, mayPrepare: true };
const cave = { ...home, interiorId: "cave", distanceSquaredM: 20 };

test("foreground budget, view and single-flight prevent background preparation from competing", async () => {
  const pool = new InteriorPrewarmResidency<string>();
  pool.setCampaign("Kerran");
  let calls = 0, release: (value: string) => void = () => assert.fail("not started");
  const prepare = () => {
    calls++;
    return new Promise<string>(resolve => { release = resolve; });
  };
  assert.equal(pool.request("map", [home], () => assert.fail("view should gate budget"), prepare), undefined);
  assert.equal(pool.request("ground-fps", [home], () => false, prepare), undefined);
  const done = pool.request("ground-fps", [home, cave], () => true, prepare);
  assert.ok(done);
  assert.equal(pool.request("ground-fps", [cave], () => true, prepare), undefined);
  assert.equal(pool.readyPlan(home.interiorId, "1"), undefined);
  await Promise.resolve();
  assert.equal(calls, 1);
  release("prepared home");
  await done;
  assert.equal(pool.readyPlan("home", "1"), "prepared home");
  assert.equal(pool.readyPlan("cave", "1"), undefined);
  assert.equal(pool.request("ground-fps", [cave, home], () => true, prepare), undefined);
});

test("an obsolete campaign result is discarded without oversubscribing the worker", async () => {
  const pool = new InteriorPrewarmResidency<string>();
  pool.setCampaign("A");
  let release: (value: string) => void = () => assert.fail("not started");
  const done = pool.request("ground-fps", [home], () => true, () =>
    new Promise<string>(resolve => { release = resolve; }));
  await Promise.resolve();
  pool.setCampaign("B");
  pool.setCampaign("A");
  assert.equal(pool.request("ground-fps", [home], () => true, () => "new"), undefined);
  release("old");
  await done;
  assert.equal(pool.readyPlan("home", "1"), undefined);
  await pool.request("ground-fps", [home], () => true, ({ campaignSeed }) => campaignSeed);
  assert.equal(pool.readyPlan("home", "1"), "A");
});

test("version changes, evictions and failures cannot expose a plan under another key", async () => {
  const pool = new InteriorPrewarmResidency<string>();
  pool.setCampaign("A");
  const budget = () => true;
  const plan = ({ campaignSeed, interiorId, recipeVersion }: {
    campaignSeed: string; interiorId: string; recipeVersion: string;
  }) => `${campaignSeed}:${interiorId}:${recipeVersion}`;
  await pool.request("ground-fps", [home], budget, plan);
  const before = pool.readyPlan("home", "1");
  assert.equal(before, "A:home:1");
  await pool.request("ground-fps", [cave], budget, () => { throw new Error("no source"); });
  assert.equal(pool.readyPlan("cave", "1"), undefined);
  assert.equal(pool.failedReason("cave","1"),"no source");
  assert.equal(pool.failedReason("cave","2"),undefined);
  assert.equal(pool.failedReason("home","1"),undefined);
  assert.equal(pool.readyPlan("home", "1"), before);
  assert.equal(pool.request("ground-fps", [cave], budget, plan), undefined);
  await pool.request("ground-fps", [{ ...cave, recipeVersion: "2" }], budget, plan);
  assert.equal(pool.readyPlan("cave", "2"), "A:cave:2");
  assert.equal(pool.failedReason("cave","1"),undefined);
  assert.equal(pool.readyPlan("home", "1"), undefined);
  await pool.request("ground-fps", [home], budget, plan);
  assert.equal(pool.readyPlan("home", "1"), before);
});
