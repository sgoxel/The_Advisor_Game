import assert from "node:assert/strict";
import test from "node:test";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {tileForPosition} from "../src/world.ts";
import {withoutCaveLeaf} from "../src/cave-open-packet.ts";

const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const blank=():TileGeometry=>({terrain:empty(),structures:empty(),nature:empty(),detail:empty()});
test("the original fine Moss Old Mine leaf is separate from both unchanged emitted rail treads",()=>{
 const x=-48508.49072508867,z=11652.718504769502;
 const tile=inspectionTile(x,z)!;
 const d=blank();
 appendWildernessGeometry(tile,d);
 assert.equal(d.caveMouthReceipts?.length??0,0);
 const mine=d.mineMouthReceipts?.find(r=>r.interiorId==="ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE");
 assert.ok(mine);
 assert.deepEqual([mine.sourceX,mine.sourceZ],[x,z]);
 const [a,b]=mine.closedStructureRange;
 assert.equal(b-a,30);
 assert.ok(d.structures.indices.length>b,"physical timber posts and beam are retained after the leaf");
 assert.ok((d.inspectionRailTreads?.length??0)===2);
 const open=withoutCaveLeaf({...d,caveMouthReceipts:d.mineMouthReceipts},mine,tile.key);
 assert.ok(open);
 assert.deepEqual(open.structures.indices,Uint32Array.from([...d.structures.indices.slice(0,a),...d.structures.indices.slice(b)]));
 assert.equal(open.detail,d.detail);
 assert.equal(open.inspectionRailTreads,d.inspectionRailTreads);
 const map=blank();
 appendWildernessGeometry(tileForPosition(x,z,16),map);
 assert.equal(map.mineMouthReceipts,undefined,"a coarse marker cannot authorize a real door");
});

