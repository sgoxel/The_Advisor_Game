import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectionCollision, type InspectionBounds} from '../src/inspection-contact.ts';
import {beginInspection, INSPECTION_BODY} from '../src/inspection-locomotion.ts';

const point=(x=0,z=0,y=0)=>({x,y,z});
const plane=()=>({heightM:0,slope:0,walkable:true});
const wall:InspectionBounds={minX:.5,maxX:.5,minY:0,maxY:2,minZ:-1,maxZ:1};

test('sweep detects thin wall, while a separated diagonal can pass',()=>{
  const c=inspectionCollision({supports:plane,solids:()=>[wall]});
  assert.equal(c.clear(point(),point(1),INSPECTION_BODY),false);
  assert.equal(c.clear(point(0,2),point(1,2.2),INSPECTION_BODY),true);
  assert.equal(c.clear(point(0,2),point(1,0),INSPECTION_BODY),false);
});

test('keep floors traversable and detect a low ceiling during a step',()=>{
  const floor={...wall,minX:-5,maxX:5,minY:-.1,maxY:0};
  const top={...floor,minY:1.90,maxY:2};
  const c=inspectionCollision({supports:plane,solids:()=>[floor,top]});
  assert(beginInspection(0,0,0,c));
  assert.equal(c.clear(point(),point(.3),INSPECTION_BODY),true);
  assert.equal(c.clear(point(),point(0,0,.25),INSPECTION_BODY),false);
});

test('do not use center ray alone at a missing footprint or unloaded solids',()=>{
  const off=(edge:number)=>inspectionCollision({supports:(x,z)=>x+z>edge?undefined:plane(),solids:()=>[]});
  assert.equal(beginInspection(0,0,0,off(.45)),undefined);
  assert(beginInspection(0,0,0,off(.6)));
  const unknown=inspectionCollision({supports:plane,solids:()=>undefined});
  assert.equal(beginInspection(0,0,0,unknown),undefined);
  const bad=inspectionCollision({supports:plane,solids:()=>[{...wall,minX:NaN}]});
  assert.equal(bad.clear(point(),point(),INSPECTION_BODY),undefined);
});

test("a rotated emitted wall clips its swept face, not all of its enclosing box",()=>{
  const rotated={minX:0,maxX:2,minY:0,maxY:2,minZ:0,maxZ:2,
    triangle:[point(0,0),point(2,2),point(2,2,2)] as const};
  const c=inspectionCollision({supports:plane,solids:()=>[rotated]});
  assert.equal(c.clear(point(.1,1.6),point(.4,1.6),INSPECTION_BODY),true);
  assert.equal(c.clear(point(.4,1.6),point(1.9,1.6),INSPECTION_BODY),false);
});
