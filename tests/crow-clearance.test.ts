import test from "node:test";
import assert from "node:assert/strict";
import { crowMeshBounds, crowTriangleBounds, makeCrowStaticAirCheck } from "../src/crow-clearance.ts";
import { buildTile } from "../src/geometry.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, positionToEnu, sourceToLonLat } from "../src/planet.ts";
import { seededCrowWoodlandForCell } from "../src/world-crow-woodland.ts";

const p=(east:number,north:number,up:number)=>({east,north,up});
const coverage={min:p(-32,-32,-2),max:p(32,32,40)};

test("swept wing margin detects a thin crossing between otherwise clear endpoints", () => {
  const thin=crowTriangleBounds([p(0,.55,4),p(0,.65,4),p(0,.65,4.5)]);
  assert.ok(thin);
  const check=makeCrowStaticAirCheck({coverage,obstacles:[thin]});
  assert.equal(check(p(-4,0,4),p(4,0,4),.6),false);
  assert.equal(check(p(4,0,4),p(-4,0,4),.6),false);
  assert.equal(check(p(-4,0,4),p(4,0,4),.4),true);
  assert.equal(check(p(31,0,4),p(32,0,4),.4),false);
  assert.equal(check(p(0,0,4),p(0,0,4),NaN),false);
});

test("only the exact labelled lower support can be contacted while moving up away from a perch", () => {
  const limb={min:p(-.5,-.15,3),max:p(.5,.15,4),branchCode:"tree/limb"};
  const one=makeCrowStaticAirCheck({coverage,obstacles:[limb]});
  assert.equal(one(p(0,0,4),p(1,0,4.5),.6),false);
  assert.equal(one(p(0,0,4),p(1,0,4.5),.6,{branchCode:"another",endpoint:"from"}),false);
  assert.equal(one(p(0,0,4),p(1,0,4.5),.6,{branchCode:"tree/limb",endpoint:"from"}),true);
  assert.equal(one(p(1,0,4.5),p(0,0,4),.6,{branchCode:"tree/limb",endpoint:"to"}),true);
  assert.equal(one(p(0,0,4),p(1,0,3.9),.6,{branchCode:"tree/limb",endpoint:"from"}),false);
  const two=makeCrowStaticAirCheck({coverage,obstacles:[limb,{min:p(.1,-.2,4.4),max:p(.3,.2,4.8)}]});
  assert.equal(two(p(0,0,4),p(1,0,4.5),.6,{branchCode:"tree/limb",endpoint:"from"}),false);
});

test("invalid render buffers cannot be mistaken for empty air", () => {
  assert.equal(crowMeshBounds({positions:new Float32Array(3),indices:new Uint32Array([0,1,0])},p),null);
  assert.equal(crowMeshBounds({positions:new Float32Array([NaN,0,0]),indices:new Uint32Array()},p),null);
  assert.equal(makeCrowStaticAirCheck({coverage,obstacles:[{min:p(0,0,6),max:p(1,1,3)}]})(p(0,0,4),p(2,0,4),.6),false);
});

test("controlled SEED scene blocks the actual trunk and terrain meshes, and accepts a clear segment above them", () => {
  const tx=-6112,tz=1451;
  const site=seededCrowWoodlandForCell(tx,tz);
  assert.ok(site);
  const tile={x:tx,z:tz,minX:tx*8,minZ:tz*8,size:8,level:0,key:"crow-clearance-local"};
  const {origin}=site.edge;
  const x=tile.minX+4,z=tile.minZ+4;
  const toEnu=(x:number,y:number,z:number) => positionToEnu({...sourceToLonLat(x,z),elevation:y},origin);
  const vegetation=crowMeshBounds(buildVegetationGeometry(tile).geometry,(a,y,b)=>toEnu(x+a,y*CANONICAL_METRES_PER_SOURCE_UNIT,z+b));
  const ground=crowMeshBounds(buildTile(tile,{terrainOnly:true}).terrain,(a,y,b)=>toEnu(x+a,y,z+b));
  assert.ok(vegetation && vegetation.length>0 && ground && ground.length>0);
  // This is a controlled check for the represented vegetation + ground layers
  // in an interior volume, not proof of a production corridor or other layers.
  const floor=ground.map(face=>({...face,min:{...face.min,up:Math.min(face.min.up,coverage.min.up)}}));
  const check=makeCrowStaticAirCheck({coverage,obstacles:[...vegetation,...floor]});
  const tree=site.trees[0], trunk=toEnu(tree.x,tree.y+1.5,tree.z);
  assert.equal(check(p(trunk.east-3,trunk.north,trunk.up),p(trunk.east+3,trunk.north,trunk.up),.6),false);
  const crown=toEnu(tree.x,tree.y+tree.heightM*.6,tree.z);
  assert.equal(check(p(crown.east-5,crown.north,crown.up),p(crown.east+5,crown.north,crown.up),.6),false);
  const g=ground.find(box => box.max.east>=0 && box.min.east<=0 && box.max.north>=0 && box.min.north<=0);
  assert.ok(g && Math.abs(g.max.up)<2);
  assert.equal(check(p(g.min.east,0,g.max.up-.1),p(g.max.east,0,g.max.up-.1),.6),false);
  assert.equal(check(p(g.min.east,0,g.max.up-1.5),p(g.max.east,0,g.max.up-1.5),.6),false);
  assert.equal(check(p(-20,0,20),p(20,0,20),.6),true);
});
