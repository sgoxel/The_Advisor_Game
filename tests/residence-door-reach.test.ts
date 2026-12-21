import {test} from 'node:test';
import assert from 'node:assert/strict';
import {residenceInteriorSource,residenceDoorReach} from '../src/residence-interior-source.ts';
import {sourceUnitsPerMetreAt} from '../src/physical-scale.ts';
test('E reach requires a short exterior approach on each rotated door axis',()=>{
  const x=200,z=300,y=5;
  const unit=sourceUnitsPerMetreAt(z);
  for(const yawRad of [0,Math.PI/2,1.113]){
    const point=(across:number,d:number)=>[
      x+(Math.cos(yawRad)*across+Math.sin(yawRad)*(4+d))*unit.x,
      z+(-Math.sin(yawRad)*across+Math.cos(yawRad)*(4+d))*unit.z,
    ] as const;
    const [entranceX,entranceZ]=point(0,0);
    const source=residenceInteriorSource({kind:'residence',code:'test-door',x,y,z,widthM:6,depthM:8,yawRad,entranceX,entranceZ,house:{wallHeightM:2.8}},2)!;
    assert.ok(Math.abs(residenceDoorReach(source,...point(0,2))!-2)<.0001);
    assert.equal(residenceDoorReach(source,...point(0,2.55)),undefined);
    assert.equal(residenceDoorReach(source,...point(0,-.5)),undefined);
    assert.equal(residenceDoorReach(source,...point(1.1,1)),undefined);
    assert.equal(residenceDoorReach(source,NaN,z),undefined);
  }
});
