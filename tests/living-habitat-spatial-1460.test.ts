import assert from "node:assert/strict";
import test from "node:test";
import {canonicalPlaceCandidates,places,someCanonicalPlaceWithin} from "../src/geography.ts";
import {outsideWildlifeSettlement} from "../src/wildlife-settlement-buffer.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {enuToPosition,greatCircleDistance,sourceToLonLat, type LonLat} from "../src/planet.ts";
import {WORLD_SEED} from "../src/config.ts";

// Compare with the exact pre-change source order and spherical metric. A
// reference scan belongs in a test, never the foreground habitat query.
test("canonical source buckets are a conservative, ordered, bounded habitat superset",()=>{
 const radius=3500,probes:LonLat[]=[];
 const stride=Math.max(1,Math.floor(places.length/80));
 for(let i=0;i<places.length;i+=stride){
  const p=places[i].canonicalPosition;
  for(const [east,north] of [[0,0],[3499.99,0],[3500.01,0],[0,3499.99],[0,3500.01],[-2000,-2000]])probes.push(enuToPosition({east,north,up:0},p));
 }
 for(const lat of [-Math.PI/2,-Math.PI/2+1e-7,-1.5,0,1.5,Math.PI/2-1e-7,Math.PI/2])
  for(const lon of [-Math.PI,-Math.PI+1e-7,0,Math.PI-1e-7,Math.PI])probes.push({lat,lon});
 for(const x of [-131072,-129024,-2048,0,2048,129024,131072])
  for(const z of [-65536,-63488,-2048,0,2048,63488,65536])
   for(const delta of [-1e-8,0,1e-8])probes.push(sourceToLonLat(x+delta,z+delta));
 let tested=0,examined=0,full=0,max=0;
 for(const point of probes)for(const limit of [0,radius,600000]){
  const expected=places.filter(p=>greatCircleDistance(point,p.canonicalPosition)<=limit).map(p=>p.id);
  const candidates=canonicalPlaceCandidates(point,limit);
  assert.equal(new Set(candidates.map(p=>p.id)).size,candidates.length);
  const actual=candidates.filter(p=>greatCircleDistance(point,p.canonicalPosition)<=limit).map(p=>p.id);
  assert.deepEqual(actual,expected,JSON.stringify({point,limit}));
  if(limit===radius){tested++;examined+=candidates.length;full+=places.length;max=Math.max(max,candidates.length);}
 }
 // A repeated active query uses the same derived array object, whereas
 // eviction of a derived key never changes the original canonical registry.
 const point=places[0].canonicalPosition,first=canonicalPlaceCandidates(point,radius);
 for(let i=0;i<500;i++)assert.equal(canonicalPlaceCandidates(point,radius),first);
 for(const p of probes)canonicalPlaceCandidates(p,radius);
 assert.deepEqual(canonicalPlaceCandidates(point,radius).map(p=>p.id),first.map(p=>p.id));
 assert.ok(examined<full);
 console.log("HABITAT SPATIAL",JSON.stringify({seed:WORLD_SEED,places:places.length,tested,examined,full,max}));
});
test("same real settlement threshold and exact short-circuit callback order",()=>{
 const stride=Math.max(1,Math.floor(places.length/12)),probes:LonLat[]=[];
 for(let i=0;i<places.length;i+=stride){
  const place=places[i],p=place.canonicalPosition,threshold=Math.min(3500,settlementExteriorFor(place).radiusM*1.4+40);
  for(const m of [0,threshold-.01,threshold+.01,3499.99,3500.01])
   probes.push(enuToPosition({east:m,north:0,up:0},p));
 }
 for(const p of probes){
  const expectedIds:string[]=[],actualIds:string[]=[];
  const old=!places.some(place=>{
   const d=greatCircleDistance(p,place.canonicalPosition);
   if(d>3500)return false;
   expectedIds.push(place.id);
   return d<=settlementExteriorFor(place).radiusM*1.4+40;
  });
  const actual=!someCanonicalPlaceWithin(p,3500,(place,d)=>{
   actualIds.push(place.id);return d<=settlementExteriorFor(place).radiusM*1.4+40;
  });
  assert.deepEqual(actualIds,expectedIds);
  assert.equal(actual,old);
  assert.equal(outsideWildlifeSettlement(p),old);
 }
 console.log("HABITAT EXACT",JSON.stringify({seed:WORLD_SEED,probes:probes.length}));
});
