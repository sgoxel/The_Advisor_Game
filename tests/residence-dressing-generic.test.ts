import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import test from "node:test";

const seed=process.env.AD_GENERIC_HOME_TEST_SEED;
if(!seed){
 for(const route of ["ADVISOR-0126-ALDERWICK","ADVISOR-0126-KERRAN"]){
  test(route+" actual admitted shell confirms bounded generic home props", {timeout:120000}, ()=>{
   const env:NodeJS.ProcessEnv={...process.env,AD_GENERIC_HOME_TEST_SEED:route};
   delete env.NODE_TEST_CONTEXT;
   const r=spawnSync(process.execPath,["--experimental-strip-types","--test",fileURLToPath(import.meta.url)],{
    env,encoding:"utf8",timeout:110000,windowsHide:true,
   });
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+"\n"+r.stderr);
   assert.match(r.stdout,/real installed geometry/);
  });
 }
}else{
 test(seed+" real installed geometry, owner and inventory",async()=>{
  Object.assign(globalThis,{__ADVISOR_SEED__:seed});
  const {villages}=await import("../src/geography.ts");
  const {settlementHomeAnchorFor}=await import("../src/settlement-exterior.ts");
  const {featuresFor,tileForPosition,WORLD_SEED,finalSurfaceAt}=await import("../src/world.ts");
  const {inspectionTile}=await import("../src/inspection-view.ts");
  const {buildTile}=await import("../src/geometry.ts");
  const {LazySimulation}=await import("../src/simulation.ts");
  const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
  const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
  const {planGenericHomeDressing,genericHomeDressingCurrent}=await import("../src/residence-dressing-generic.ts");
  assert.equal(WORLD_SEED,seed);
  const k=seed==="ADVISOR-0126-KERRAN";
  const feature=k?featuresFor(tileForPosition(-30830.681277710733,14955.112046167415,14),true)
   .find(f=>f.kind==="residence"&&f.name==="Briar House"):(()=>{
    const {x,z}=settlementHomeAnchorFor(villages[0],37);
    return featuresFor(tileForPosition(x,z,14),true).find(f=>f.kind==="residence"&&f.code.endsWith("/RESIDENCE/37"));
   })();
  assert(feature);assert.equal(feature.name,k?"Briar House":"Hearthbrook House");assert(feature.ownerId);
  const tile=inspectionTile(feature.x,feature.z);assert(tile);
  const stock=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
  const source=stock.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.closedLeafDetailRange);
  const access=new LazySimulation().residenceCameraAccess(feature.ownerId,source);assert(access.ok);
  const sample=(t:number)=>finalSurfaceAt(source.entranceX-t*source.sinYaw*source.unitsPerMetreX,
   source.entranceZ-t*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
  const p=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(p);
  const stamp={tileKey:tile.key,serial:28,seed,interiorId:feature.code};
  const input={tile,packet:p,source,access,installed:stamp,opened:{...stamp},inventory:{stamp:{...stamp},complete:true as const,fixtures:[]}};
  const rows=planGenericHomeDressing(input);
  assert.deepEqual(rows.map(r=>[r.recipe.key,r.storey]),[["travel-trunk",0],["washstand",k?1:0]]);
  assert(rows.every(r=>r.recipe.physics==="static-dressing"));
  assert.equal(new Set(rows.map(r=>r.id)).size,2);
  assert.deepEqual(planGenericHomeDressing(input),rows);
  const sameStamp={...stamp,serial:29};
  assert.deepEqual(planGenericHomeDressing({...input,installed:sameStamp,opened:sameStamp,
   inventory:{...input.inventory,stamp:sameStamp}}).map(r=>r.id),rows.map(r=>r.id));
  assert(!genericHomeDressingCurrent(rows[0],sameStamp,sameStamp));
  assert(genericHomeDressingCurrent(rows[0],stamp,input.opened));
  for(const row of rows){
   const [x,y,z]=row.centerM,floor=p.shell.floors[row.storey];
   assert.equal(residenceFootSupport(p.shell,x,z,{minYM:floor.yM-.001,maxYM:floor.yM+.001}),floor.yM);
   const visualLift=row.sceneCenterM[1]-y;
   assert(Math.abs(visualLift-(row.storey===0?.035:0))<.001);
   assert(row.bounds.x1<-.86||row.bounds.x0>.86);
   const o=p.placement.fromWorld(row.worldCenter);
   assert(Math.abs(o.acrossM-x)<1e-6&&Math.abs(o.inwardM-z)<1e-6);
   for(const flight of p.shell.stairs){
    const [l,n,r,f]=flight.opening;
    assert(row.bounds.x1<l||row.bounds.x0>r||row.bounds.z1<n-.82||row.bounds.z0>f+.89);
   }
  }
  assert.deepEqual(planGenericHomeDressing({...input,inventory:undefined}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,access:undefined}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,access:{...access,actor:"not the resident"}}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,opened:sameStamp}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,source:{...source,entranceX:source.entranceX+.008}}),[]);
  const occupied={x0:-10,x1:10,y0:0,y1:6,z0:0,z1:15};
  assert.deepEqual(planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[occupied]}}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,mesh:{...p.mesh,supports:[]}}}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,shell:{...p.shell,ceiling:{...p.shell.ceiling,panels:[]}}}}),[]);
  if(k){
   const [stairs]=p.shell.stairs;assert(stairs?.steps.length);
   assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,shell:{...p.shell,stairs:[]}}}),[]);
  }
  const rebuilt=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(rebuilt);
  assert.deepEqual(p.mesh,rebuilt.mesh,"existing door/floor/collision inputs are untouched");
 });
}
