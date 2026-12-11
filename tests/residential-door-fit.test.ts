import assert from "node:assert/strict";
import test from "node:test";
import { buildPropForTest } from "../src/geometry.ts";
import { finalSurfaceAt } from "../src/world.ts";
import { villages } from "../src/geography.ts";
import type { Geometry } from "../src/geometry-core.ts";

type V = [number, number, number];
const subtract = (a: V, b: V): V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot = (a: V,b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a: V,b: V):V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function firstHit(mesh: Geometry[], o: V, direction: V) {
  let nearest = Infinity;
  for (const g of mesh) {
    const point = (i: number): V => [g.positions[i*3],g.positions[i*3+1],g.positions[i*3+2]];
    for(let i=0;i<g.indices.length;i+=3){
      const a=point(g.indices[i]),b=point(g.indices[i+1]),c=point(g.indices[i+2]),
        u=subtract(b,a),v=subtract(c,a),p=cross(direction,v),det=dot(u,p);
      if(Math.abs(det)<1e-7)continue;
      const t=subtract(o,a),aCoord=dot(t,p)/det;
      if(aCoord < -1e-6||aCoord>1.000001)continue;
      const q=cross(t,u),bCoord=dot(direction,q)/det;
      if(bCoord < -1e-6 || aCoord+bCoord > 1.000001)continue;
      const d=dot(v,q)/det;
      if(d>=0 && d<nearest)nearest=d;
    }
  }
  return nearest;
}

test("closed residential leaf seals both jambs, the lintel and threshold without hiding the resident station",()=>{
  for(const [widthM,depthM,wallHeightM,yaw] of [[7,9,2.8,0],[2.4,3.4,2.4,1.24],[8,10,5.6,-.78]]){
    // Fixture includes real canonical ground height so the reveal's diagnostic
    // floor follows the same grades as the drawn resident path.
    const {x,z}=villages[0],y=finalSurfaceAt(x,z).surfaceHeight,
      g=buildPropForTest({kind:"residence",x,y,z,widthM,depthM,
        yawRad:yaw,house:{wallHeightM,storeys:1},variant:4},2);
    const front=depthM/2,gap=Math.min(1.35,widthM*.3),height=Math.min(2.2,wallHeightM-.3),
      c=Math.cos(yaw),s=Math.sin(yaw),xyz=([x,y,z]:V):V=>[x*c+z*s,y,-x*s+z*c],
      mesh=[g.structures,g.detail];
    for(const heading of [-1,0,1])for(const p of [
      [-gap/2+.012,.10],[-gap/2+.012,1.05],[gap/2-.012,.10],[gap/2-.012,1.05],[0,height-.012],[0,.014]
    ]){
      const o=xyz([p[0]+heading*.42,p[1],front+.40]), direction=xyz([-heading*.7,0,-1]);
      const distance=firstHit(mesh,o,direction);
      assert.ok(distance<=.84,`sightline through the closed assembly: ${heading},${p}, ${distance} m`);
    }
    assert.ok(firstHit(mesh,xyz([0,1.05,front+.7]),xyz([0,0,-1]))>.98,
      "the front-wall station must remain visible; closed leaf stays in the recess");
    for(const edge of [-gap/2+.012,gap/2-.012]){
      const distance=firstHit([...mesh,g.closeDetail],xyz([edge,1.45,front+.7]),xyz([0,0,-1]));
      assert.ok(distance>.98&&distance<1.02,"neighboring shutters and frames cannot cover the doorway");
    }
    // Densely sample the floor from the leaf to the wall, including both jambs.
    // Compared with wall meshes, isolated sill triangles cannot hide a body.
    const thresholdIndices=[...g.structures.indices].filter(i=>{
      const j=i*4;return g.structures.colors[j]===163&&g.structures.colors[j+1]===145&&g.structures.colors[j+2]===119;
    });
    assert.equal(thresholdIndices.length,6,"threshold is exactly two upward surface triangles");
    const threshold={...g.structures,indices:Uint32Array.from(thresholdIndices)};
    for(const f of [-.48,0,.48])for(const depth of [-.29,-.22,-.11,-.015]){
      const distance=firstHit([threshold],xyz([gap*f,1.1,front+depth]),[0,-1,0]);
      assert.ok(Number.isFinite(distance)&&distance>.5&&distance<2,"stone covers the old grass in the recess");
    }
  }
});
