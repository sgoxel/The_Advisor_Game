import assert from "node:assert/strict";
import test from "node:test";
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
