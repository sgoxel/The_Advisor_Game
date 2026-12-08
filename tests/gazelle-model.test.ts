import assert from "node:assert/strict";
import { test } from "node:test";
import { gazelleModel } from "../src/gazelle-model.ts";

test("gazelle LODs fit the metric and vertex budget, keep the hoof soles, and lower the muzzle", () => {
  for (const tier of ["hero","close"] as const) {
    const a = gazelleModel(tier,"upright"), b = gazelleModel(tier,"graze");
    assert.equal(a.triangles,b.triangles);
    assert.ok(a.triangles >= 400 && a.triangles <= (tier==="hero"?900:700));
    assert.equal(a.colors.length,a.triangles*12);
    const [midY, hiY] = [a,b].map(m=>{
      const feet = new Set<string>();
      let minY=Infinity,maxY=-Infinity,maxZ=-Infinity,muzzleY=0;
      for(let i=0;i<m.positions.length;i+=3){
        const [x,y,z]=m.positions.subarray(i,i+3);
        assert.ok(Number.isFinite(x+y+z));
        minY=Math.min(y,minY);maxY=Math.max(y,maxY);
        if(z>maxZ){maxZ=z;muzzleY=y;}
        if(y===0)feet.add(`${Math.sign(x)}/${Math.sign(z)}`);
      }
      assert.equal(minY,0);
      assert.equal(feet.size,4,"every hoof reaches the same ground plane");
      return [muzzleY,maxY];
    });
    assert.ok(midY[1]>1.28 && midY[1]<1.35);
    assert.ok(hiY[1]<midY[1]-.25);
    assert.ok(midY[0]>.90 && hiY[0]<.24, `muzzle stayed too high: ${hiY[0]}`);
  }
  assert.ok(gazelleModel("close","upright").triangles<gazelleModel("hero","upright").triangles);
});
