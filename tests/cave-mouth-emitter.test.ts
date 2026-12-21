import test from "node:test";
import assert from "node:assert/strict";
import {villages} from "../src/geography.ts";
import {nearbyWilderness} from "../src/wilderness.ts";
import {tileForPosition,type Tile} from "../src/world.ts";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "../src/planet.ts";

const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const emit=(tile:Tile)=>{
  const data:TileGeometry={terrain:empty(),structures:empty(),nature:empty(),detail:empty()};
  appendWildernessGeometry(tile,data);
  return data;
};

test("real seeded cave yields an exact closed facade leaf only at the canonical fine tile",()=>{
  const p=villages[0],site=nearbyWilderness(p.x,p.z,650,80).find(s=>s.kind==="cave");
  assert.ok(site);
  const tile=tileForPosition(site.x,site.z,17);
  assert.equal(tile.size,2);
  const data=emit(tile);
  const m=data.caveMouthReceipts?.find(x=>x.interiorId===site.code);
  assert.ok(m);
  assert.equal(m.tileKey,tile.key);
  assert.deepEqual([m.sourceX,m.sourceZ],[site.x,site.z]);
  assert.deepEqual([m.widthM,m.heightM],[3.3,3.1]);
  assert.equal(m.thresholdHeightM,site.canonicalPosition.elevation);
  const [start,end]=m.closedStructureRange;
  assert.ok(start>=0&&end<=data.structures.indices.length);
  assert.equal(end-start,30,"only five faces of the dark authored leaf");
  const y=Array.from(data.structures.indices.slice(start,end),i=>data.structures.positions[i*3+1]);
  assert.ok((Math.max(...y)-Math.min(...y))*CANONICAL_METRES_PER_SOURCE_UNIT>2.8);
  assert.equal(emit(tileForPosition(site.x,site.z,16)).caveMouthReceipts,undefined,"coarse markers cannot grant entry");
});
