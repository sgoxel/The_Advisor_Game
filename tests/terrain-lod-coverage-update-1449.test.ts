import assert from "node:assert/strict";
import test from "node:test";
import * as pc from "playcanvas";
import {setLodCoverageIfChanged} from "../src/terrain-lod-coverage-update.ts";

// An actual PlayCanvas instance with empty CPU mesh and no graphics device.
// This exercises parameter installation/lookup/deletion/material rebinding,
// not shader rendering or a hardware performance measurement.
function fixture(){
 const material=new pc.StandardMaterial();
 material.setParameter("lodCoverage",1);
 const mesh=new pc.Mesh(null as unknown as pc.GraphicsDevice);
 const instance=new pc.MeshInstance(mesh,material);
 let writes=0;
 const counted={
  getParameters:()=>instance.getParameters(),
  setParameter:(name:string,value:number)=>{writes++;instance.setParameter(name,value);},
 };
 return {instance,material,apply:(v:number)=>setLodCoverageIfChanged(counted,v),
  read:()=>instance.getParameters().get("lodCoverage")?.data,writes:()=>writes,
  dispose(){instance.destroy();material.destroy();}};
}

test("material default never suppresses the first explicit instance scalar; equal values skip only duplicate writes",()=>{
 const a=fixture();
 try{
  assert.equal(a.read(),undefined);
  assert.equal(a.apply(1),true);
  assert.equal(a.read(),1);
  assert.equal(a.apply(1),false);
  assert.equal(a.writes(),1);
  const replacement=new pc.StandardMaterial();
  try{
   replacement.setParameter("lodCoverage",.25);
   a.instance.material=replacement; // engine rebuilds parameter lists on material swap
   assert.equal(a.apply(1),false); // existing explicit override still wins
   assert.equal(a.read(),1);
   a.instance.deleteParameter("lodCoverage");
   assert.equal(a.read(),undefined);
   assert.equal(a.apply(1),true);
   assert.equal(a.writes(),2);
  }finally{a.instance.material=a.material;replacement.destroy();}
 }finally{a.dispose();}
});

test("exact signed progress, duplicate suppression, and outgoing final reset remain intact",()=>{
 const f=fixture();
 try{
  for(const [value,changed] of [[-1e-7,true],[-1e-7,false],[-.15,true],[-.65,true],[-.65,false],[1,true],[1,false],[0,true],[-0,true]] as const){
   assert.equal(f.apply(value),changed);
   assert(Object.is(f.read(),value));
  }
  assert.equal(f.writes(),6);
 }finally{f.dispose();}
});

test("common current instances keep explicit one while newly admitted, incoming and outgoing masks track all original frame values",()=>{
 const fixtures=Array.from({length:62},fixture);
 try{
  const scalar=(i:number,t:number)=>t===1||i<56?1:i<61?t:-Math.max(t,1e-7);
  const progress=[0,.1,.1,.35,.75,1];
  let exactWrites=0;
  for(const t of progress)for(const [i,f] of fixtures.entries()){
   const value=scalar(i,t);
   f.apply(value);
   assert(Object.is(f.read(),value));
   exactWrites++;
  }
  assert.equal(exactWrites,372);
  assert.equal(fixtures.reduce((n,f)=>n+f.writes(),0),86);
  assert(fixtures.every(f=>f.read()===1),"retired outgoing instance reset must allow future cached reuse");
  const fresh=fixture();
  try{assert(fresh.apply(1));assert.equal(fresh.writes(),1);}
  finally{fresh.dispose();}
 }finally{fixtures.forEach(f=>f.dispose());}
});
