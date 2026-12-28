import assert from "node:assert/strict";
import {test} from "node:test";
import {FARM_LIVESTOCK_PARCEL_RULE,resolveInitialFarmLivestockParcel,type FarmParcelRule,
  type FarmParcelPlacement,type FarmParcelWorldAuthority} from "../src/world-farm-livestock-parcel.ts";

// Exact known site/plot/resident identities. The initial right, certified
// footprint and optional relation itself are controlled fixture records only.
const seed="ADVISOR-0126-ALDERWICK",world={seed,foundation:"fixture-v1",
  placeCode:seed+"/v4/CONT/2/COUNTRY/11/SETTLEMENT/v2/CITY/1/VILLAGE/8"};
const {placeCode}=world, prefix=seed+"/v5/F/2/11/1/8/", ownerId=placeCode+"/RESIDENT/3",
  farmsteadId=placeCode+"/PLOT/FARMSTEAD",paddockId=placeCode+"/PLOT/FIELD/0";
const rule:FarmParcelRule={...world,version:FARM_LIVESTOCK_PARCEL_RULE,kind:"initial-livestock-parcel-right",farmsteadId,paddockId,ownerId};
const farm={id:farmsteadId,featureCode:prefix+farmsteadId,placeCode,kind:"farmstead",ownerId,point:{x:-126780,z:-27748}} as const;
const field={id:paddockId,featureCode:prefix+paddockId,placeCode,kind:"field",form:"paddock",footprintShape:"rectangle",
  ownerId:null,yawRad:.6899052541700262,widthM:21.045282009989023,depthM:19.045282009989023,
  point:{x:-126792.0166821438,z:-27760.292532643347}} as const;
const lookup=(rows:readonly FarmParcelPlacement[]=[farm,field]):FarmParcelWorldAuthority["emittedAt"] =>
  (_p,id)=>rows.filter(a=>a.id===id);
const verify:FarmParcelWorldAuthority["verifyLocalPlacement"] = place=>{
  // The projection and site authorization are fixtures; no real World claim.
  const toPoint=({eastM,forwardM}:{eastM:number;forwardM:number}) =>
    ({x:place.field.point.x+eastM*.07,z:place.field.point.z+forwardM*.06});
  return {verdict:"clear",featureCode:prefix+place.troughId,centre:toPoint(place.footprint.centre),
    depositStance:toPoint(place.depositStance),animalStance:toPoint(place.animalStance)};
};
const authority:FarmParcelWorldAuthority={emittedAt:lookup(),claimsFor:()=>[],verifyLocalPlacement:verify};

test("one explicit exact field right yields one same-owner dependent trough, with unchanged authored inputs and no water right",()=>{
  const resolved=resolveInitialFarmLivestockParcel(world,rule,authority);
  assert.ok(resolved);
  assert.equal(resolved.ownerId,farm.ownerId);
  assert.equal(resolved.farmsteadId,farmsteadId);
  assert.equal(resolved.paddockId,paddockId);
  assert.equal(resolved.trough.id,prefix+paddockId+"/LIVESTOCK-TROUGH");
  assert.deepEqual([resolved.trough.footprint.widthM,resolved.trough.footprint.depthM],[1.9,.8]);
  assert.equal(field.ownerId,null,"pure relation does not mutate World");
  assert.deepEqual(resolved,resolveInitialFarmLivestockParcel(world,rule,authority));
  assert.ok(Object.isFrozen(resolved)&&Object.isFrozen(resolved.trough.depositStance));
  assert.ok(!("water" in resolved)&&!("source" in resolved)&&!("potable" in resolved)&&!("capacityMl" in resolved.trough));
});
test("absent, wrong version, foreign generation, wrong farmer or unrelated field fails without granting ownership",()=>{
  let reads=0;
  const noRead={...authority,emittedAt:()=>{reads++;return [];},verifyLocalPlacement:()=>{reads++;return null;}};
  assert.equal(resolveInitialFarmLivestockParcel(world,null,noRead),null);
  for(const r of [
    {...rule,version:"old"},{...rule,kind:"campaign-retrofit"},{...rule,foundation:"other"},{...rule,seed:"foreign"},
    {...rule,ownerId:placeCode+"/RESIDENT/4"},{...rule,farmsteadId:placeCode+"/PLOT/FARMSTEAD/2"},{...rule,paddockId:"unrelated"},
  ])
    assert.equal(resolveInitialFarmLivestockParcel(world,r as FarmParcelRule,noRead),null);
  assert.equal(reads,0);
});
test("unavailable, foreign, already-owned, competing or non-paddock World records never fall back to a neighbour",()=>{
  const queried:string[]=[];
  const another={...field,id:placeCode+"/PLOT/FIELD/1"};
  for(const rows of [
    [farm,another],[farm,field,field],[{...farm,placeCode:"other"},field],[farm,{...field,ownerId:"other"}],
    [farm,{...field,ownerId}],[farm,{...field,form:"orchard"}],[farm,{...field,footprintShape:"irregular"}],
    [farm,{...field,depthM:3}],[farm,{...field,depthM:100}],[field],
  ] as FarmParcelPlacement[][]) {
    const a={...authority,emittedAt:(p:string,id:string)=>{queried.push(id);return lookup(rows)(p,id);}};
    assert.equal(resolveInitialFarmLivestockParcel(world,rule,a),null);
  }
  assert.ok(queried.every(id=>id===farmsteadId||id===paddockId));
  for(const claims of [null,["another-farm"],["road"],["already-issued"]])
    assert.equal(resolveInitialFarmLivestockParcel(world,rule,{...authority,claimsFor:()=>claims}),null);
});
test("a wet, blocked or unverified slot cannot be replaced; exact footprint and both stances go to the geometry authority",()=>{
  let queried=0;
  const blocked:FarmParcelWorldAuthority["verifyLocalPlacement"]=candidate=>{
    queried++;
    assert.equal(candidate.paddockId,paddockId);
    assert.equal(candidate.field.featureCode,field.featureCode);
    assert.notDeepEqual(candidate.footprint.centre,candidate.depositStance);
    assert.notDeepEqual(candidate.depositStance,candidate.animalStance);
    return null; // wet/reserved/route unavailable: all withhold positive proof
  };
  assert.equal(resolveInitialFarmLivestockParcel(world,rule,{...authority,verifyLocalPlacement:blocked}),null);
  assert.equal(queried,1);
  for(const unusable of [
    (p:NonNullable<ReturnType<typeof verify>>)=>({...p,verdict:"blocked" as const}),
    (p:NonNullable<ReturnType<typeof verify>>)=>({...p,featureCode:p.featureCode+"/wrong"}),
    (p:NonNullable<ReturnType<typeof verify>>)=>({...p,animalStance:p.depositStance}),
  ])
    assert.equal(resolveInitialFarmLivestockParcel(world,rule,{...authority,verifyLocalPlacement:c=>unusable(verify(c)!)}),null);
});
