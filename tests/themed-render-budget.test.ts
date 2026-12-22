import {test} from "node:test";
import assert from "node:assert/strict";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
test("independent themes share one cap while lightweight art still fills 100+ visible slots",()=>{
 const rows=Array.from({length:380},(_,i)=>({id:"owner-"+i,group:["market","home","forest","cave","mine","ruin"][i%6]+"/"+(i%3),distanceM:i/20,triangles:120}));
 const low=selectThemedRenderProps(rows,"low");
 assert.equal(low.selected.length,120);assert.equal(low.submittedTriangles,14400);assert.equal(low.groups,6);
 assert.deepEqual(selectThemedRenderProps([...rows].reverse(),"low").selected,low.selected);
 assert.equal(selectThemedRenderProps(rows,"high").selected.length,160);
});
test("high triangle cost and extra batches cannot bypass a mobile cap",()=>{
 const rows=Array.from({length:60},(_,i)=>({id:"g"+i,group:"new/"+i,distanceM:i,triangles:200}));
 const body=selectThemedRenderProps(rows,"low");
 assert.equal(body.groups,16);
 const expensive=Array.from({length:130},(_,i)=>({id:"e"+i,group:"ruin",distanceM:i/5,triangles:300}));
 const other=selectThemedRenderProps([...expensive,{...expensive[0]},{id:"far",group:"ruin",distanceM:100,triangles:12}],"low");
 assert.equal(other.selected.length,80);assert.equal(other.submittedTriangles,24000);
 assert.equal(new Set(other.selected.map(x=>x.id)).size,80);
});
