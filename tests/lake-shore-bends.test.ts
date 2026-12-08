import test from "node:test";
import assert from "node:assert/strict";
import { lakeShoreBendM, macroSampleAt } from "../src/macro-geography.ts";
import { naturalWaterKindAt } from "../src/hydrology.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as M, lonLatToSource, sourceToLonLat } from "../src/planet.ts";
import { finalSurfaceAt } from "../src/world.ts";

test("lake-shore bends are bounded and continuous around each lake",()=>{
  for(const r of [150,1500,12000]) for(let i=0;i<300;i++){
    const a=-Math.PI+i*2*Math.PI/300, phase=2.1;
    assert.ok(Math.abs(lakeShoreBendM(a,r,phase))<=7.5+1e-9);
    assert.ok(Math.abs(lakeShoreBendM(a,r,phase)-lakeShoreBendM(a+2*Math.PI,r,phase))<1e-7);
  }
});

test("the checked lake bank has real small bends and one shared wet/dry boundary",()=>{
 const p=lonLatToSource(-162.72277*Math.PI/180,36.06529*Math.PI/180);
 function cut(z:number){
  let lo=p.x-10,hi=p.x+10;
  const isLake=(x:number)=>macroSampleAt(sourceToLonLat(x,z)).domain==="Lake";
  assert.equal(isLake(lo),true);assert.equal(isLake(hi),false);
  for(let i=0;i<24;i++){const m=(lo+hi)/2;if(isLake(m))lo=m;else hi=m;}
  const x=(lo+hi)/2;
  for(const sign of [-1,1]){
    const probe=x+.015*sign, expected=sign<0?"lake":"none";
    assert.equal(naturalWaterKindAt(probe,z),expected);
    const surface=finalSurfaceAt(probe,z);
    assert.equal(surface.water.kind,expected);
    if(sign<0) assert.equal(surface.walkable,false);
    else assert.ok(Number.isFinite(surface.groundHeight), "dry bank keeps actual elevation; a steep lip need not be walkable");
  }
  return x*M*Math.cos(sourceToLonLat(x,z).lat);
 }
 const xs=Array.from({length:31},(_,i)=>cut(p.z+(i*2-30)/M));
 const line=xs.map((x,i)=>x-(xs[0]+(xs.at(-1)!-xs[0])*i/(xs.length-1)));
 assert.ok(Math.max(...line)-Math.min(...line)>6,"actual shoreline must move in metres rather than only shading");
 const phases=line.slice(1).map((x,i)=>Math.sign(x-line[i])).filter(Boolean);
 assert.ok(phases.slice(1).filter((d,i)=>d!==phases[i]).length>=2,"both directions of shoreline curvature remain visible");
});
