import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {fungalArtForSpecies,FUNGAL_ART_RECIPES,type FungalArtKind} from "../src/fungal-prop-art.ts";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
const originals=[
 {kind:"mushroom-cluster",name:"mushroom-cluster-132.json",digest:"a29984c2e4f5633fe1c9366988d835a2475e5e871e556ac4fd267db6bd568697",count:132,size:[.46,.34,.39]},
 {kind:"climbing-vine",name:"climbing-vine-128.json",digest:"d8dc66eebb951f1c01833b65f1b5a5b634dfa1a6afb15add0101337dd8b87713",count:128,size:[.48,.90,.14]}
] as const;
test("exact OpenCode geometry source hashes and every original vertex/order survive shared atlas registration",t=>{
 for(const a of originals){
  const bytes=readFileSync(new URL("../src/generated/fungal/"+a.name,import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),a.digest);
  const raw=JSON.parse(bytes.toString()),g=themedArtGeometry({family:"fungal",kind:a.kind,variant:0});assert(g);
  assert.equal(g.triangles,a.count);assert.deepEqual(g.sizeM,a.size);assert.equal(raw.nonEmissive,true);
  assert.deepEqual(g.positions,raw.triangles.flatMap((q:any)=>q.v.flatMap((i:number)=>raw.vertices[i])));
  assert.deepEqual(g.colors,raw.triangles.flatMap((q:any)=>Array.from({length:3},()=>[...q.rgb,255]).flat()));
  assert(g.normals.every(Number.isFinite));
  for(let i=0;i<g.normals.length;i+=3)assert(Math.abs(Math.hypot(...g.normals.slice(i,i+3))-1)<1e-10);
  for(let i=0;i<g.uvs.length;i+=2){const u=g.uvs[i];assert((u>0&&u<1/3)||(u>2/3&&u<1));}
  for(let axis=0;axis<3;axis++){
   const p=g.positions.filter((_,i)=>i%3===axis);assert(Math.min(...p)>=-.500001&&Math.max(...p)<=.500001);
  }
  assert(g.positions.some((v,i)=>i%3===1&&v===-.5),"actual base supported");
  const bytesEstimate=g.positions.length*4+g.normals.length*4+g.uvs.length*4+g.colors.length;
  t.diagnostic(JSON.stringify({kind:a.kind,triangles:g.triangles,size:g.sizeM,meshBytes:bytesEstimate,groups:FUNGAL_ART_RECIPES[a.kind].variants}));
 }
});
test("four species share bounded mushroom mesh geometry and one vine group; no per-species texture or emissive alpha",()=>{
 const kinds=["amber-cap","violet-cap","jade-glow","azure-glow"] as const;
 const keys=kinds.map(k=>fungalArtForSpecies("mushroom-cluster",k)!);
 keys.push(fungalArtForSpecies("climbing-vine","green-vine")!);
 assert.equal(new Set(keys.map(themedArtId)).size,5);
 const base=themedArtGeometry(keys[0])!;
 for(const k of keys.slice(1,4)){
  const g=themedArtGeometry(k)!;
  assert.deepEqual(g.positions,base.positions);assert.deepEqual(g.normals,base.normals);assert.deepEqual(g.uvs,base.uvs);
  assert.notDeepEqual(g.colors,base.colors);assert(g.colors.filter((_,i)=>i%4===3).every(a=>a===255));
 }
 assert.equal(fungalArtForSpecies("climbing-vine","amber-cap"),undefined);
 assert.equal(fungalArtForSpecies("mushroom-cluster","green-vine"),undefined);
 assert.equal(themedArtGeometry({family:"fungal",kind:"mushroom-cluster",variant:4}),undefined);
 const candidates=Array.from({length:60},(_,i)=>({id:"owner-"+i,group:themedArtId(keys[i%5]),distanceM:i/2,triangles:themedArtGeometry(keys[i%5])!.triangles}));
 const selected=selectThemedRenderProps(candidates,"low");assert.equal(selected.selected.length,60);
 assert.equal(selected.groups,5);assert(selected.submittedTriangles<selected.limits.triangles);
});

test("cave bracket art has closed positive shells within existing attached budget and shared atlas only",()=>{
 const art={family:"fungal",kind:"cave-bracket-fungus",variant:0} as const,g=themedArtGeometry(art);assert(g);
 const raw=JSON.parse(readFileSync(new URL("../src/generated/fungal/cave-bracket-fungus-120.json",import.meta.url)).toString());
 assert.equal(raw.vertices.length,66);assert.equal(g.triangles,120);assert.deepEqual(g.sizeM,[.24,.168,.135]);
 assert.equal(fungalArtForSpecies("cave-bracket-fungus","green-vine"),undefined);assert(raw.nonEmissive);
 assert(g.colors.filter((_,i)=>i%4===3).every(a=>a===255));assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u>2/3&&u<1));
 for(let c=0;c<3;c++){
  const edge=new Map<string,number[]>();let vol=0;
  for(const t of raw.triangles.slice(c*40,c*40+40)){
   const [a,b,d]=t.v.map((i:number)=>raw.vertices[i]);vol+=(a[0]*(b[1]*d[2]-b[2]*d[1])+a[1]*(b[2]*d[0]-b[0]*d[2])+a[2]*(b[0]*d[1]-b[1]*d[0]))/6;
   for(let j=0;j<3;j++){const u=t.v[j],v=t.v[(j+1)%3],key=[u,v].sort((a,b)=>a-b).join("/");const list=edge.get(key)??[];list.push(u<v?1:-1);edge.set(key,list);}
  }
  assert(vol>0);assert(edge.size===60);assert([...edge.values()].every(v=>v.length===2&&v[0]+v[1]===0));
 }
});
