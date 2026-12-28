import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {WORLD_SEED} from "../src/config.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT} from "../src/planet.ts";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {MEDIEVAL_POI_DRESSING_ART as ART} from "../src/medieval-poi-dressing-art.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {planNativePoiDressing,type NativePoiDressingInput} from "../src/poi-dressing-native-adapter.ts";
import {appendCriticalSiteGeometry} from "../src/site-geometry.ts";
import {criticalSites,siteAccessRoads} from "../src/sites.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {nativePoiRenderProp,rosefenStockSlot,ROSEFEN_ART} from "../src/rosefen-original-art.ts";
import {buildRosefenOriginalArt} from "../src/rosefen-original-art-body.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition} from "../src/world-core.ts";

const OWNER="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/9/SITE/1";
const foot="rim/landmark/9/face/1",dish="support/landmark/10/exposed-top/2";
const id=(anchor:string)=>JSON.stringify([OWNER,"poi-themed-dressing-v1",anchor]);
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});

function native(){
  const site=criticalSites.find(p=>p.code===OWNER);
  assert.ok(site&&site.archetype==="way-shrine"&&site.name==="Dunvale Pilgrim Ring");
  const tile=tileForPosition(site.x,site.z),road=siteAccessRoads.find(r=>r.code===site.access.branchCode);
  assert.equal(tile.key,"ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1205993/496343/PATCH");
  assert.ok(road);
  const data:TileGeometry={terrain:empty(),structures:empty(),detail:empty(),nature:empty()};
  assert.deepEqual(appendCriticalSiteGeometry(tile,data).codes,[OWNER]);
  const input:NativePoiDressingInput={seed:WORLD_SEED,site,tile,accessRoad:road,offeringSurfaceStart:300,
    structures:{mesh:data.structures,start:0,count:data.structures.indices.length},
    detail:{mesh:data.detail,start:0,count:data.detail.indices.length},
    readSurface(x,z){return {...finalSurfaceAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)};}};
  return {data,input};
}

