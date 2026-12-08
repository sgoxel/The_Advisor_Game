import assert from "node:assert/strict";
import test from "node:test";
import { oceanBeachPigment, oceanBeachVariation, rebuildNaturalSurface } from "../src/natural-surface-mesh.ts";
import { naturalWaterKindAt } from "../src/hydrology.ts";
import { CANONICAL_PLANET_RADIUS, lonLatToSource } from "../src/planet.ts";
import { surfaceDetailChunks } from "../src/surface-detail.ts";
import { tileForPosition } from "../src/world.ts";

test("close beach curves are stable across the globe seam and vary in both directions",()=>{
  for(const lat of [-1.06,-.85,-.1,.6]) {
    assert.ok(Math.abs(oceanBeachVariation(-Math.PI,lat)-oceanBeachVariation(Math.PI,lat))<1e-7);
  }
  const lon=-29.95146709394*Math.PI/180, lat=-61*Math.PI/180;
  const profile=Array.from({length:73},(_,i)=>oceanBeachPigment(-.95,false,
    oceanBeachVariation(lon,lat+(i-36)/CANONICAL_PLANET_RADIUS)));
  assert.ok(Math.max(...profile)-Math.min(...profile)>.18);
  assert.ok(profile.slice(1,-1).filter((v,i)=>(v-profile[i])*(profile[i+2]-v)<0).length>=3);
});

test("wet sand and shallows meet at one continuous edge, then fade without a second band",()=>{
  for(const variation of [-1,-.5,0,.5,1]) {
    for(const dry of [false,true]) {
      assert.equal(oceanBeachPigment(0,dry,variation),1);
      assert.equal(oceanBeachPigment(dry?.7:-2.2,dry,variation),0);
      let previous=1;
      for(let i=1;i<=440;i++){
        const next=oceanBeachPigment((dry?1:-1)*i/200,dry,variation);
        assert.ok(next<=previous && previous-next<.03);
        previous=next;
      }
    }
  }
});

test("only nearby beach vertices borrow intermediate values below the road mask",()=>{
  const p=lonLatToSource(-29.95146709394*Math.PI/180,-61*Math.PI/180);
  const empty={ positions:new Float32Array(), normals:new Float32Array(),
    colors:new Uint8Array(), indices:new Uint32Array() };
  const close=tileForPosition(p.x,p.z,16), wide=tileForPosition(p.x,p.z,12);
  const nearby=rebuildNaturalSurface(close,empty), distant=rebuildNaturalSurface(wide,empty);
  assert.ok(nearby.replaced);
  assert.ok(distant.replaced);
  assert.equal(wide.size,64);
  let ocean=0, sand=0;
  for(let i=0;i<nearby.surfaceVertices;i++) {
    const alpha=nearby.geometry.colors[4*i+3];
    if(alpha===0||alpha===255)continue;
    assert.ok(alpha<=140 && alpha/255<.68,"beach cannot trigger the road mask");
    const kind=naturalWaterKindAt(close.minX+close.size/2+nearby.geometry.positions[3*i],
      close.minZ+close.size/2+nearby.geometry.positions[3*i+2]);
    if(kind==="ocean")ocean++;
    if(kind==="none")sand++;
  }
  assert.ok(ocean>10 && sand>10);
  for(let i=3;i<distant.geometry.colors.length;i+=4) {
    assert.ok(distant.geometry.colors[i]===0 || distant.geometry.colors[i]===255);
  }
  for(const code of [surfaceDetailChunks("terrain").glslMainStart,surfaceDetailChunks("terrain").wgslMainStart]){
    assert.match(code,/sdWaterFade = .*\(1\.0 - sdBeachMask\)/);
    assert.match(code,/sdShade = mix\(sdShade, 1\.0, sdBeachMask\)/);
  }
});
