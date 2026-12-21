import assert from "node:assert/strict";
import test from "node:test";
import {clipResidenceRoadGeometry} from "../src/residence-road-overlay-geometry.ts";
import {cutRoadInsideRoom} from "../src/residence-road-overlay-cut.ts";
const box={minX:0,maxX:1,minZ:0,maxZ:1};
function area(poly:readonly {x:number;z:number}[]){
 return Math.abs(poly.reduce((sum,q,i)=>{const r=poly[(i+1)%poly.length];return sum+q.x*r.z-q.z*r.x},0))/2;
}
test("clips only the interior of a crossing tagged overlay and reconstructs stable vertex attributes",()=>{
 const triangle=[{x:-1,z:-1},{x:4,z:-1},{x:-1,z:4}] as const;
 const outside=cutRoadInsideRoom(triangle,box)!;
 assert.ok(Math.abs(outside.reduce((sum,p)=>sum+area(p),0)-(area(triangle)-1))<1e-10);
 for(const v of outside.flat()){
   assert.ok(Math.abs(v.w.reduce((a,b)=>a+b,0)-1)<1e-10);
   for(const key of ["x","z"] as const)
     assert.ok(Math.abs(v[key]-v.w.reduce((sum,w,i)=>sum+w*triangle[i][key],0))<1e-10);
 }
});
test("does not alter a disjoint triangle and removes triangles wholly inside",()=>{
 assert.equal(cutRoadInsideRoom([{x:2,z:2},{x:3,z:2},{x:2,z:3}],box),undefined);
 assert.deepEqual(cutRoadInsideRoom([{x:.2,z:.2},{x:.7,z:.2},{x:.2,z:.7}],box),[]);
 assert.equal(cutRoadInsideRoom([{x:-1,z:1},{x:0,z:1},{x:-1,z:2}],box),undefined);
});



test("only tagged overlays change; untagged triangles and source streams remain exact",()=>{
 const g={
   positions:Float32Array.from([-.5,2,.25,.5,3,.25,.5,4,.75, .1,8,.1,.2,8,.1,.1,8,.2]),
   normals:Float32Array.from(Array.from({length:6},()=>[0,1,0]).flat()),
   colors:Uint8Array.from([0,50,20,255,100,50,20,255,100,150,20,255,10,10,10,255,20,20,20,255,30,30,30,255]),
   indices:Uint32Array.from([0,1,2,3,4,5]),
   uvs:Float32Array.from([0,0,1,0,1,1,0,0,0,0,0,0]),
 };
 const cut=clipResidenceRoadGeometry(g,[[0,3]],(x,z)=>({x,z}),box)!;
 assert.equal(cut.changedTriangles,1);
 const out=cut.geometry;
 assert.deepEqual([...g.indices],[0,1,2,3,4,5]);
 assert.deepEqual([...out.indices.slice(-3)],[3,4,5]);
 assert.deepEqual(out.positions.slice(0,18),g.positions);
 assert.equal(out.indices.length,6);
 for(const idx of out.indices.slice(0,3)){
   assert.ok(out.positions[idx*3]<=0);
   if(out.positions[idx*3]===0){
     assert.equal(out.colors[idx*4],50);
     assert.equal(out.uvs?.[idx*2],.5);
     assert.ok([2.5,3].includes(out.positions[idx*3+1]));
   }
 }
 assert.equal(clipResidenceRoadGeometry(g,[[1,3]],(x,z)=>({x,z}),box),undefined);
 assert.equal(clipResidenceRoadGeometry(g,[[0,3],[0,3]],(x,z)=>({x,z}),box),undefined);
});
