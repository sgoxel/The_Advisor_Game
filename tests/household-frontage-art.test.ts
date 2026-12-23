import assert from "node:assert/strict";
import {test} from "node:test";
import {householdFrontageArt,type HouseholdFrontageArt} from "../src/household-frontage-art.ts";
import {selectThemedRenderProps,THEMED_PROP_BUDGETS} from "../src/themed-render-budget.ts";
import {themedArtGeometry,themedArtId,type ThemedArtKey} from "../src/themed-art-geometry.ts";

const models=[
 ["wood-crates","provision-crates",[.85,.82,.65],288,{family:"market",kind:"stacked-goods"}],
 ["woven-basket","woven-hamper",[.47,.40,.47],276,{family:"market",kind:"woven-basket"}],
 ["fuel-carrier","split-log-carrier",[.62,.67,.36],192,{family:"residence",kind:"hearth-tool-basket"}],
] as const;

test("six deterministic household silhouettes retain stock certified homes' envelopes and triangle ceilings",()=>{
 for(const [model,key,size,cap,prior] of models){
  const positions:number[][]=[],top:number[]=[];
  for(const variant of [0,1] as const){
   const art=householdFrontageArt(model,size,variant);assert(art);
   assert.deepEqual(art,{family:"household-frontage",kind:key,variant});
   assert.equal(householdFrontageArt(model,[size[0]+.001,size[1],size[2]],variant),undefined);
   const g=themedArtGeometry(art),old=themedArtGeometry({...prior,variant});assert(g&&old);
   assert.deepEqual(g,themedArtGeometry(art));
   assert.deepEqual(g.sizeM,size);assert.deepEqual(g.sizeM,old.sizeM);
   assert(g.triangles>0&&g.triangles<=old.triangles&&old.triangles===cap);
   assert(g.positions.every(x=>Number.isFinite(x)&&Math.abs(x)<=.50001));
   const ys=g.positions.filter((_,i)=>i%3===1);
   assert.equal(Math.min(...ys),-.5);
   assert(ys.filter(y=>y===-.5).length>=6,"flat exterior ground foot");
   assert.notDeepEqual(g.positions,old.positions);
   const bands=new Set(g.uvs.filter((_,i)=>i%2===0).map(u=>Math.floor(u*3)));
   assert.deepEqual([...bands].sort(),model==="fuel-carrier"?[0,1]:[0]);
   for(let i=0;i<g.normals.length;i+=3)assert(Math.abs(Math.hypot(...g.normals.slice(i,i+3))-1)<1e-8);
   positions.push(g.positions);top.push(Math.max(...ys));
  }
  assert.notDeepEqual(positions[0],positions[1],"seeded variants differ in shape, not only colour");
  if(model==="woven-basket"||model==="wood-crates")assert(top[0]-top[1]>.10,"visible lid/handle height change");
  if(model==="fuel-carrier")assert.notEqual(positions[0].length,positions[1].length,"additional split log vs unchanged load");
 }
 for(const protectedModel of ["glazed-basin","water-barrel","delivery-crate","washstand","kitchen-rack","constructor"]){
  for(const [, , size] of models)assert.equal(householdFrontageArt(protectedModel,size,0),undefined);
 }
 assert.equal(themedArtGeometry({family:"household-frontage",kind:"woven-hamper",variant:2} as unknown as HouseholdFrontageArt),undefined);
});

test("low-quality mixed owners keep the same IDs without relaxing either render cap",()=>{
 // Shapes and ownership categories mirror the checked Wheatfield /37 and
 // Fordwell /79 rows. Distances and surrounding groups here are synthetic,
 // not a claim that these geographically far homes share one visible shot.
 const house=[["37","wood-crates",0],["37","woven-basket",1],["79","fuel-carrier",0],["79","woven-basket",0]] as const;
 const seed="ADVISOR-0126-THORNMERE",settle=seed+"/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0";
 const matched=[
  {family:"market",kind:"stacked-goods",variant:0},
  {family:"market",kind:"woven-basket",variant:0},
  {family:"market",kind:"woven-basket",variant:1},
  {family:"residence",kind:"hearth-tool-basket",variant:0},
  {family:"natural",kind:"fallen-branch",variant:0},
  {family:"poi",kind:"carved-fragment",variant:1},
  {family:"market",kind:"merchant-stall",variant:0},
  {family:"natural",kind:"rotting-stump",variant:0},
  {family:"market",kind:"street-bench",variant:0},
  {family:"medieval",kind:"barrel",variant:1},
  {family:"poi",kind:"offering-vessel",variant:0},
  {family:"medieval",kind:"wash-basin",variant:0},
 ] as const satisfies readonly ThemedArtKey[];
 const row=(id:string,distanceM:number,art:ThemedArtKey)=>{
  const g=themedArtGeometry(art);assert(g,themedArtId(art));
  return {id,distanceM,group:themedArtId(art),triangles:g.triangles};
 };
 const ambient=matched.flatMap((art,i)=>Array.from({length:4},(_,j)=>row("mixed-owner/"+i+"/"+j,15+i*2+j*.3,art)));
 function source(replace:boolean){
  return [...ambient,...house.map(([owner,model,variant],i)=>{
   const d=models.find(([key])=>key===model)!;
   const id=JSON.stringify([seed,seed+"/v5/F/0/0/0/0/"+settle+"/RESIDENCE/"+owner,"frontage-v1","left/"+(i%2===0?.62:1.54)]);
   const prior={...d[4],variant}, art=replace?householdFrontageArt(model,d[2],variant)??prior:prior;
   return row(id,4+i,art);
  })];
 }
 const old=selectThemedRenderProps(source(false),"low"),fresh=selectThemedRenderProps(source(true).reverse(),"low",new Set(old.selected.map(p=>p.id)));
 assert.equal(old.groups,12);assert.equal(fresh.groups,16);
 assert.equal(old.selected.length,52);assert.deepEqual(fresh.selected.map(p=>p.id),old.selected.map(p=>p.id));
 assert(fresh.submittedTriangles<=old.submittedTriangles&&fresh.submittedTriangles<=THEMED_PROP_BUDGETS.low.triangles);
 assert.equal(fresh.limits,THEMED_PROP_BUDGETS.low);
 // A 17th group can legitimately lose to closer groups. A cap is a safety
 // bound, not a guarantee of unchanged visibility across arbitrary layouts.
 const overflow=[{id:"far-new-group",group:"far-new-group",distanceM:63,triangles:12}];
 const saturated=selectThemedRenderProps([...source(true),...overflow],"low");
 assert.equal(saturated.groups,16);
 assert(!saturated.selected.some(p=>p.id==="far-new-group"));
});