test("Dunvale native assembly reuses a certified low plinth in one duplicate ground marker socket",t=>{
  const {data,input}=native();
  assert.equal(data.structures.indices.length,390);
  assert.equal(data.detail.indices.length,180);
  const bounds=[data.structures.positions.slice(),data.detail.positions.slice()];
  const rows=planNativePoiDressing(input);
  assert.deepEqual(rows,data.poiDressing);
  assert.deepEqual(rows.map(r=>r.model),["votive-incense-dish","offering-vessel","marked-votive-stone","shrine-plinth"]);
  assert(rows.every(r=>r.owner===OWNER&&r.theme==="poi-shrine"));
  assert.deepEqual(data.structures.positions,bounds[0]);
  assert.deepEqual(data.detail.positions,bounds[1]);
  const base=rows.find(p=>p.id===id(foot)),raised=rows.find(p=>p.id===id(dish));
  assert.ok(base&&raised);
  const surface=finalSurfaceAt(base.x,base.z),metric=sourceUnitsPerMetreAt(base.z);
  const probe=(x:number,z:number)=>finalSurfaceAt(base.x+(x*Math.cos(base.yaw)+z*Math.sin(base.yaw))*metric.x,
    base.z+(-x*Math.sin(base.yaw)+z*Math.cos(base.yaw))*metric.z);
  const [w,d]=ART["shrine-plinth"].footprintM;
  for(const x of [-w/2,0,w/2])for(const z of [-d/2,0,d/2]){
    const q=probe(x,z);
    assert.equal(q.water.kind,"none");assert(q.walkable);
    assert.equal(q.reservedUse,OWNER);assert.equal(q.groundHeight,surface.groundHeight);
  }
  assert(Math.abs(base.y-ART["shrine-plinth"].heightM/2-surface.groundHeight)<1e-10);
  assert(Math.abs(raised.y-ART["votive-incense-dish"].heightM/2-surface.groundHeight-1.02)<1e-5);
  assert.equal(raised.variant,1);
  // Exact original tagged landmark box top, not underlying sloping ground.
  const host=data.structures.positions.slice(300*3,330*3),axis=(j:number)=>Array.from(host).filter((_,i)=>i%3===j),
    xs=axis(0),ys=axis(1),zs=axis(2);
  const top=Math.max(...ys)*CANONICAL_METRES_PER_SOURCE_UNIT;
  assert(Math.abs(top-(raised.y-.065))<1e-5);
  const [W,D]=ART["votive-incense-dish"].footprintM,m=sourceUnitsPerMetreAt(input.site.z),c=Math.cos(raised.yaw),s=Math.sin(raised.yaw);
  for(const x of [-W/2,0,W/2])for(const z of [-D/2,0,D/2]){
    const X=raised.x-input.tile.minX-input.tile.size/2+(x*c+z*s)*m.x,Z=raised.z-input.tile.minZ-input.tile.size/2+(-x*s+z*c)*m.z;
    assert(X>=Math.min(...xs)&&X<=Math.max(...xs)&&Z>=Math.min(...zs)&&Z<=Math.max(...zs),"full native plinth footprint");
  }
  t.diagnostic(JSON.stringify({raised,top,hostTopSlope:0}));

  assert(ART["shrine-plinth"].heightM<ART["marked-votive-stone"].heightM);
  for(const r of [base,raised]){
    const g=themedArtGeometry({family:"poi",kind:r.model,variant:r.variant});
    assert.ok(g&&g.uvs.some((u,i)=>i%2===0&&u>2/3));
    assert.equal(g.triangles,r===base?64:144); // the replacement equals the old 64-triangle marker budget
    t.diagnostic(JSON.stringify({model:r.model,variant:r.variant,triangles:g.triangles,sizeM:g.sizeM}));
  }
  const g=themedArtGeometry({family:"poi",kind:raised.model,variant:raised.variant})!;
  const hash=(o:unknown)=>createHash("sha256").update(JSON.stringify(o)).digest("hex");
  // Byte-exact bowl and V0 fallback, including atlas, contact and tint.
  assert.equal(hash({positions:g.positions.slice(0,108*9),normals:g.normals.slice(0,108*9),uvs:g.uvs.slice(0,108*6),colors:g.colors.slice(0,108*12)}),"cdbc30a0e215698cc32d40adb93ee85e53bed3c26647de6e1a5fcf0b2ea3b55b");
  assert.equal(hash(themedArtGeometry({family:"poi",kind:"votive-incense-dish",variant:0})),"392a3b39bd5acac55b3d27e94d0984f1aec8889b277ecaf99ea9fef7c3097bd9");
  // Project the three actual rod boxes onto the east-facing public viewpoint's
  // horizontal axis. This is a source legibility proxy, not a screenshot test.
  const intervals=[108,120,132].map(start=>{
   const p=g.positions.slice(start*9,(start+12)*9),zs=[];
   for(let i=0;i<p.length;i+=3)zs.push(-p[i]*g.sizeM[0]*Math.sin(raised.yaw)+p[i+2]*g.sizeM[2]*Math.cos(raised.yaw));
   assert(g.colors.slice(start*12,(start+12)*12).every((v,i)=>v===[166,130,86,255][i%4]));
   assert(g.uvs.slice(start*6,(start+12)*6).filter((_,i)=>i%2===0).every(u=>u>2/3&&u<1));
   return [Math.min(...zs),Math.max(...zs)] as const;
  }).sort((a,b)=>a[0]-b[0]);
  assert(intervals.every(r=>r[1]-r[0]>=.012));
  assert(intervals[1][0]-intervals[0][1]>=.013&&intervals[2][0]-intervals[1][1]>=.012);
  t.diagnostic(JSON.stringify({sourceProjectedRodWidthsM:intervals.map(r=>r[1]-r[0]),sourceProjectedRodGapsM:[intervals[1][0]-intervals[0][1],intervals[2][0]-intervals[1][1]]}));
  // The actual observed close renderer is this deferred alternate, not stock.
  // The native receipt and stock eligibility guard stay exact for this owner.
  const receipt=nativePoiRenderProp(raised,WORLD_SEED,input.tile.key,7);assert.deepEqual(rosefenStockSlot({id:"exterior/"+input.tile.key,serial:7},receipt),{serial:7});
  assert.equal(receipt.id,raised.id);assert.equal(receipt.shrineOffering?.owner,OWNER);assert.deepEqual([receipt.x,receipt.y,receipt.z,receipt.yaw],[raised.x,raised.y,raised.z,raised.yaw]);
  const deferred=themedArtGeometry(ROSEFEN_ART,undefined,undefined,undefined,buildRosefenOriginalArt)!;assert.equal(deferred.triangles,144);assert.deepEqual(deferred.sizeM,g.sizeM);
  const deferredIntervals=[108,120,132].map(start=>{const p=deferred.positions.slice(start*9,(start+12)*9),zs=[];for(let i=0;i<p.length;i+=3)zs.push(-p[i]*deferred.sizeM[0]*Math.sin(raised.yaw)+p[i+2]*deferred.sizeM[2]*Math.cos(raised.yaw));return [Math.min(...zs),Math.max(...zs)] as const;}).sort((a,b)=>a[0]-b[0]);
  assert(deferredIntervals.every(r=>r[1]-r[0]>=.012));assert(deferredIntervals[1][0]-deferredIntervals[0][1]>=.011&&deferredIntervals[2][0]-deferredIntervals[1][1]>=.011);
  t.diagnostic(JSON.stringify({deferredSourceProjectedRodWidthsM:deferredIntervals.map(r=>r[1]-r[0]),deferredSourceProjectedRodGapsM:[deferredIntervals[1][0]-deferredIntervals[0][1],deferredIntervals[2][0]-deferredIntervals[1][1]]}));
});

