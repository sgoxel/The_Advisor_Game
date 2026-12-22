import {test} from "node:test";
import assert from "node:assert/strict";
import {planWorldPropOwner,worldPropThemeKinds,worldPropLimits,type WorldPropAnchor,type WorldPropTheme,type WorldPropRecipe,type WorldPropKind} from "../src/world-prop-placement.ts";
const themes:WorldPropTheme[]=["home","street","market","forest","cave-natural","mine-worked","poi-ruin","poi-shrine"];
const recipes=Object.fromEntries(themes.flatMap(t=>worldPropThemeKinds(t)).map(k=>[k,{width:.86,depth:.75,slopeMax:.18,variants:3}])) as Record<WorldPropKind,WorldPropRecipe>;
const market:WorldPropAnchor[]=Array.from({length:160},(_,i)=>{
 const col=i%16,row=Math.floor(i/16);
 return {key:"authorized-stall-slot/"+i,theme:"market",use:"stall",x:col*1.65+1,z:row*1.8+1,heading:0,priority:1,alternatives:[[0,0]]};
});
const bounds={x0:0,z0:0,x1:28,z1:19};
const aisle={x0:11.8,z0:0,x1:13.2,z1:19};
const input={seed:"Alderwick",owner:"settlement/market/0",anchors:market,ownerBounds:bounds,exclusions:[aisle],recipes,ground:()=>({y:12,slope:0,wet:false})};
test("same canonical owner repeats the placement IDs and poses despite anchor enumeration order",()=>{
 const p=planWorldPropOwner(input);
 assert.ok(p.length>=100&&p.length<=worldPropLimits.near);
 assert.equal(new Set(p.map(m=>m.id)).size,p.length);
 assert.deepEqual(p,planWorldPropOwner({...input,anchors:[...market].reverse()}));
 assert.ok(p.some((a,i)=>a.kind!==planWorldPropOwner({...input,seed:"Kerran"})[i].kind));
 assert.ok(p.every(a=>a.bounds.x1<=aisle.x0||a.bounds.x0>=aisle.x1));
 assert.ok(p.every(a=>a.y===12&&worldPropThemeKinds("market").includes(a.kind)));
 assert.ok(new Set(p.map(a=>a.kind)).size>=5);
});
test("the eight context recipes expose recognizable and distinct starter choices",()=>{
 for(const theme of themes) assert.ok(new Set(worldPropThemeKinds(theme)).size>=5);
 assert.ok(!worldPropThemeKinds("forest").includes("market-umbrella"));
 assert.ok(!worldPropThemeKinds("cave-natural").includes("handcart"));
 assert.ok(worldPropThemeKinds("mine-worked").includes("handcart"));
 assert.notDeepEqual(worldPropThemeKinds("poi-ruin"),worldPropThemeKinds("poi-shrine"));
 const wrong={...market[0],theme:"forest" as const};
 assert.deepEqual(planWorldPropOwner({...input,anchors:[wrong]}),[]);
});
test("duplicate anchors, wet footprint corners, steep ground, and neighboring owner edges cannot decorate",()=>{
 assert.deepEqual(planWorldPropOwner({...input,anchors:[market[0],market[0]]}),[]);
 assert.deepEqual(planWorldPropOwner({...input,anchors:[market[0]],ground:x=>({y:4,slope:0,wet:x<.95})}),[]);
 assert.deepEqual(planWorldPropOwner({...input,anchors:[market[0]],ground:x=>({y:4+x,slope:.05,wet:false})}),[]);
 assert.deepEqual(planWorldPropOwner({...input,anchors:[{...market[0],x:0}]}),[]);
 const more={...market[0],key:"safe-other",priority:2,alternatives:[[0,0],[2,0]] as const};
 const taken=planWorldPropOwner({...input,anchors:[market[0],more]});
 assert.deepEqual(taken.map(o=>o.anchorKey),["safe-other"]);
 assert.equal(planWorldPropOwner({...input,limit:5}).length,5);
});
