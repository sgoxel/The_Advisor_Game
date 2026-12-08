import assert from "node:assert/strict";
import {test} from "node:test";
import {TERRAIN_PALETTE,type TerrainClass} from "../src/climate.ts";
import {foliageLuma,treeCrownTints,vegetationTint} from "../src/vegetation-palette.ts";

const region=(terrainClass:TerrainClass,moisture:number)=>({terrainClass,moisture,baseColor:TERRAIN_PALETTE[terrainClass]});

test("each vegetation kind contrasts with the same terrain and varies stably across regions",()=>{
  const humid=region("meadow",.78),dry=region("dry-woodland",.35),middle=region("grassland",.52);
  for(const kind of ["tree","shrub","grass"] as const){
    const variants=Array.from({length:24},(_,i)=>i);
    const at=(climate:ReturnType<typeof region>)=>variants.map(x=>vegetationTint(kind,climate,x));
    const wet=at(humid),dried=at(dry),transitional=at(middle);
    assert.deepEqual(wet,at(humid));
    assert.ok(new Set(wet.map(x=>x.join())).size>4);
    assert.ok(dried.filter(([r,g,b])=>r>g&&g>b).length>=8,"dry region has warm straw/ochre, not identical green");
    assert.ok(wet.every(([r,g,b])=>g>r&&g>b),"humid vegetation stays green");
    assert.ok(transitional.some(([r,g,b])=>r>=b+28&&g>r),"mid-moisture foliage includes yellow-green");
    for(const place of [humid,dry,middle])assert.ok(at(place).every(c=>
      c.every(n=>n>=0&&n<=255)&&Math.abs(foliageLuma(c)-foliageLuma(place.baseColor))>=20));
    assert.notDeepEqual(dried,wet);
  }
  const [dark,light]=treeCrownTints(dry,7);
  assert.ok(foliageLuma(light)>foliageLuma(dark));
});
