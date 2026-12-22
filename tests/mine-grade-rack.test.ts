import assert from "node:assert/strict";
import test from "node:test";
import {fitMossGradeRack,MOSS_GRADE_RACK as r,mossGradeRackBottom} from "../src/mine-grade-rack.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES as recipes} from "../src/medieval-world-prop-recipes.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";

const owner=r.interiorId+"/MINE/WORK";
const exact=(x:number,z:number)=>({owner,heightM:-z*r.grade,slope:r.grade});
test("only a complete native 25-point 18% plane certifies the rack's downhill datum",()=>{
  let calls=0;
  const fit=fitMossGradeRack(owner,(x,z)=>{calls++;return exact(x,z);});
  assert.equal(calls,25);
  assert.ok(fit);assert.ok(Math.abs(fit.grade-r.grade)<1e-8);
  assert.equal(fit.floorYM,-(r.z+r.depthM/2)*r.grade);
  for(const broken of [
    (x:number,z:number)=>x<r.x-.4&&z>r.z+.18?undefined:exact(x,z),
    (x:number,z:number)=>x>r.x+.4&&z<r.z-.18?{...exact(x,z),owner:"neighbour"}:exact(x,z),
    (x:number,z:number)=>z>r.z+.18?{...exact(x,z),heightM:exact(x,z).heightM+.002}:exact(x,z),
    (x:number,z:number)=>({...exact(x,z),heightM:exact(x,z).heightM+(x-r.x)*.015}),
    (x:number,z:number)=>({...exact(x,z),heightM:-z*.15}),
    (x:number,z:number)=>({...exact(x,z),slope:.19}),
    (x:number,z:number)=>({...exact(x,z),heightM:NaN}),
  ])assert.equal(fitMossGradeRack(owner,broken),undefined);
});

test("the shared static mesh lands on the certified sloped plane without changing the ordinary rack or cart grade limits",()=>{
  const fit=fitMossGradeRack(owner,exact)!;
  assert.equal(recipes["mine-tool-rack"].maxSlopeDeg,5);
  assert.equal(recipes["mine-handcart"].maxSlopeDeg,4);
  for(const variant of [0,1]){
    const g=themedArtGeometry({family:"natural",kind:r.model,variant});assert.ok(g);
    assert.equal(g.triangles,112);
    assert.deepEqual(g.sizeM,[r.widthM,r.heightM,r.depthM]);
    assert.ok(g.positions.every(p=>Math.abs(p)<=.5));
    const sole:Array<[number,number,number]>=[];
    for(let i=0;i<g.positions.length;i+=3){
      const [x,y,z]=g.positions.slice(i,i+3);
      if(g.normals[i+1]<-.9&&y<-.4)sole.push([x,y,z]);
    }
    assert.equal(sole.length,6,"one sloped timber underside, not a world support");
    for(const [x,y,z] of sole){
      assert.equal(y,mossGradeRackBottom(z));
      assert.ok(Math.abs(fit.floorYM+(y+.5)*r.heightM-exact(r.x+x*r.widthM,r.z+z*r.depthM).heightM)<1e-8);
    }
    assert.ok(Math.max(...sole.map(p=>p[1]))>Math.min(...sole.map(p=>p[1])));
    assert.ok(g.uvs.some((u,i)=>i%2===0&&u>1/3&&u<2/3),"stock atlas metal as well as wood");
  }
});
