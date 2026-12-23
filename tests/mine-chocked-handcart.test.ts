import assert from "node:assert/strict";
import test from "node:test";
import {CART_WHEEL,compactMineCartChocks,compactMineCartMetreVertex,compactMineCartVertex,MOSS_CHOCKED_CART as cart} from "../src/mine-chocked-handcart.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES as recipes} from "../src/medieval-world-prop-recipes.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";

test("both compact palettes keep the art aperture and each chock touches its real downhill wheel edge",()=>{
  assert.equal(recipes["mine-handcart"].maxSlopeDeg,4);
  assert.deepEqual(recipes["mine-handcart"].footprintM,[.91,1.35]);
  for(const variant of [0,1]){
    const art=themedArtGeometry({family:"natural",kind:cart.model,variant})!;
    assert.equal(art.triangles,variant===0?308:344);
    assert.ok(art.positions.every(v=>Math.abs(v)<=.5));
    const contains=([x,y,z]:readonly number[])=>art.positions.some((v,i)=>i%3===0&&
      Math.abs(v-x)<1e-8&&Math.abs(art.positions[i+1]-y)<1e-8&&Math.abs(art.positions[i+2]-z)<1e-8);
    for(const [i,chock] of compactMineCartChocks().entries()){
      const {left,right}=chock,side=i===0?-1:1;
      assert.ok([...left,...right].every(p=>contains(compactMineCartMetreVertex(p))));
      // The tip at the contact foot and the raised ramp endpoint lie on the
      // same actual octagonal tyre edge, with finite inward overlap.
      const u=(left[0][0]+right[0][0])/2/.53, z=CART_WHEEL.z[1],d=CART_WHEEL.radius*Math.SQRT1_2;
      assert.ok(contains(compactMineCartVertex([side*CART_WHEEL.innerX,-.50,z])));
      assert.ok(contains(compactMineCartVertex([side*CART_WHEEL.outerX,-.31-d,z+d])));
      const a=compactMineCartVertex([u,-.50,z]),b=compactMineCartVertex([u,-.31-d,z+d]),
        q=compactMineCartMetreVertex([u*.53,left[2][1],left[2][2]]);
      const t=(q[2]-a[2])/(b[2]-a[2]);
      assert.ok(t>0&&t<1);
      assert.ok(Math.abs(q[1]-(a[1]+(b[1]-a[1])*t))<1e-8);
    }
  }
});
