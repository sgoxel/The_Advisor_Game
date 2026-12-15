import assert from "node:assert/strict";
import test from "node:test";
import {FIELD_CROP_CARD_LIMIT,FIELD_CROP_ROW_TOP_M,fieldCropCards,fieldCropReceipt,fieldCropRowCount} from "../src/field-crop-cards.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {wrapSourceX} from "../src/planet.ts";
const field={x:-48947.4,z:11618,y:36,widthM:17,depthM:24,yawRad:.8,variant:112331,fieldForm:"strip"};
const packet=(f=field)=>Float64Array.from(fieldCropReceipt(f));
test("native crop row descriptors reject orchard, pasture and paddock without mutating the field",()=>{
 assert.equal(packet().length,8);
 assert.equal(packet()[2],36+FIELD_CROP_ROW_TOP_M+.01);
 for(const form of ["orchard","pasture","paddock"]) assert.deepEqual(fieldCropReceipt({...field,fieldForm:form}),[]);
 assert.deepEqual(fieldCropReceipt({...field,widthM:NaN}),[]);
 assert.equal(field.widthM,17);
});
test("seeded camera-facing crop cards preserve rows and the rotated planted footprint",()=>{
 const cards=fieldCropCards([packet()],field);
 assert.deepEqual(cards,fieldCropCards([packet()],field));
 assert.notDeepEqual(cards,fieldCropCards([packet({...field,variant:7})],field));
 assert.equal(cards.length,fieldCropRowCount(17)*34);
 const metric=sourceUnitsPerMetreAt(field.z), c=Math.cos(field.yawRad),s=Math.sin(field.yawRad);
 for(const {x,z,y,widthM,heightM,style} of cards){
  const xM=wrapSourceX(x-field.x)/metric.x,zM=(z-field.z)/metric.z,lx=xM*c-zM*s,lz=xM*s+zM*c;
  const projectedCorner=Math.hypot(widthM*.5,heightM);
  assert.ok(Math.abs(lx)+projectedCorner<field.widthM*.5);
  assert.ok(Math.abs(lz)+projectedCorner<field.depthM*.5);
  assert.equal(y,field.y+FIELD_CROP_ROW_TOP_M+.01);
  assert.equal(style,1);
 }
 assert.equal(fieldCropCards([packet({...field,fieldForm:"vegetable"})],field)[0].style,0);
});
test("pattern stores the nearest native fields first and enforces its fixed close draw budget",()=>{
 const distant=Array.from({length:24},(_,i)=>packet({...field,x:field.x+1+i}));
 const cards=fieldCropCards([...distant,packet()],field);
 assert.equal(cards.length,FIELD_CROP_CARD_LIMIT);
 assert.deepEqual(cards,fieldCropCards([packet(),...distant.toReversed()],field));
 assert.deepEqual(cards[0],fieldCropCards([packet()],field)[0]);
});
test("overview retains the cultivated soil and flat furrows; no raised rectangular crop meshes",async()=>{
 const {buildPropForTest}=await import("../src/geometry.ts");
 const feature={...field,kind:"field"};
 const plot=buildPropForTest(feature,64);
 assert.equal(plot.structures.indices.length/3,10);
 assert.equal(plot.detail.indices.length/3,fieldCropRowCount(field.widthM)*2);
 for(let offset=1;offset<plot.detail.positions.length;offset+=3)
   assert.ok(Math.abs(plot.detail.positions[offset]-(FIELD_CROP_ROW_TOP_M+.004))<1e-6);
 assert.equal(buildPropForTest(feature,128).detail.indices.length,0);
 assert.equal(buildPropForTest({...feature,fieldForm:"paddock"},64).detail.indices.length,0);
});
