import assert from "node:assert/strict";
import test from "node:test";
import {readFile,writeFile} from "node:fs/promises";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "../src/config.ts";
import {ASSET_URLS,assetMesh} from "../src/asset-meshes.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {createNativeEvidenceCache,type NativeEvidenceReply} from "../src/wolf-native-evidence-cache.ts";
import {wolfRegionFromWildernessCell,nominateWolfRegion,planCanonicalWolfRegion} from "../src/wolf-region-owner.ts";
import type {WildernessSite} from "../src/wilderness.ts";
import {registerNativeWolfResidency} from "../src/world-wolf-residency.ts";
import {provenRenderBorderStart} from "../src/wolf-native-border-provenance.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {localDayIndex,tickAtLocalTime} from "../src/clock.ts";
import {wolfPatrolStart} from "../src/wild-wolf-pack.ts";

const fakeSeed="SYNTHETIC-POLICY-ONLY",version="v5";
function fake(i:number):WildernessSite{
  const x=64+8*i,z=251+i;
  return {code:`${fakeSeed}/WILDERNESS/0/0/${i}`,name:"Synthetic rule input",kind:"forest",x,z,
    canonicalPosition:{...sourceToLonLat(x,z),elevation:0},radiusM:110,variant:i,yaw:0,description:"No world location test"};
}
test("region aliases, poles, stable order and cheap road pre-filter precede a bounded shortlist",()=>{
  const region=wolfRegionFromWildernessCell(0,0,fakeSeed,version)!;
  assert.deepEqual(wolfRegionFromWildernessCell(1,1,fakeSeed,version),region);
  assert.deepEqual(wolfRegionFromWildernessCell(-1024,0,fakeSeed,version),region);
  assert.deepEqual(wolfRegionFromWildernessCell(1024,0,fakeSeed,version),region);
  assert.equal(wolfRegionFromWildernessCell(-1,-1,fakeSeed,version)?.x,1022);
  assert.equal(wolfRegionFromWildernessCell(-1,-1,fakeSeed,version)?.z,-2);
  assert.equal(wolfRegionFromWildernessCell(0,256,fakeSeed,version),null);
  assert.notEqual(wolfRegionFromWildernessCell(0,0,fakeSeed,"v6")?.id,region.id);
  const records=Array.from({length:6},(_,i)=>fake(i));
  const first=nominateWolfRegion(region,records,()=>true,p=>p.site.code,fakeSeed,version);
  assert.equal(first.checked,1);assert.ok(first.winner);
  const failedRoad=first.winner.site.code, check=(p:WildernessSite)=>p.code!==failedRoad;
  const restarted=nominateWolfRegion(region,records,check,p=>p.site.code,fakeSeed,version);
  assert.ok(restarted.winner);assert.notEqual(restarted.winner.site.code,failedRoad);
  assert.deepEqual(nominateWolfRegion(region,[...records].reverse(),check,p=>p.site.code,fakeSeed,version),restarted);
  const calls:string[]=[];
  const empty=nominateWolfRegion(region,records,()=>true,p=>{calls.push(p.site.code);return null},fakeSeed,version);
  assert.equal(empty.winner,null);assert.equal(empty.checked,3);assert.equal(calls.length,3);
  assert.equal(empty.eligible,6);
  assert.equal(nominateWolfRegion(region,records,()=>false,()=>{throw Error("Road denied before route")},fakeSeed,version).checked,0);
});

