import assert from "node:assert/strict";
import {test} from "node:test";
import {caprineFlockForPasture,caprineSiteAt,caprinesAt,type CaprineStock} from "../src/domestic-caprines.ts";
import {cities,villages} from "../src/geography.ts";
import {enuToPosition,positionToEnu,greatCircleDistance,sourceToLonLat,type CanonicalPosition} from "../src/planet.ts";
import {resolveLivestockWaterAccess} from "../src/livestock-water-access.ts";
import {uniqueResolvedFarm} from "../src/resolved-farm-association.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {resolvedFarmPastureCandidatesFor} from "../src/world.ts";
import {resolveSeedCaprinePlacements,seededCaprinePlacementsFor} from "../src/world-domestic-caprines.ts";

const dryVillage=villages.find(x=>x.name==="Deep Sablewell")!, p=resolvedFarmPastureCandidatesFor(dryVillage)[0];
const admit=(a:typeof p,s:CaprineStock)=>caprineFlockForPasture(a,s,undefined,()=>45);

test("only one resolved matching farm may own a field, independent of candidate ordering",()=>{
  const farm={id:"A",ownerId:"owner"}, other={id:"B",ownerId:"different"}, duplicate={id:"C",ownerId:"owner"};
  assert.equal(uniqueResolvedFarm([other,farm],"owner"),farm);
  assert.equal(uniqueResolvedFarm([farm,other],"owner"),farm);
  assert.equal(uniqueResolvedFarm([farm,duplicate],"owner"),undefined);
  assert.equal(uniqueResolvedFarm([duplicate,farm],"owner"),undefined);
  assert.equal(uniqueResolvedFarm([farm,other],undefined),undefined);
  assert.equal(uniqueResolvedFarm([farm],undefined),farm);
  assert.equal(uniqueResolvedFarm([farm],"foreign"),undefined);
  assert.equal(uniqueResolvedFarm([{id:"D",ownerId:undefined}],undefined),undefined);
});

test("the fixed SEED field uses its real farm and does not also declare a horse paddock as pasture",()=>{
  const plan=settlementExteriorFor(dryVillage);
  const farm=plan.plots.find(x=>x.id===p.farmsteadId);
  const field=plan.plots.find(x=>x.id===p.pastureId);
  assert.ok(farm?.ownerId && field);
  assert.equal(p.ownerId,farm.ownerId);
  assert.equal(farm.service,"farmstead");
  assert.equal(field.fieldForm,"pasture");
  assert.ok(plan.plots.some(x=>x.fieldForm==="paddock" && x.id!==p.pastureId));
  assert.ok(resolvedFarmPastureCandidatesFor(dryVillage).every(r=>plan.plots.find(x=>x.id===r.pastureId)?.fieldForm==="pasture"));
});

test("initial SEED registry preserves exactly the same admitted stock with fixed ground and controlled supply",()=>{
  assert.ok(p);
  const [a]=resolveSeedCaprinePlacements([p],admit);
  assert.ok(a && a.flock.members.length>=3 && a.flock.members.length<=5);
  assert.equal(a.flock.ownerId,p.ownerId);
  assert.equal(a.flock.farmsteadId,p.farmsteadId);
  const a2=resolveSeedCaprinePlacements([{...p}],admit)[0];
  assert.deepEqual(a2,a);
  const ticks=[0,23,7200,15080,86400];
  const expected=ticks.map(t=>caprinesAt(a.flock,t));
  for(const i of [4,2,1,3,0])assert.deepEqual(caprinesAt(a2.flock,ticks[i]),expected[i]);
});

test("a farm cannot get duplicate flocks or reroll species for another field",()=>{
  const other={...p,pastureId:p.pastureId+"/TEST-ALTERNATE"};
  const visited:CaprineStock[]=[];
  const a=resolveSeedCaprinePlacements([p,other],(f,s)=>{
    visited.push(s);
    return visited.length===1?null:admit(f,s);
  });
  assert.ok(a.length===1);
  assert.equal(visited.length,2);
  assert.equal(visited[0].species,visited[1].species);
  assert.equal(visited[0].count,visited[1].count);
  assert.deepEqual(resolveSeedCaprinePlacements([other,p],(f,s)=>s.pastureId===visited[0].pastureId?null:
    admit(f,s)),a);
  assert.equal(resolveSeedCaprinePlacements([p,other],(f,s)=>admit(f,s)).length,1);
  assert.deepEqual(resolveSeedCaprinePlacements([p,p],admit),[]);
  assert.deepEqual(resolveSeedCaprinePlacements([p,{...other,ownerId:"different-owner"}],admit),[]);
});

