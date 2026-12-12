import assert from "node:assert/strict";
import test from "node:test";
import { applyEvidencePin, evidenceAllowsPin, initialEvidenceClock, runEvidenceSafeSave } from "../src/evidence-clock.ts";
import { createCampaign } from "../src/campaign.ts";
import { focusCheckpointStore, residentFocusStorageKey } from "../src/resident-focus-storage.ts";

const campaign = createCampaign(1, "ADVISOR-0126-KERRAN");
const key = residentFocusStorageKey(campaign, "v5");
const receipt = { tick: 100, campaignId: campaign.id, seed: campaign.seed, foundation: "v5",
  walks: [{ code: "resident-fixture" }] };

function memoryStorage() {
  const values = new Map<string, string>();
  let writes = 0;
  return { values, get writes() { return writes; }, getItem: (k: string) => values.get(k) ?? null,
    setItem(k: string, value: string) { writes++; values.set(k, value); } };
}

test("movement save is scoped, writes no idle entry, and an empty checkpoint supersedes past feet", () => {
  const storage = memoryStorage();
  const store = focusCheckpointStore(storage, campaign, "v5");
  assert.deepEqual(store.load(), { kind: "empty" });
  assert.equal(store.save({ ...receipt, walks: [] }), "unchanged");
  assert.equal(storage.writes, 0);
  assert.equal(store.save(receipt), "saved");
  assert.equal(store.save(receipt), "unchanged");
  assert.equal(store.save({ ...receipt, tick: 99 }), "refused");
  assert.equal(store.save({ ...receipt, tick: 101, walks: [] }), "saved");
  assert.equal(storage.writes, 2);
  const reader = focusCheckpointStore(storage, campaign, "v5");
  assert.deepEqual(reader.load(), { kind: "found", receipt: { ...receipt, tick: 101, walks: [] } });
  assert.equal(focusCheckpointStore(storage, createCampaign(2, campaign.seed), "v5").load().kind, "empty");
  assert.equal(focusCheckpointStore(storage, campaign, "v6").load().kind, "empty");
});

test("movement save refuses changed writers, corruption, the wrong scope and storage errors", () => {
  const storage = memoryStorage();
  const first = focusCheckpointStore(storage, campaign, "v5");
  const second = focusCheckpointStore(storage, campaign, "v5");
  first.load(); second.load();
  assert.equal(first.save({ ...receipt, campaignId: "wrong" }), "refused");
  assert.equal(first.save(receipt), "saved");
  assert.equal(second.save({ ...receipt, tick: 200 }), "refused");
  const raw = storage.getItem(key)!;
  storage.setItem(key, raw.replace("resident-fixture", "changed-fixture"));
  const bad = focusCheckpointStore(storage, campaign, "v5");
  assert.equal(bad.load().kind, "invalid");
  assert.equal(bad.save(receipt), "refused");
  assert.notEqual(storage.getItem(key), raw, "do not overwrite the corrupt input");
  const denied = focusCheckpointStore({ getItem: () => null,
    setItem: () => { throw new Error("storage quota"); } }, campaign, "v5");
  denied.load();
  assert.equal(denied.save(receipt), "refused");
});

test("#1056 only a durable write bars a later pin; normal movement restores", () => {
  const storage = memoryStorage();
  const writer = focusCheckpointStore(storage, campaign, "v5");
  writer.load();
  const noop = runEvidenceSafeSave(initialEvidenceClock, () => writer.save({ ...receipt, walks: [] }));
  assert.equal(noop.result, "unchanged");
  assert.equal(evidenceAllowsPin(noop.state), true);
  const refused = runEvidenceSafeSave(noop.state, () => writer.save({ ...receipt, campaignId: "wrong" }));
  assert.equal(refused.result, "refused");
  assert.equal(evidenceAllowsPin(refused.state), true);
  assert.equal(storage.writes, 0);

  const saved = runEvidenceSafeSave(refused.state, () => writer.save(receipt));
  assert.equal(saved.result, "saved");
  assert.equal(evidenceAllowsPin(saved.state), false);
  assert.strictEqual(applyEvidencePin(saved.state, 8), saved.state);
  const nextSave = runEvidenceSafeSave(saved.state, () => writer.save({ ...receipt, tick: 101 }));
  assert.equal(nextSave.result, "saved", "normal writable sessions may keep saving");
  assert.equal(storage.writes, 2);
  assert.deepEqual(focusCheckpointStore(storage, campaign, "v5").load(),
    { kind: "found", receipt: { ...receipt, tick: 101 } });
});

test("#1056 pin during a delayed lock blocks resumed and stale writers after release", async () => {
  const storage = memoryStorage();
  const originalWriter = focusCheckpointStore(storage, campaign, "v5");
  originalWriter.load();
  assert.equal(originalWriter.save(receipt), "saved");
  const original = storage.getItem(key);
  let state = initialEvidenceClock;
  let releaseLock!: () => void;
  const lock = new Promise<void>(resolve => { releaseLock = resolve; });
  const delayedSave = lock.then(() => {
    const resumedWriter = focusCheckpointStore(storage, campaign, "v5");
    assert.equal(resumedWriter.load().kind, "found");
    return runEvidenceSafeSave(state, () => resumedWriter.save({ ...receipt, tick: 200, walks: [] }));
  });
  state = applyEvidencePin(state, 8);
  state = applyEvidencePin(state, undefined);
  releaseLock();
  assert.equal((await delayedSave).result, "blocked");
  assert.equal(runEvidenceSafeSave(state, () => originalWriter.save({ ...receipt, tick: 201 })).result, "blocked");
  assert.equal(storage.writes, 1, "only the original session wrote bytes");
  assert.equal(storage.getItem(key), original);
  assert.deepEqual(focusCheckpointStore(storage, campaign, "v5").load(), { kind: "found", receipt });
});
