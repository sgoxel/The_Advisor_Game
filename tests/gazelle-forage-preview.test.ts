import assert from "node:assert/strict";
import test from "node:test";
import {gazelleModel} from "../src/gazelle-model.ts";
import {gazelleStateAt,GAZELLE_TERRITORY_LEVEL,GAZELLE_FOOTPRINT_M} from "../src/gazelle-herd.ts";
import {gazelleRegistryLookup} from "../src/gazelle-worker.ts";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "../src/config.ts";
import {canonicalCell,greatCircleDistance} from "../src/planet.ts";
import {tickAtLocalTime} from "../src/clock.ts";
import {gazelleForagePoseKey,gazelleForagePreviewMesh,gazelleForagePreviewCacheSize,GAZELLE_FORAGE_PREVIEW_LIMIT,type GazelleForageKey} from "../src/gazelle-forage-preview.ts";

test("explicit native grazing in existing lake-2 territory permits near animation; rest, walk, close and moving grazing cannot",t=>{
 const point={lon:-2.840048749607889,lat:.6294588751800733};
 const id=canonicalCell(point.lon,point.lat,GAZELLE_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id;
 const row=gazelleRegistryLookup({point,id,seed:WORLD_SEED}),members=row.herd?.members;
 assert.equal(row.rejected,false);assert(members&&members.length===5);
 const seen=new Set<string>(),nativeStates:string[]=[];
 for(const m of members){
  const tick=(second:number)=>tickAtLocalTime(3,second,m.position.lon);
  let start=5*3600;while(start<6*3600&&gazelleStateAt(m,tick(start)).action!=="walk")start++;
  assert(start<6*3600);
  const walk=gazelleStateAt(m,tick(start+1)),feed=gazelleStateAt(m,tick(start+4)),next=gazelleStateAt(m,tick(start+5)),rest=gazelleStateAt(m,tick(23*3600));
  assert.equal(walk.action,"walk");assert.equal(feed.action,"graze");assert.equal(rest.action,"rest");
  assert(greatCircleDistance(feed.position,next.position)<1e-7&&feed.position.elevation===next.position.elevation);
  assert(greatCircleDistance(feed.position,m.position)>=.55&&greatCircleDistance(feed.position,m.position)<=1.501);
  assert.equal(gazelleForagePoseKey("hero","upright",rest.action,m.code,2,0),null);
  assert.equal(gazelleForagePoseKey("hero","walk-0",walk.action,m.code,2,1),null);
  assert.equal(gazelleForagePoseKey("hero","graze",rest.action,m.code,2,0),null);
  assert.equal(gazelleForagePoseKey("hero","graze",feed.action,m.code,2,.051),null);
  assert.equal(gazelleForagePoseKey("close","graze",feed.action,m.code,2,0),null);
  const key=gazelleForagePoseKey("hero","graze",feed.action,m.code,2,0);assert(key);
  seen.add(key);assert.equal(key,gazelleForagePoseKey("hero","graze",feed.action,m.code,2,0));
  nativeStates.push(m.code+":"+key);
 }
 assert(seen.size>1,"staggered exact seeded members");
 t.diagnostic(JSON.stringify({seed:WORLD_SEED,nativeStates,herd:row.herd?.code}));
});

test("finite shared grazing variants preserve native hooves/torso/topology/material and safely dip muzzle toward vegetation",t=>{
 const stock=gazelleModel("hero","graze"),keys=Array.from({length:GAZELLE_FORAGE_PREVIEW_LIMIT},(_,i)=>("forage-"+i) as GazelleForageKey);
 const noses=new Set<number>();let minNose=Infinity,maxNose=-Infinity,maxRadius=0,maxBytes=0,tailMoved=false;
 for(const key of keys){const m=gazelleForagePreviewMesh(key);
  assert.equal(m,gazelleForagePreviewMesh(key));assert.equal(m.triangles,stock.triangles);assert.deepEqual(m.colors,stock.colors);
  assert.deepEqual(m.positions.subarray(0,96*9),stock.positions.subarray(0,96*9),"same torso");
  assert.deepEqual(m.positions.subarray(126*9,462*9),stock.positions.subarray(126*9,462*9),"same four hooves and leg hierarchy");
  tailMoved ||= m.positions.subarray(96*9,126*9).some((v,i)=>v!==stock.positions[96*9+i]);
  let nose=Infinity;
  for(let i=0;i<m.positions.length;i+=3){const [x,y,z]=m.positions.subarray(i,i+3);assert(Number.isFinite(x+y+z)&&y>=0);maxRadius=Math.max(maxRadius,Math.hypot(x,z));
   if(i>=590*9&&i<614*9)nose=Math.min(nose,y);
   if(i>=462*9)assert(y>=.035,"grazing head and horns never become artificial ground foot contacts");
  }
  minNose=Math.min(minNose,nose);maxNose=Math.max(maxNose,nose);noses.add(nose);maxBytes+=m.positions.byteLength+m.colors.byteLength;
 }
 assert(tailMoved);assert(maxRadius<=GAZELLE_FOOTPRINT_M);assert(noses.size>3);assert(minNose>=.035&&maxNose<=.13);assert(maxNose-minNose>.025);
 for(let i=0;i<800;i++){const k=gazelleForagePoseKey("hero","graze","graze","herd/"+i,i/73,0);assert(k);gazelleForagePreviewMesh(k);}
 assert.equal(gazelleForagePreviewCacheSize(),8);assert(maxBytes<360000);assert.throws(()=>gazelleForagePreviewMesh("forage-99" as GazelleForageKey),/unknown/);
 assert.equal(gazelleForagePoseKey("hero","graze","graze","",0,0),null);
 assert.equal(gazelleForagePoseKey("hero","graze","graze","x",NaN,0),null);
 assert.equal(gazelleForagePoseKey("hero","graze","graze","x",0,Infinity),null);
 t.diagnostic(JSON.stringify({triangles:stock.triangles,minNose,maxNose,maxRadius,meshCacheBytes:maxBytes,keys:keys.length}));
});
