import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {parseGlb} from "../src/asset-meshes.ts";

function read(tier:string,pose:string){
  const bytes=readFileSync(new URL(`../src/models/horse_${tier}_${pose}.glb`,import.meta.url));
  return parseGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
}
test("both horse preview tiers preserve metric ground contact and show a distinct graze pose",()=>{
  for(const [tier,budget] of [["hero",980],["close",540]] as const){
    const bounds=(pose:string)=>{
      const model=read(tier,pose);
      assert.equal(model.triangles,budget);
      const x=[],y=[],z=[],feet=new Set<string>();
      for(let i=0;i<model.positions.length;i+=3){
        const [a,b,c]=model.positions.subarray(i,i+3);
        assert.ok(Number.isFinite(a+b+c));
        x.push(a);y.push(b);z.push(c);
        if(b<.08)feet.add(`${Math.sign(a)}/${Math.sign(c)}`);
      }
      assert.ok(Math.min(...y)<.01 && Math.min(...y)>=0);
      assert.equal(feet.size,4,"decimation retains all grounded limbs");
      return {length:Math.max(...z)-Math.min(...z),height:Math.max(...y)};
    };
    const upright=bounds("upright"),graze=bounds("graze");
    assert.ok(upright.length>=2.58&&upright.length<=2.68);
    assert.ok(graze.height<upright.height-.48);
  }
});
