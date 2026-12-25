import assert from "node:assert/strict";
import test from "node:test";
import { createDebugLog, formatDebugLog } from "../src/debug-log.ts";

test("closed session keeps newest bounded records in insertion order", () => {
  let tick = 0;
  const log = createDebugLog(2, () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)));
  log.record("loading-started");
  log.record("renderer-webgpu");
  log.record("controls-ready");
  assert.deepEqual(log.snapshot().map(e => [e.kind, e.time]), [
    ["renderer-webgpu", "2026-01-01T00:00:01.000Z"],
    ["controls-ready", "2026-01-01T00:00:02.000Z"],
  ]);
});
test("unknown codes, raw payloads and unrecognised build strings never appear", () => {
  const log = createDebugLog();
  for (const raw of ["toString", "__proto__", "/home/private/secret", { kind: "runtime-error", detail: "token" }]) {
    assert.equal(log.record(raw), false);
  }
  assert.equal(log.record("runtime-error"), true);
  const result = formatDebugLog(log.snapshot(), {
    version: "1.2.3", shortSha: "abcdef0", fullSha: "private", builtAt: "", repoUrl: "private",
  });
  assert.match(result, /Build 1\.2\.3 \(abcdef0\)/);
  assert.match(result, /\[ERROR\] Browser runtime error/);
  assert.doesNotMatch(result, /private|token|secret/);
});


test("residence entry diagnostics include only bounded native identity, entrance and allowlisted reason",()=>{
 const log=createDebugLog(),id="ADVISOR-0126-ALDERWICK/v5/F/0/RESIDENCE/1643";
 assert.equal(log.recordResidenceFailure(id,-49363.3899529,20831.4486909,"No compatible residence entry plan"),true);
 assert.equal(log.recordResidenceFailure(id,0,0,"private token"),false);
 assert.equal(log.recordResidenceFailure("bad\nsecret",0,0,"Interior plan rejected"),false);
 assert.equal(log.recordResidenceFailure(id,Infinity,0,"Interior plan rejected"),false);
 assert.equal(log.snapshot().length,1);
 assert.match(formatDebugLog(log.snapshot()),/home=ADVISOR-0126-ALDERWICK.*entrance=-49363.389953,20831.448691/);
 assert.doesNotMatch(formatDebugLog(log.snapshot()),/secret|token/);
});
