import assert from "node:assert/strict";
import test from "node:test";
import {gazelleSceneVisualKey,GAZELLE_VISUAL_SAMPLE_MS} from "../src/gazelle-scene.ts";
import {GAZELLE_IDLE_PREVIEW_LIMIT} from "../src/gazelle-idle-preview.ts";
import {GAZELLE_FORAGE_PREVIEW_LIMIT} from "../src/gazelle-forage-preview.ts";
import {gazelleRegistryLookup} from "../src/gazelle-worker.ts";
import {gazelleStateAt,GAZELLE_TERRITORY_LEVEL} from "../src/gazelle-herd.ts";
import {WORLD_SEED,WORLD_FOUNDATION_VERSION} from "../src/config.ts";
import {canonicalCell} from "../src/planet.ts";
import {tickAtLocalTime} from "../src/clock.ts";

test("scene presentation selects actual native grazing/rest and never overwrites reactive or walking phases",()=>{
 const point={lon:-2.840048749607889,lat:.6294588751800733};
 const id=canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id;
 const herd=gazelleRegistryLookup({id,point,seed:WORLD_SEED}).herd;assert(herd?.members.length===5);
 for(const member of herd.members){
  const code=member.code,t=(s:number)=>tickAtLocalTime(3,s,member.position.lon);
  let start=5*3600;while(start<6*3600&&gazelleStateAt(member,t(start)).action!=="walk")start++;
  assert(start<6*3600);
  const walking=gazelleStateAt(member,t(start+1)),feeding=gazelleStateAt(member,t(start+4)),resting=gazelleStateAt(member,t(23*3600));
  assert.equal(walking.action,"walk");assert.equal(feeding.action,"graze");assert.equal(resting.action,"rest");
  assert.match(gazelleSceneVisualKey("hero","graze",feeding.action,false,code,1)!,/^forage-/);
  assert.match(gazelleSceneVisualKey("hero","upright",resting.action,false,code,1)!,/^idle-/);
  assert.equal(gazelleSceneVisualKey("hero","upright",resting.action,false,code,1,Math.PI/4),"gaze--45","clockwise world turn reverses model-local yaw");
  assert.equal(gazelleSceneVisualKey("hero","upright",resting.action,false,code,1,-Math.PI/4),"gaze-45");
  assert.equal(gazelleSceneVisualKey("hero","walk-1",walking.action,false,code,1),null);
  assert.equal(gazelleSceneVisualKey("hero","upright",walking.action,false,code,1),null,"walking without a focus gait remains stock, never idle");
  assert.equal(gazelleSceneVisualKey("hero","upright","rest",true,code,1,Math.PI/4),null,"blocked reaction isn't rest");
  assert.equal(gazelleSceneVisualKey("hero","graze","graze",true,code,1),null);
  assert.equal(gazelleSceneVisualKey("close","graze",feeding.action,false,code,1),null);
  assert.equal(gazelleSceneVisualKey("close","upright",resting.action,false,code,1),null);
 }
});
test("200ms presentation sample admits only bounded existing visual keys",()=>{
 assert.equal(GAZELLE_VISUAL_SAMPLE_MS,200);
 const keys=new Set<string>();
 for(let i=0;i<2000;i++){
  const second=i*GAZELLE_VISUAL_SAMPLE_MS/1000,code="native-herd/"+(i%7);
  keys.add(gazelleSceneVisualKey("hero","upright","rest",false,code,second,0)!);
  keys.add(gazelleSceneVisualKey("hero","graze","graze",false,code,second)!);
  keys.add(gazelleSceneVisualKey("hero","upright","rest",false,code,second,Math.sin(i)*Math.PI)!);
 }
 assert(!keys.has(undefined!));assert(keys.size<=GAZELLE_IDLE_PREVIEW_LIMIT+GAZELLE_FORAGE_PREVIEW_LIMIT);
 assert([...keys].some(k=>k.startsWith("idle-")));assert([...keys].some(k=>k.startsWith("gaze-")));assert([...keys].some(k=>k.startsWith("forage-")));
});
