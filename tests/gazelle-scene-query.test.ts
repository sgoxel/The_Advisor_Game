import assert from "node:assert/strict";
import test from "node:test";
import type { GazelleHerd } from "../src/gazelle-herd.ts";
import { createGazelleSceneQuery, gazelleCellAt, gazelleTerritoriesNear, GAZELLE_VISIBLE_LIMIT } from "../src/gazelle-scene-query.ts";
import { cubeFaceToUnit, greatCircleDistance, unitToLonLat } from "../src/planet.ts";

const N=2**11;
const facePoint=(u:number,v:number)=>unitToLonLat(cubeFaceToUnit(0,2*u/N-1,2*v/N-1));
const herd=(p:ReturnType<typeof facePoint>,tag:string,count=1):GazelleHerd=>({
  code:tag,territory:gazelleCellAt(p).id,anchor:{...p,elevation:28},members:Array.from({length:count},(_,i)=>({
    code:tag+i,position:{...p,elevation:28},yaw:0,
  })),
});

for(const seam of [1024,N]){
  test(`fixed same-tick gaze across ${seam===N?"cube face":"territory"} edge retains a known herd with next cell unqueried or empty`,()=>{
    const from=facePoint(seam-.009,1040.5), to=facePoint(seam+.006,1040.5);
    const left=herd(from,"gazelle:stable:"), right=gazelleCellAt(to).id;
    assert.notEqual(left.territory,right);
    assert.ok(greatCircleDistance(from,to)<12);
    assert.ok(gazelleTerritoriesNear(to).has(left.territory));
    assert.ok(gazelleTerritoriesNear(to).size<=9);
    const view=createGazelleSceneQuery();
    view.request(from); view.remember(left.territory,left);
    const before=view.visible(from,7);
    assert.equal(before.length,1);
    view.request(to);
    assert.equal(view.next()?.[0],right);
    assert.deepEqual(view.visible(to,7),before,"keep showing the original herd while the neighbor is pending");
    view.remember(right,null);
    assert.deepEqual(view.visible(to,7),before,"an empty neighbor cannot hide a valid original herd");
    view.request(null);
    assert.deepEqual(view.visible(to,7),[]);
    view.request(from);
    assert.deepEqual(view.visible(from,7),before);
  });
}

test("known neighbors use the same global nearest-member cap and reject mis-keyed responses",()=>{
  const f=facePoint(1024-.003,1040.5), neighbour=facePoint(1024+.006,1040.5);
  const closer=herd(f,"gazelle:near:",7), farther=herd(neighbour,"gazelle:far:",7), view=createGazelleSceneQuery();
  view.request(f);
  view.remember(farther.territory,closer);
  assert.deepEqual(view.visible(f,230),[],"a response tagged with a different territory is not used");
  view.remember(closer.territory,closer);
  view.remember(farther.territory,farther);
  const visible=view.visible(f,230);
  assert.equal(visible.length,GAZELLE_VISIBLE_LIMIT);
  assert.ok(visible.slice(0,7).every(a=>a.code.startsWith("gazelle:near:")));
  assert.ok(visible.at(-1)!.code.startsWith("gazelle:far:"));
  const far=facePoint(1026.5,1040.5);
  view.request(far);
  assert.deepEqual(view.visible(far,230),[]);
});
