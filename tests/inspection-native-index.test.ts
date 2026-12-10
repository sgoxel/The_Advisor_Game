import assert from 'node:assert/strict';
import test from 'node:test';
import {buildInspectionNativeIndex} from '../src/inspection-native-index.ts';
import {inspectionCollision} from '../src/inspection-contact.ts';
import {beginInspection,INSPECTION_BODY} from '../src/inspection-locomotion.ts';

const mesh=(p:number[],i:number[])=>({positions:new Float32Array(p),indices:new Uint32Array(i)});
const terrain=mesh([-2,0,-2,2,1,-2,-2,0,2,2,1,2,3,8,-2,4,8,2,5,8,-2],[0,1,2,1,3,2,4,5,6]);
const wall=mesh([1,0,-1,1,2,-1,1,2,1],[0,1,2]);

test('interpolates actual native top faces, but excludes post-top vertices and missing ground',()=>{
  const t=buildInspectionNativeIndex(terrain,4,[],2)!;
  assert.deepEqual(t.support(0,0),{heightM:1,slope:.25,walkable:true});
  assert.equal(t.support(8,0),undefined);
  assert.equal(t.support(-4.1,0),undefined);
});

test('a native wall blocks a swept body and duplicate grid bins do not duplicate obstacles',()=>{
  const t=buildInspectionNativeIndex(terrain,4,[wall],1)!;
  const c=inspectionCollision({supports:t.support,solids:t.obstacles});
  const p=beginInspection(0,0,0,c)!.feet;
  assert.equal(c.clear(p,{...p,x:1.3},INSPECTION_BODY),false);
  assert.equal(c.clear(p,{...p,z:-.6},INSPECTION_BODY),true);
  assert.equal(t.obstacles({minX:.1,maxX:1.2,minY:0,maxY:2,minZ:-1,maxZ:1})?.length,1);
});

test('reject malformed topology or invalid query bounds and conflicting intersecting floors',()=>{
  assert.equal(buildInspectionNativeIndex(mesh([0,0,0],[0,1,0]),1,[],1),undefined);
  const t=buildInspectionNativeIndex(mesh([0,0,0,2,0,0,0,0,2,0,1,0,2,1,0,0,1,2],[0,1,2,3,4,5]),6,[],1)!;
  assert.equal(t.support(.5,.5),undefined);
  assert.equal(t.obstacles({minX:0,maxX:1e40,minY:0,maxY:1,minZ:0,maxZ:1}),undefined);
});

test('only marked overlay triangles are nonblocking, with malformed metadata rejected',()=>{
  const pad=mesh([-1,.08,-1,2,.08,-1,-1,.08,1],[0,1,2]);
  const area={minX:-.1,maxX:.1,minZ:-.1,maxZ:.1,minY:0,maxY:.2};
  const ignored=buildInspectionNativeIndex(terrain,4,[{...pad,groundOverlays:[[0,3]]}],1)!;
  const original=buildInspectionNativeIndex(terrain,4,[pad],1)!;
  assert.equal(ignored.obstacles(area)?.length,0);
  assert.equal(original.obstacles(area)?.length,1);
  for(const range of [[0,2],[0,6],[-3,3],[3,3]] as const)
    assert.equal(buildInspectionNativeIndex(terrain,4,[{...pad,groundOverlays:[range]}],1),undefined);
});
