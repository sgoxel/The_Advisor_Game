import {test} from "node:test";
import assert from "node:assert/strict";
import {planBazaarSupplement} from "../src/bazaar-themed-dressing.ts";
test("additional bazaar dressing belongs to the old owner and leaves the full central walkway clear",()=>{
 const result=planBazaarSupplement("Kerran","real-market-01",28,24);
 assert.ok(result.length>=8&&result.length<=36);
 assert.ok(result.every(p=>p.bounds.z1<=-.33*24-1.61||p.bounds.z0>=.1*24+1.61));
 assert.ok(result.every(p=>p.y===.19&&p.model.faces==="+z"&&p.model.maxTriangles<=350));
 assert.ok(new Set(result.map(p=>p.model.key)).size>=2);
 assert.deepEqual(result,planBazaarSupplement("Kerran","real-market-01",28,24));
 assert.notDeepEqual(result.map(p=>p.id),planBazaarSupplement("Kerran","real-market-02",28,24).map(p=>p.id));
});
import {marketDressingReceipts} from "../src/bazaar-themed-dressing.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";

test("rotated bazaar receipts preserve metric support and identity in canonical source coordinates",()=>{
 const origin={code:"market-01",x:11,z:4000,y:12,widthM:28,depthM:24};
 const plain=marketDressingReceipts("Kerran",origin),raised=marketDressingReceipts("Kerran",{...origin,yawRad:Math.PI/2});
 const scale=sourceUnitsPerMetreAt(origin.z);
 assert.equal(plain.length,raised.length);
 assert.ok(plain.length>8);
 for(let i=0;i<plain.length;i++){
  const a=plain[i],b=raised[i];
  assert.equal(a.id,b.id);assert.equal(a.y,12.19);assert.equal(b.y,a.y);
  assert.ok(Math.abs((a.z-origin.z)/scale.z-(b.x-origin.x)/scale.x)<1e-8);
  assert.ok(Math.abs((a.x-origin.x)/scale.x+(b.z-origin.z)/scale.z)<1e-8);
 }
});
import {places} from "../src/geography.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {featuresFor,tileAt,WORLD_MIN,MAX_LEVEL} from "../src/world.ts";
import {buildTile} from "../src/geometry.ts";

test("authored Alderwick market emits canonical optional dressing in exactly its native tile owner",()=>{
 let match:ReturnType<typeof featuresFor>[number]|undefined,owner:ReturnType<typeof tileAt>|undefined;
 for(const place of places.slice(0,8)){
  const plot=settlementExteriorFor(place).plots.find(p=>p.service==="market");
  if(!plot)continue;
  for(const p of plot.candidates.slice(0,35)){
   const t=tileAt(MAX_LEVEL,Math.floor((p.x-WORLD_MIN)/2),Math.floor((p.z-WORLD_MIN)/2));
   const logical=featuresFor(t).find(f=>f.kind==="service"&&f.service==="market"&&f.code.includes(place.id)&&f.widthM!>=12&&f.depthM!>=14);
   if(!logical)continue;
   const geometry=buildTile(t,{skipBaseTerrain:true});
   if(!geometry.marketDressing?.length)continue;
   match=logical;owner=t;break;
  }
  if(match&&owner)break;
 }
 assert.ok(match&&owner,"no valid existing market had a native dressing packet");
 const emitted=buildTile(owner,{skipBaseTerrain:true}).marketDressing;
 assert.ok(emitted?.length);
 assert.deepEqual(emitted,buildTile(owner,{skipBaseTerrain:true}).marketDressing);
 assert.ok(emitted.every(row=>row.id.includes(match.code)&&row.y>match.y));
 assert.equal(buildTile(owner,{terrainOnly:true}).marketDressing,undefined);
});
