import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import test from "node:test";
import {alder,kerran,verifiedIdentityCases,verifyWorldDeltaCases} from "./fixtures/world-entity-delta-cases-1396.ts";
import {MILLWELL_PILOT_ID} from "../src/residence-lived-in-plan.ts";
// Resolve authentic normal-world identities (not a second invented physics pilot).
function actual(seed:string,x:number,z:number,fracture=false){
 const code=`
 globalThis.__ADVISOR_SEED__=${JSON.stringify(seed)};
 const {featuresFor,WORLD_SEED}=await import('./src/world.ts');
 const {inspectionTile}=await import('./src/inspection-view.ts');
 const {residenceInteriorSource}=await import('./src/residence-interior-source.ts');
 const {buildResidenceTileShell}=await import('./src/residence-tile-shell.ts');
 const {seededItems}=await import('./src/inventory.ts');
 const x=${x},z=${z},tile=inspectionTile(x,z);
 const f=featuresFor(tile).find(f=>f.kind==='residence'&&Math.hypot(f.x-x,f.z-z)<.00001);
 if(!f?.ownerId||WORLD_SEED!==${JSON.stringify(seed)})throw Error('missing real native owner');
 const items=seededItems(f.ownerId);if(!items.length)throw Error('no native item');
 const out={owner:f.ownerId,entity:items[0].code,home:f.code};
 if(${fracture}){
  const source=residenceInteriorSource(f,8);
  const packet=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:f.y,insideY:f.y},{preparePhysicsProps:true});
  if(!packet?.livedIn||!packet.physicsProps?.length)throw Error('no real native Millwell prop recipe');
  const {halfWidthM,nearM,farM}=packet.livedIn;
  out.physics={specs:packet.physicsProps,halfWidthM,nearM,farM};
 }
 console.log('NATIVE '+JSON.stringify(out));
 `;
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const result=spawnSync(process.execPath,["--experimental-strip-types","--input-type=module","-e",code],{env,encoding:"utf8",timeout:120000});
 assert.equal(result.status,0,result.stdout+"\n"+result.stderr);
 return JSON.parse(result.stdout.split("\n").find(l=>l.startsWith("NATIVE "))!.slice(7));
}
test("actual native entities in different SEEDs and campaigns isolate sparse durable terminal slots; inspection and refused proposals never write",{timeout:240000},t=>{
 const a=actual(alder,-48958.6611101429,11606.306284732935);
 const k=actual(kerran,-30818.430299504722,14953.6824095376,true);
 const [expectedA,expectedK]=verifiedIdentityCases();
 assert.equal(a.owner,expectedA.owner);assert.equal(a.entity,expectedA.entity);
 assert.equal(k.owner,expectedK.owner);assert.equal(k.entity,expectedK.entity);assert.equal(k.home,MILLWELL_PILOT_ID);
 assert.deepEqual(k.physics.specs.map(p=>[p.id,p.profile]),expectedK.physics.specs.map(p=>[p.id,p.profile]));
 t.diagnostic("Actual native owners: "+a.owner+" and "+k.owner);
 verifyWorldDeltaCases(a,k);
});
