import assert from "node:assert/strict";
import test from "node:test";
import {visibleForestVerge} from "../src/forest-verge-presentation.ts";

test("only current ground draws can replace the same natural forest slot",()=>{
 const alternative={model:"forest-cairn",variant:1,routeTiles:[{key:"r1",serial:27},{key:"r2",serial:31}]} as const;
 const stamps=new Map([["r1",27],["r2",31]]);
 const current=(key:string)=>stamps.get(key);
 assert.equal(visibleForestVerge(alternative,true,current),alternative);
 assert.equal(visibleForestVerge(alternative,false,current),undefined);
 assert.equal(visibleForestVerge(undefined,true,current),undefined);
 assert.equal(visibleForestVerge({...alternative,routeTiles:[...alternative.routeTiles,alternative.routeTiles[0]]},true,current),undefined);
 assert.equal(visibleForestVerge({...alternative,variant:9},true,current),undefined);
 stamps.set("r2",32);
 assert.equal(visibleForestVerge(alternative,true,current),undefined);
 stamps.delete("r1");
 assert.equal(visibleForestVerge(alternative,true,current),undefined);
});