test("only one real winning existing landmark in Alderwick's one fixed 2×2 province is native-certified",async t=>{
  const began=performance.now(),result=planCanonicalWolfRegion(832,44),selectionMs=performance.now()-began;
  assert.equal(result.state,"candidate");
  if(result.state!=="candidate")return;
  const picked=result.winner,plan=picked.route;
  assert.deepEqual(result.counts.map(x=>x.forests),[2,1,3,1]);
  assert.equal(result.selection.eligible,7);assert.equal(result.selection.checked,1);
  assert.equal(picked.site.code,`${WORLD_SEED}/WILDERNESS/832/45/1`);
  assert.deepEqual(picked.cell,[-6135,1449]);
  assert.equal(picked.rank,581205748);
  assert.equal(plan.required.length,12);
  const rev={seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION,meshRecipe:"native-main-9fdebe7",
    assetRevision:"verified-asset-independent",worldEpoch:"fixed-region-test"};
  const c=createNativeEvidenceCache(rev),req=c.request(plan.required);
  assert.ok("key" in req&&req.key);
  const prior=Object.getOwnPropertyDescriptor(globalThis,"self"),nativeFetch=globalThis.fetch;
  type Raw=Omit<NativeEvidenceReply,"workerRevision">;
  let response:Raw|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(r:Raw){response=r}}});
  globalThis.fetch=async(input,init)=>{
    const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return u.protocol==="file:"?new Response(await readFile(u)):nativeFetch(input,init);
  };
  t.after(()=>{globalThis.fetch=nativeFetch;if(prior)Object.defineProperty(globalThis,"self",prior);
    else Reflect.deleteProperty(globalThis,"self")});
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const nativeStart=performance.now();
  for(let i=0;i<plan.required.length;i++){
    const l=c.leaseNext(i*10)!;assert.ok(l);
    response=undefined;await renderTileJob(l.job,performance.now());
    const native=response as Raw|undefined;assert.ok(native?.data,native?.error);
    assert.equal(c.acknowledge(l.ticket,{...native,workerRevision:rev},i*10+1),i+1===plan.required.length?"complete":"partial");
  }
  assert.ok(Object.keys(ASSET_URLS).every(k=>assetMesh(k)));
  const workerMs=performance.now()-nativeStart;
  const receipt=c.read(req.key);assert.equal(receipt?.state,"ready");if(receipt?.state!=="ready")return;
  const proofStart=performance.now();
  const authority=registerNativeWolfResidency(...picked.cell,receipt.tiles);
  const proofMs=performance.now()-proofStart;
  assert.equal(authority.status,"registered");
  if(authority.status!=="registered")return;
  const missing=registerNativeWolfResidency(...picked.cell,receipt.tiles.map(t=>({...t,nativeAdaptive:undefined})));
  assert.equal(missing.status,"blocked");
  // Mutate one unrelated corner bottom in one formerly rejected patch: the
  // complete ordered border pattern can no longer attest any part of its suffix.
  const oldHit=receipt.tiles.find(t=>t.tile.key.endsWith("/1485120/724530/PATCH"));
  assert.ok(oldHit);
  const range=provenRenderBorderStart(oldHit.tile,oldHit.geometry.terrain,oldHit.nativeAdaptive);
  assert.notEqual(range,null);
  const malformed=receipt.tiles.map(t=>{
    if(t!==oldHit)return t;
    const terrain=t.geometry.terrain,position=terrain.positions.slice();
    position[3*terrain.indices[terrain.indices.length-1]+1]+=.2/SCALE;
    const changed={...terrain,positions:position};
    assert.equal(provenRenderBorderStart(t.tile,changed,t.nativeAdaptive),null);
    return {...t,geometry:{...t.geometry,terrain:changed}};
  });
  assert.equal(registerNativeWolfResidency(...picked.cell,malformed).status,"blocked");
  // Put a 32 cm tall standing wall into the physical terrain prefix,
  // preserving the exact proven skirt suffix and all its distinct indices.
  const centre=plan.territory.centre,frame=new LocalRenderFrame(centre.x,centre.z),
    transform=frame.patchTransform(oldHit.tile),yaw=transform.yawDegrees*Math.PI/180,
    co=Math.cos(yaw),si=Math.sin(yaw),floor=authority.pack.members[0].lane[0].elevation;
  const local=(x:number,y:number,z:number)=>{
    const dx=x/SCALE-transform.x,dz=z/SCALE-transform.z;
    return [co*dx-si*dz,y/SCALE,si*dx+co*dz];
  };
  const wall=[...local(.17,floor,-.14),...local(.17,floor,.14),...local(.17,floor+.32,0)];
  const trueWall=receipt.tiles.map(t=>{
    if(t!==oldHit)return t;
    const g=t.geometry.terrain, terrain={...g,positions:Float32Array.from([...wall,...g.positions]),
      indices:Uint32Array.from([0,1,2,...g.indices.map(x=>x+3)])};
    assert.equal(provenRenderBorderStart(t.tile,terrain,t.nativeAdaptive),(range as number)+3);
    return {...t,geometry:{...t.geometry,terrain}};
  });
  assert.equal(registerNativeWolfResidency(...picked.cell,trueWall).status,"blocked");

  const summary={
    region:result.region, counts:result.counts,prequalified:result.selection.eligible,
    shortlist:result.selection.shortlist.map(p=>({id:p.site.code,cell:p.cell,rank:p.rank})),
    chosen:{id:picked.site.code,cell:picked.cell,rank:picked.rank,territory:plan.territory.id,centre:plan.territory.centre},
    oneOnly:true,negativeControls:["missing provenance","tampered border","actual vertical terrain"],native:authority.status,proof:"evidence" in authority?authority.evidence:null,
    timing:{selectionMs,workerMs,proofMs,totalMs:performance.now()-began},payloadBytes:receipt.bytes,
    rendererWiringInTest:false,playback:authority.status==="registered"?(()=>{
      const pack=authority.pack,l=(s:number)=>tickAtLocalTime(3,s,pack.lon),start=wolfPatrolStart(pack,localDayIndex(l(43200),pack.lon),"dawn");
      return [start-1,start+1,start+16,start+28,start+53].map(l).map(t=>({tick:t,lead:authority.at(t)[0].action,
        animals:authority.at(t).map(a=>a.code)}));
    })():[],
  };
  await writeFile(new URL("../evidence/region-native.json",import.meta.url),JSON.stringify(summary,null,2)+"\n");
  console.log(JSON.stringify(summary));
  // A real blockage is an acceptable outcome: never certify a runner-up.
  if(authority.status==="registered"){
    assert.equal(authority.evidence.covered,144);
    assert.equal(authority.pack.members.length,3);
  }else assert.equal(authority.status,"blocked");
});