test("Dunvale fails back to the old marker if only the wider base loses pad contact",()=>{
  const {input}=native(),rows=planNativePoiDressing(input),base=rows.find(p=>p.id===id(foot));
  assert.ok(base);
  const metric=sourceUnitsPerMetreAt(input.site.z),[w,d]=ART["shrine-plinth"].footprintM;
  const failedProbe={x:base.x+d*.5*metric.x,z:base.z-w*.5*metric.z}; // yaw = pi/2 at this stock socket
  let failed=0;
  const rejected=planNativePoiDressing({...input,readSurface:(x,z)=>{
    const q=input.readSurface(x,z);
    if(q&&Math.hypot(x-failedProbe.x,z-failedProbe.z)<1e-7){failed++;return {...q,walkable:false};}
    return q;
  }});
  assert(failed>=1,"only the proposed wider base samples this exact physical corner");
  assert.deepEqual(rejected.slice(0,3),rows.slice(0,3));
  const old=rejected[3];
  assert.ok(old);
  assert.equal(old.id,base.id);assert.equal(old.x,base.x);assert.equal(old.z,base.z);assert.equal(old.yaw,base.yaw);
  assert.equal(old.model,"marked-votive-stone");assert.equal(old.variant,0);
  assert.deepEqual(planNativePoiDressing({...input,limit:3}),rows.slice(0,3));
  assert.deepEqual(planNativePoiDressing({...input,tile:{...input.tile,size:4,level:16}}),[]);
  assert.deepEqual(planNativePoiDressing({...input,offeringSurfaceStart:301}).filter(p=>p.id===id(foot)&&p.model==="shrine-plinth"),[]);
  assert.deepEqual(planNativePoiDressing({...input,readSurface:(x,z)=>({...input.readSurface(x,z)!,reservedUse:"other-pad"})}),[]);
});
