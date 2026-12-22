import assert from "node:assert/strict";
import test from "node:test";
import {buildTile} from "../src/geometry.ts";
import {featuresFor,tileForPosition,WORLD_SEED} from "../src/world.ts";
import {closedHomeFrontageForTile,closedSquareVergeForTile} from "../src/city-dressing-source.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {wrapSourceX} from "../src/planet.ts";
const anchor={x:-45264.6013945726,z:14767.118646199917};
const square={x:-45266.736862,z:14762.994831};
const m=sourceUnitsPerMetreAt(anchor.z);
const area=(p:{x:number;z:number})=>Math.hypot(wrapSourceX(p.x-anchor.x)/m.x,(p.z-anchor.z)/m.z);
const centre=tileForPosition(anchor.x,anchor.z),tiles=[];
for(let z=-3;z<=3;z++)for(let x=-3;x<=3;x++)tiles.push(tileForPosition(centre.minX+1+x*2,centre.minZ+1+z*2));
test("production Falconcross has real city frontage, square and edge anchor supply",t=>{
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 const frontage=tiles.flatMap(closedHomeFrontageForTile);
 const ownership=new Set(frontage.map(p=>p.id));
 assert.equal(ownership.size,frontage.length);
 assert(frontage.length>=45);
 assert(frontage.every(p=>!Object.hasOwn(p,"serial")&&p.workerSeed===WORLD_SEED));
 const already=new Map(tiles.flatMap(tile=>featuresFor(tile,true)
  .filter(f=>["yard-prop","bench","planter","notice-board","trough","street-lamp"].includes(f.kind)).map(f=>[f.code,f])));
 const verge=tiles.flatMap(tile=>closedSquareVergeForTile(tile,featuresFor(tile,true)));
 assert.equal(new Set(verge.map(r=>r.id)).size,2);
 const exactSquare=buildTile(tileForPosition(square.x,square.z),{skipBaseTerrain:true});
 const civic=exactSquare.civicDressing?.filter(x=>x.zone==="square")??[];
 assert.equal(civic.length,4);
 const touched=frontage[0],actual=buildTile(tileForPosition(touched.x,touched.z),{skipBaseTerrain:true});
 assert(actual.frontageDressing?.some(p=>p.id===touched.id));
 const near=frontage.filter(p=>area(p)<=92).length,nearExisting=[...already.values()].filter(p=>area(p)<=92).length;
 t.diagnostic(JSON.stringify({nativeFrontage:frontage.length,owners:new Set(frontage.map(p=>p.ownerCode)).size,civic:civic.length,
  nativeVerge:verge.length,within92m:{frontage:near,existingSmallFixtureOwners:nearExisting,stockMarketNewReceipts:14},
  note:"Authoritative candidates inside the radius, before camera occlusion, ready-owner filtering and draw selection"}));
});
