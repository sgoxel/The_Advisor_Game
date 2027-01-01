import test from "node:test";
import assert from "node:assert/strict";
import {createNativeEvidenceCache} from "../src/wolf-native-evidence-cache.ts";
import {tileForPosition} from "../src/world-core.ts";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {villages} from "../src/geography.ts";
const revision={seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,meshRecipe:"test",assetRevision:"test",worldEpoch:"test"};
const tile=tileForPosition(villages[0].x,villages[0].z);
test("departing sole local consumer cancels pending work but not physical lease",()=>{
 const c=createNativeEvidenceCache(revision),r=c.request([tile],"rabbit/a");
 assert.ok("key" in r);const l=c.leaseNext(1);assert.ok(l);assert.equal(c.release(r.key,"rabbit/foreign"),false);
 assert.equal(c.release(r.key,"rabbit/a"),true);assert.equal(c.status(r.key),"missing");assert.equal(c.stats().active,l.ticket);
 assert.equal(c.leaseNext(2),null);assert.equal(c.retire(l.ticket),true);assert.equal(c.leaseNext(3),null);
});
test("same exact group pinned by an existing owner cannot be cancelled by rabbit",()=>{
 const c=createNativeEvidenceCache(revision),r=c.request([tile],"rabbit/a");assert.ok("key" in r);
 assert.deepEqual(c.request([tile]),r);assert.equal(c.release(r.key,"rabbit/a"),false);
 assert.equal(c.status(r.key),"pending");assert.ok(c.leaseNext(1));assert.equal(c.stats().queued,1);
});
test("shared group remains until both local consumers depart",()=>{
 const c=createNativeEvidenceCache(revision),r=c.request([tile],"rabbit/a");assert.ok("key" in r);
 assert.deepEqual(c.request([tile],"rabbit/b"),r);assert.equal(c.release(r.key,"rabbit/a"),false);
 assert.equal(c.status(r.key),"pending");assert.equal(c.release(r.key,"rabbit/b"),true);assert.equal(c.leaseNext(1),null);
});
