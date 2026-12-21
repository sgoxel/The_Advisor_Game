import assert from "node:assert/strict";
import test from "node:test";
import {createDebugMode,inspectDoorMode,holdTemporaryDoor} from "../src/debug-mode.ts";

test("Debug Mode is off for a new session and overrides only explicit real game portals",()=>{
  const session=createDebugMode(),events:boolean[]=[];
  session.subscribe(on=>events.push(on));
  assert.equal(inspectDoorMode(false,session.enabled,true),"denied");
  session.setEnabled(true);session.setEnabled(true);
  assert.equal(inspectDoorMode(false,session.enabled,true),"debug");
  assert.equal(inspectDoorMode(false,session.enabled,false),"denied");
  assert.equal(inspectDoorMode(true,session.enabled,true),"normal");
  assert.equal(createDebugMode().enabled,false);
  session.setEnabled(false);
  assert.equal(inspectDoorMode(false,session.enabled,true),"denied");
  assert.deepEqual(events,[true,false]);
});

test("turning Debug Mode off retains only safe egress through an already-open temporary door",()=>{
  assert(holdTemporaryDoor(true,false,true,true));
  assert(!holdTemporaryDoor(true,false,true,false));
  assert(!holdTemporaryDoor(true,false,false,true));
  assert(holdTemporaryDoor(true,true,true,false));
  assert(holdTemporaryDoor(false,false,true,false));
});
