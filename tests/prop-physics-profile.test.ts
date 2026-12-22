import assert from "node:assert/strict";
import {test} from "node:test";
import {PROP_PHYSICS_PROFILES as p,propDamageFromImpact,propPhysicsTier,validPropProfile} from "../src/prop-physics-profile.ts";

test("all authored objects use a valid shared profile",()=>{
  for(const [id,value] of Object.entries(p))assert(validPropProfile(value),id);
  assert.deepEqual(p.crate.sizeM,p.loadedCrate.sizeM);
  assert(p.crate.massKg<p.loadedCrate.massKg);
  assert.notDeepEqual(p.crate.centerOfMassM,p.loadedCrate.centerOfMassM);
});
test("invalid mass, dimensions, center or fragment cap are rejected",()=>{
  assert(!validPropProfile({...p.vase,massKg:0}));
  assert(!validPropProfile({...p.vase,sizeM:[.22,.38,Infinity]}));
  assert(!validPropProfile({...p.vase,centerOfMassM:[1,0,0]}));
  assert(!validPropProfile({...p.vase,durability:{crack:9,break:4,pieces:8}}));
});
test("ceramic cracks, then breaks once; repeated impacts cannot respawn pieces",()=>{
  const v=p.vase;
  assert.deepEqual(propDamageFromImpact(v,"intact",3),{state:"intact",pieces:0});
  assert.deepEqual(propDamageFromImpact(v,"intact",4),{state:"cracked",pieces:0});
  assert.deepEqual(propDamageFromImpact(v,"cracked",10),{state:"broken",pieces:3});
  assert.deepEqual(propDamageFromImpact(v,"broken",1000),{state:"broken",pieces:0});
});
test("one material-aware impact can break a plate but leave a planter and door intact",()=>{
  assert.equal(propDamageFromImpact(p.plate,"intact",5).state,"broken");
  for(const v of [p.planter,p.woodDoor,p.weakWallPanel])assert.equal(propDamageFromImpact(v,"intact",5).state,"intact");
});
test("weak panel and load-bearing wall have independent damage and mobility",()=>{
  assert.deepEqual(propDamageFromImpact(p.weakWallPanel,"intact",45),{state:"cracked",pieces:0});
  assert.deepEqual(propDamageFromImpact(p.weakWallPanel,"cracked",180),{state:"broken",pieces:4});
  assert.deepEqual(propDamageFromImpact(p.bearingWall,"intact",1e6),{state:"intact",pieces:0});
  assert.equal(propPhysicsTier(p.weakWallPanel,true,true,false),"static");
});
test("only nearby participating dynamic/hinged props ask for an awake body",()=>{
  assert.equal(propPhysicsTier(p.vase,false,true,true),"dormant");
  assert.equal(propPhysicsTier(p.vase,true,false,false),"static");
  assert.equal(propPhysicsTier(p.vase,true,true,false),"awake");
  assert.equal(propPhysicsTier(p.woodDoor,true,false,true),"awake");
});