test("production does not invent water in the fixed canonical pasture or a city",()=>{
  assert.ok(p.well);
  const wellM=greatCircleDistance(sourceToLonLat(p.centre.x,p.centre.z),sourceToLonLat(p.well.x,p.well.z));
  assert.ok(wellM>284 && wellM<286);
  const absent=seededCaprinePlacementsFor(dryVillage);
  assert.deepEqual(absent,[]);
  assert.equal(seededCaprinePlacementsFor(dryVillage),absent);
  assert.deepEqual(seededCaprinePlacementsFor(cities[0]),[]);
});

test("a fixed cached SEED pasture rechecks service opened, closed and reopened without rerolling stock",()=>{
  const ground=caprineSiteAt(p,p.centre.x,p.centre.z);
  const centre={...sourceToLonLat(p.centre.x,p.centre.z),elevation:ground.elevation};
  // Explicit test service/corridor. This is NOT a new world well or a known walking route.
  const approach=enuToPosition({east:42,north:0,up:0},centre);
  const source={id:"controlled-only/east-water-service",kind:"well" as const,approach};
  let open=false, queries=0;
  const supply=(species:CaprineStock["species"],origin:CanonicalPosition)=>{
    queries++;
    if(!open)return null;
    const d=positionToEnu(approach,origin),local=(i:number)=>enuToPosition({
      east:d.east*i/4,north:d.north*i/4,up:d.up*i/4,
    },origin);
    return resolveLivestockWaterAccess(species,origin,[{source,path:[origin,local(1),local(2),local(3),approach]}],()=>true);
  };
  assert.deepEqual(seededCaprinePlacementsFor(dryVillage,supply),[],"a closed first lookup is not cached as an admission");
  open=true;
  const first=seededCaprinePlacementsFor(dryVillage,supply);
  assert.ok(first.length>0 && queries>1);
  const tick=15080, state=first.map(a=>caprinesAt(a.flock,tick));
  open=false;
  assert.deepEqual(seededCaprinePlacementsFor(dryVillage,supply),[],"an admitted herd cannot bypass closure from cache");
  open=true;
  const reopened=seededCaprinePlacementsFor(dryVillage,supply);
  assert.deepEqual(reopened,first);
  assert.deepEqual(reopened.map(a=>caprinesAt(a.flock,tick)),state);
  assert.deepEqual(seededCaprinePlacementsFor(dryVillage),[],"there is still no production source proof for this site");
});

test("a known water distance at the centre does not waive access at lane ends",()=>{
  const centre=sourceToLonLat(p.centre.x,p.centre.z);
  const stock:CaprineStock={...p,species:"goat",count:3};
  const result=caprineFlockForPasture(p,stock,undefined,origin=>greatCircleDistance(origin,centre)<1e-5?42:Infinity);
  assert.equal(result,null);
});

test("bounded registry tries at most eight admitted-field candidates",()=>{
  const candidates=Array.from({length:12},(_,i)=>({...p,pastureId:p.pastureId+"/TEST/"+i}));
  let attempts=0;
  assert.deepEqual(resolveSeedCaprinePlacements(candidates,()=>{attempts++;return null;}),[]);
  assert.equal(attempts,8);
});

test("a settlement cannot admit more than two distinct farm flocks",()=>{
  const candidates=Array.from({length:4},(_,i)=>({...p,farmsteadId:p.farmsteadId+"/TEST/"+i,
    pastureId:p.pastureId+"/TEST/"+i}));
  const admitted=resolveSeedCaprinePlacements(candidates,admit);
  assert.equal(admitted.length,2);
  assert.equal(new Set(admitted.map(a=>a.flock.farmsteadId)).size,2);
  assert.deepEqual(resolveSeedCaprinePlacements([...candidates].reverse(),admit),admitted);
});
