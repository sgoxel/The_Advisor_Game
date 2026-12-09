import assert from "node:assert/strict";
import {test} from "node:test";
import {heroGroundCoverForTile} from "../src/hero-ground-cover.ts";
import {billboardGuardRadius,billboardCardDimensions} from "../src/ground-billboard-data.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
type Surface=ReturnType<NonNullable<Parameters<typeof heroGroundCoverForTile>[1]>>;
const plain:Surface={water:{kind:"none",level:0,flowX:0,flowZ:0},walkable:true,traversal:"open",deckHeight:null,
 reservedUse:null,vegetationDensityScale:1,groundMaterial:"Meadow",groundHeight:14};
const tile={size:2,minX:0,minZ:0};

test("placement radius bounds the raised render card and gust at every orientation",()=>{
 const root={kind:"grass" as const,radiusM:1.35,heightM:.54};
 const {width,height}=billboardCardDimensions(root), radius=billboardGuardRadius(root);
 assert.ok(radius>root.radiusM*1.16+.18);
 for(const shoulder of [0,.25,.5,.75,1]){
  const far=Math.hypot(width*.5+height*.105,height+(width*1.04-height)*shoulder);
  assert.ok(far<radius);
 }
});
test("narrow road strip shrinks or rejects cards instead of moving seed roots",()=>{
 const x=1.05,half=.075, get=(u:number)=>Math.abs(u-x)<half?
  {...plain,groundMaterial:"Road",traversal:"road"} as const:plain;
 const clearance=(u:number,z:number,pad:number)=>Math.abs(u-x)<half+pad*sourceUnitsPerMetreAt(z).x;
 const baseline=heroGroundCoverForTile(tile,()=>plain);
 const protectedSet=heroGroundCoverForTile(tile,get,clearance);
 assert.ok(protectedSet.plants.length>0 && protectedSet.plants.length<baseline.plants.length);
 assert.ok(protectedSet.plants.every(p=>!clearance(p.x,p.z,billboardGuardRadius(p))));
 assert.ok(protectedSet.plants.some(p=>baseline.plants.some(b=>b.variant===p.variant&&b.radiusM>p.radiusM)));
 for(const p of protectedSet.plants){
  const b=baseline.plants.find(b=>b.variant===p.variant)!;
  assert.deepEqual([p.x,p.z,p.y,p.kind],[b.x,b.z,b.y,b.kind]);
 }
 assert.deepEqual(protectedSet,heroGroundCoverForTile(tile,get,clearance));
});
test("water, paving, decks and non-verified settlement greenery remain excluded",()=>{
 for(const patch of [{water:{...plain.water,kind:"lake" as const}},{groundMaterial:"Road" as const},{deckHeight:1},
   {reservedUse:"occupied"},{groundMaterial:"Settlement" as const}]){
  assert.equal(heroGroundCoverForTile(tile,()=>({...plain,...patch})).plants.length,0);
 }
 const open:Surface={...plain,groundMaterial:"Settlement",reservedUse:"PAD",vegetationDensityScale:0};
 const verified=heroGroundCoverForTile(tile,()=>open,()=>false,(x,z,pad)=>x>1+pad*sourceUnitsPerMetreAt(z).x);
 assert.ok(verified.plants.length>0);
 assert.ok(verified.plants.every(p=>p.x>1+billboardGuardRadius(p)*sourceUnitsPerMetreAt(p.z).x));
 assert.equal(heroGroundCoverForTile(tile,()=>open,()=>false,()=>false).plants.length,0);
});
