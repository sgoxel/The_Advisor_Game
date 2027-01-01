import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {trimCarriedResidentProjection} from "../src/resident-query.ts";

/** Measured matched SG ID6 final receipts, tick3962, same camera and seed.
 * native-refusal ...1798842429987 and carried-current ...1798843434422.
 * The actual SEED rank start is35 mod80. Only fixture data, never runtime
 * spawn policy or special-case actor IDs. */
const facts=(rows:readonly [number,boolean][])=>rows.map(([code,indoors])=>({code,indoors,grounded:true}));
const previous=facts([[37,true],[38,false],[39,true],[56,false],[1,false],[5,false],[20,false],[25,false]]);
const next=facts([[37,true],[38,false],[39,true],[41,true],[56,false],[1,false],[20,false],[25,false]]);
const carry=previous.find(row=>row.code===5)!;
const project=(rows:typeof previous,actors=true)=>trimCarriedResidentProjection([carry,...rows.filter(row=>row.code!==carry.code)],Math.max(8,rows.length),actors);
const outdoors=(rows:typeof previous)=>rows.filter(row=>row.grounded&&!row.indoors).map(row=>row.code);
test("exact matched receipt: worker surrenders carried /5; outdoor /25 survives replacement indoor /41 within same eight slots",()=>{
 const prior=project(previous),fixed=project(next),broken=[carry,...next].slice(0,8);
 assert.deepEqual(outdoors(broken),[5,38,56,1,20]);
 assert.deepEqual(outdoors(prior),[5,38,56,1,20,25]);
 assert.deepEqual(fixed,prior,"preserve all prior actual surviving membership and relative order");
 assert.equal(fixed.length,8);
 assert.equal(new Set(fixed.map(row=>row.code)).size,8);
 assert.strictEqual(fixed.find(row=>row.code===25),next.find(row=>row.code===25));
});
test("no overflow and replaced carry preserve exact ordered membership; indoor-only inspection keeps its existing quota and order",()=>{
 assert.deepEqual(trimCarriedResidentProjection(previous,8,true),previous);
 assert.deepEqual(project(previous),[carry,...previous.filter(row=>row.code!==5)]);
 assert.deepEqual(project(next,false),[carry,...next].slice(0,8));
 assert.deepEqual(trimCarriedResidentProjection(next,8,false),next,"original indoor inspector membership unchanged without overflow");
});
test("all-outdoor overflow remains exactly bounded in existing carry-first order; ungrounded/indoor filler discarded first",()=>{
 const legal=facts([[5,false],[1,false],[20,false],[25,false]]);
 assert.deepEqual(trimCarriedResidentProjection(legal,3,true),legal.slice(0,3));
 const unresolved={code:99,grounded:false,indoors:false};
 const withFillers=[legal[0],{code:7,grounded:true,indoors:true},legal[1],unresolved,legal[2],legal[3]];
 assert.deepEqual(trimCarriedResidentProjection(withFillers,4,true),legal);
 const indoorCarry={code:88,grounded:true,indoors:true};
 assert.deepEqual(trimCarriedResidentProjection([...legal,indoorCarry],4,true),legal,"carried indoor fact never displaces outdoors");
 assert.deepEqual(trimCarriedResidentProjection([],4,true),[]);
 assert.deepEqual(trimCarriedResidentProjection(legal,0,true),[]);
});
test("production carried overlay preserves no-carry and no-inspector-quota changes, uses exact old limit and actor flag",()=>{
 const source=readFileSync(new URL("../src/simulation.ts",import.meta.url),"utf8");
 const region=source.slice(source.indexOf("  projectResidentView("),source.indexOf("  async tryBeginSelfDirectedSiteVisit("));
 assert.match(region,/if \(!this\.focusedRoutineWalks\.size\) return projected/);
 assert.match(region,/const limit = Math\.max\(floor, projected\.length\)/);
 assert.match(region,/contains\(actual\) && actual\.grounded/);
 assert.match(region,/trimCarriedResidentProjection\(\[\.\.\.carried,\.\.\.ordinary,\.\.\.carriedIndoor\],limit,view\.actors===true\)/);
});
