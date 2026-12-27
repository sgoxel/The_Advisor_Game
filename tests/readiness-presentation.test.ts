import test from "node:test";
import assert from "node:assert/strict";
import { terrainProgressText, terrainLoadingMessage, residentFactSuffix, terrainDetailLabel, initialWorldReady, initialLoadingTimeoutStatus, zoomPreparationLabel } from "../src/readiness-presentation.ts";

test("terrain percentage never asserts resident or full interaction readiness", () => {
  assert.equal(terrainProgressText(0), "Terrain 0%");
  assert.equal(terrainProgressText(99), "Terrain 99%");
  assert.equal(terrainProgressText(100), "Terrain 100%");
  assert.equal(terrainProgressText(150), "Terrain 100%");
  assert.equal(terrainLoadingMessage(99, "Paving the roads…"), "Paving the roads…");
  assert.equal(terrainLoadingMessage(100, "Waking the advisors…"),
    "Terrain ready. Resident information loads separately.");
});

test("resident fact status distinguishes exact query absence, pending and ready", () => {
  assert.equal(residentFactSuffix(false, false), "");
  assert.equal(residentFactSuffix(false, true), "");
  assert.equal(residentFactSuffix(true, false), " · residents pending");
  assert.equal(residentFactSuffix(true, true), " · residents ready");
});

test("coherent preview still reports detail as refining until current view is settled", () => {
  assert.equal(terrainDetailLabel(false, false), "preparing terrain");
  assert.equal(terrainDetailLabel(false, true), "preparing terrain");
  assert.equal(terrainDetailLabel(true, false), "refining detail");
  assert.equal(terrainDetailLabel(true, true), "ready");
});

test("coherent preview is interactive but never completes initial world loading before required detail and resident facts", () => {
  assert.equal(initialWorldReady(false, false, false, false), false);
  assert.equal(initialWorldReady(true, false, false, false), false,
    "a coherent terrain preview is not completed 3D scenery");
  assert.equal(initialWorldReady(true, true, true, false), false,
    "resident facts still pending cannot complete initial loading");
  assert.equal(initialWorldReady(true, true, true, true), true,
    "first required resident facts and mandatory geometry are ready");
  assert.equal(initialWorldReady(true, true, false, false), true,
    "a zoom level with no resident query may finish after terrain detail settles");
  assert.equal(initialWorldReady(false, true, true, true), false,
    "neither resident data nor detail can stand in for coherent terrain");
});

test("a bounded resident answer is never labelled as a settled population", () => {
  // Every resident in a budgeted answer is exact, but the set is not the whole
  // view, so the status must not read like a complete population. This is the
  // label that keeps a bounded crowd honest instead of looking like proof.
  assert.equal(residentFactSuffix(true, true, true), " · residents ready (bounded)");
  assert.equal(residentFactSuffix(true, true, false), " · residents ready");
  assert.equal(residentFactSuffix(true, false, true), " · residents pending",
    "a bounded marker never turns an unfinished query into a ready one");
  assert.equal(residentFactSuffix(false, true, true), "");
});

test("the startup timeout names only outstanding work and never marks unfinished terrain complete", () => {
  assert.deepEqual(initialLoadingTimeoutStatus(false, false), {
    message: "Opening the map while terrain detail loads…",
  });
  assert.deepEqual(initialLoadingTimeoutStatus(false, true), {
    message: "Opening the map while terrain detail and resident information load…",
  });
  assert.deepEqual(initialLoadingTimeoutStatus(true, true), {
    message: "Opening the map while resident information loads…",
  });
  assert.deepEqual(initialLoadingTimeoutStatus(true, false, true), {
    message: "Opening the map while first-person view loads…",
  });
  assert.deepEqual(initialLoadingTimeoutStatus(true, false), {
    message: "Opening the map while initial readiness is unconfirmed…",
  });
});

test("a zoom handoff reports which requested terrain is still being prepared", () => {
  assert.equal(zoomPreparationLabel(1, 0, false), "Preparing local map…");
  assert.equal(zoomPreparationLabel(0, 1, false), "Preparing globe view…");
  assert.equal(zoomPreparationLabel(0.6, 0, true), undefined);
  assert.equal(zoomPreparationLabel(1, 1, false), undefined, "no false handoff after reversing");
  assert.equal(zoomPreparationLabel(0.8, 0.8005, false), undefined);
});
