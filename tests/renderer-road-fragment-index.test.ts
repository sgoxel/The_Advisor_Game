import test from "node:test";
import assert from "node:assert/strict";
import {createRendererRoadFragmentIndex,type FragmentSource} from "../src/renderer-road-fragment-index.ts";
import {createRendererRoadFragmentLookup} from "../src/renderer-road-fragment-lookup.ts";
import {SOURCE_PRESENTATION_WIDTH as W,wrapSourceX} from "../src/planet.ts";
import {roadWidthM,roadNormalSource} from "../src/road-dimensions.ts";
type R=FragmentSource&{networkKind:"trunk"|"link";owner:string;bridge?:string};
const H=W/2,shifts=[-W,0,W];
function road(code:string,points:readonly {x:number;z:number}[],kind:"trunk"|"link"="link"):R{
 const from=points[0]??{x:0,z:0},to=points.at(-1)??from;
 return {code,networkKind:kind,owner:code+"/owner",bridge:code.includes("BRIDGE")?code+"/native-deck":undefined,
  fromX:from.x,fromZ:from.z,toX:to.x,toZ:to.z,minX:Math.min(...points.map(p=>p.x)),maxX:Math.max(...points.map(p=>p.x)),minZ:Math.min(...points.map(p=>p.z)),maxZ:Math.max(...points.map(p=>p.z)),centerline:points};
}
/** Exact existing exhaustive implementation transcribed solely as an
 * independent test oracle; no world/macro import in these synthetic tests. */
function oracle(roads:readonly R[],minX:number,minZ:number,size:number){
 const result:R[]=[];
 for(const r of roads){
  if(!r.centerline){result.push(r);continue;}
  for(let i=0;i<r.centerline.length-1;i++){
   const a=r.centerline[i],b=r.centerline[i+1],deltaX=b.x-a.x,toX=Math.abs(deltaX)<W/2?b.x:a.x+wrapSourceX(deltaX),
    f={...r,fromX:a.x,fromZ:a.z,toX,toZ:b.z,minX:Math.min(a.x,toX),maxX:Math.max(a.x,toX),minZ:Math.min(a.z,b.z),maxZ:Math.max(a.z,b.z)};
   if(f.maxZ<minZ-6||f.minZ>minZ+size+6)continue;
   if(shifts.some(shift=>f.maxX+shift>=minX-6&&f.minX+shift<=minX+size+6))result.push(f);
  }
 }
 return result;
}
function stationRange(ax:number,az:number,bx:number,bz:number,minX:number,minZ:number,size:number,count:number){
 let low=0,high=1;
 for(const [a,d,min,max] of [[ax,bx-ax,minX-6,minX+size+6],[az,bz-az,minZ-6,minZ+size+6]]){
  if(d===0){if(a<min||a>max)return [0,0];continue;}
  const t0=(min-a)/d,t1=(max-a)/d;low=Math.max(low,Math.min(t0,t1));high=Math.min(high,Math.max(t0,t1));
  if(low>high)return [0,0];
 }
 return [Math.max(0,Math.floor(low*count)),Math.min(count,Math.ceil(high*count))];
}
/** Compare downstream exact shift enumeration, resolution-driving matches and
 * the original bridge midpoint-owner station sequence, without terrain. */
function consumers(roads:readonly R[],x:number,z:number,size:number){
 const refinement:unknown[]=[],owned:unknown[]=[];
 for(const r of roads){
  const dx=r.toX-r.fromX,dz=r.toZ-r.fromZ,length=Math.hypot(dx,dz);
  if(!length)continue;
  const normal=roadNormalSource(dx,dz,(r.fromZ+r.toZ)/2,roadWidthM(r)/2),count=Math.max(1,Math.ceil(length/2));
  for(const shift of shifts){
   const accept=(margin:number)=>!(r.maxX+shift<x-margin||r.minX+shift>x+size+margin||r.maxZ<z-margin||r.minZ>z+size+margin);
   if(accept(14))refinement.push([r.code,r.fromX,r.toX,r.fromZ,r.toZ,shift,r.owner,r.bridge]);
   if(!accept(6))continue;
   const [a,b]=stationRange(r.fromX+shift,r.fromZ,r.toX+shift,r.toZ,x,z,size,count);
   for(let i=a;i<b;i++){
    const t0=i/count,t1=(i+1)/count,x0=r.fromX+shift+dx*t0,z0=r.fromZ+dz*t0,x1=r.fromX+shift+dx*t1,z1=r.fromZ+dz*t1;
    const mx=(x0+x1)/2,mz=(z0+z1)/2;
    if(mx<x||mx>=x+size||mz<z||mz>=z+size)continue;
    owned.push([r.code,r.owner,r.bridge,shift,i,x0,z0,x1,z1,normal]);
   }
  }
 }
 return {refinement,owned};
}
test("exact AABB overlap, inclusive ±6 edges, source fragment order and diagonal false positives",()=>{
 const roads=[
  road("corner",[{x:0,z:0},{x:126,z:126}]), // AABB overlaps corner, swept segment does not.
  road("edge",[{x:134,z:119},{x:134,z:124}]),
  road("epsilon-out",[{x:134.00001,z:119},{x:134.00001,z:124}]),
  road("z-edge",[{x:119,z:134},{x:124,z:134}]),
  road("multi",[{x:119,z:120},{x:125,z:122},{x:122,z:124},{x:122,z:124}], "trunk"),
  road("single",[{x:120,z:122}]),road("empty",[])
 ];
 const index=createRendererRoadFragmentIndex(roads);assert.ok(index.ok);
 for(const tile of [[120,120,8],[0,119,2],[128,128,2],[126,126,2],[128,120,2],[120,128,2],[-2,-2,2]]){
  const [x,z,size]=tile,expected=oracle(roads,x,z,size),got=index.query(x,z,size);assert.ok(got);
  assert.deepEqual(got.fragments,expected);
  assert.deepEqual(consumers(got.fragments,x,z,size),consumers(expected,x,z,size));
 }
 const corner=index.query(0,119,2)!;assert.ok(corner.fragments.some(r=>r.code==="corner"));
 const edge=index.query(120,120,8)!;assert.ok(edge.fragments.some(r=>r.code==="edge"));assert.ok(!edge.fragments.some(r=>r.code==="epsilon-out"));
});
test("canonical seam, shifted access paths and native bridge stations are identical",()=>{
 const roads=[
  road("BRIDGE/trunk",[{x:H-8,z:2},{x:-H+7,z:3},{x:-H+12,z:8}],"trunk"),
  road("BRIDGE/reverse",[{x:-H+5,z:4},{x:H-4,z:4}]),
  road("site-access",[{x:H-2,z:9},{x:H+5,z:9},{x:H+12,z:9}]),
  road("half-world-tie",[{x:0,z:-200},{x:H,z:-200}]),
  road("repeat",[{x:H-3,z:1},{x:-H+3,z:1},{x:H-3,z:1}])
 ];
 const index=createRendererRoadFragmentIndex(roads);assert.ok(index.ok);
 let stationCount=0;
 for(const x of [-H,-H+2,-H+6,H-2,H-4,H-12])for(const z of [0,2,4,8,-200]){
  const got=index.query(x,z,2),expected=oracle(roads,x,z,2);assert.ok(got);assert.deepEqual(got.fragments,expected);
  const a=consumers(got.fragments,x,z,2),b=consumers(expected,x,z,2);assert.deepEqual(a,b);stationCount+=a.owned.length;
 }
 assert.ok(stationCount>0);console.log(JSON.stringify({bridgeStationOwnershipChecks:stationCount}));
});
test("local query examines only indexed candidates; 10,000 source fragments retain exhaustive parity",()=>{
 const roads=Array.from({length:10_000},(_,i)=>{
  const x=-50_000+(i%100)*1000,z=-50_000+Math.floor(i/100)*1000;
  return road("R"+i,[{x,z},{x:x+18,z:z+12}]);
 });
 const index=createRendererRoadFragmentIndex(roads);assert.ok(index.ok);assert.equal(index.stats().fragments,10_000);
 let peak=0,queries=0,nodes=0,refs=0,leaves=0;
 for(const i of [0,1,99,100,456,5000,5099,9999])for(const size of [2,4,64,512]){
  const p=roads[i].centerline![0],q=index.query(p.x-2,p.z-2,size);assert.ok(q);assert.deepEqual(q.fragments,oracle(roads,p.x-2,p.z-2,size));
  peak=Math.max(peak,q.candidates);nodes=Math.max(nodes,q.nodesRead);refs=Math.max(refs,q.referenceTests);leaves=Math.max(leaves,q.leavesRead);queries++;
 }
 assert.ok(peak<=4&&refs<100&&nodes<200);assert.equal(index.query(200,200,2)?.candidates,0);
 console.log(JSON.stringify({queries,totalFragments:index.stats().fragments,peakCandidates:peak,peakNodes:nodes,peakReferenceTests:refs,peakLeaves:leaves,references:index.stats().references}));
});
test("unsupported legacy unlined roads and invalid/budget-exceeding inputs explicitly refuse",()=>{
 const r=road("unlined",[{x:1,z:2},{x:3,z:4}]);assert.deepEqual(createRendererRoadFragmentIndex([{...r,centerline:undefined}]),{ok:false,reason:"unsupported-no-centerline"});
 assert.deepEqual(createRendererRoadFragmentIndex([road("invalid",[{x:NaN,z:0},{x:0,z:0}])]),{ok:false,reason:"invalid-source"});

 const index=createRendererRoadFragmentIndex([r]);assert.ok(index.ok);
 for(const q of [[H,0,2],[0,H,2],[0,0,513],[0,0,0],[NaN,0,2]])assert.equal(index.query(q[0],q[1],q[2]),null);
});
test("long diagonal AABBs and seam aliases do not replicate area-sized grid references",()=>{
 // Each long diagonal would have >400k 128-source AABB cells. Old grid
 // refused it even though legacy raw AABB matches are legitimate.
 const long=[
  road("huge-diagonal",[{x:-60_000,z:-60_000},{x:60_000,z:60_000}],"trunk"),
  road("huge-anti",[{x:-60_000,z:50_000},{x:60_000,z:-50_000}]),
  road("seam-diagonal",[{x:H-3000,z:-60_000},{x:-H+3000,z:60_000}],"trunk"),
  road("unwrapped-site",[{x:H-1000,z:-20_000},{x:H+1500,z:20_000}]),
  ...Array.from({length:128},(_,i)=>road("L"+i,[{x:-50_000+i*99,z:-25_000+i*10},{x:50_000-i*50,z:25_000-i*9}]))
 ];
 const index=createRendererRoadFragmentIndex(long);assert.ok(index.ok);
 assert.ok(index.stats().references<=3*index.stats().fragments);
 let maxCandidates=0,maxNodes=0,maxRefs=0;
 for(const [x,z,size] of [[-60_006,60_000,2],[60_000,-60_006,2],[0,0,2],[-H,50_000,4],[H-2,-50_000,2],
  [-H+128,0,512],[H-512,1000,512],[25_000,-25_000,4],[-50_000,25_000,2],[-500,511,64]]){
  const q=index.query(x,z,size);assert.ok(q);assert.deepEqual(q.fragments,oracle(long,x,z,size));
  maxCandidates=Math.max(maxCandidates,q.candidates);maxNodes=Math.max(maxNodes,q.nodesRead);maxRefs=Math.max(maxRefs,q.referenceTests);
 }
 console.log(JSON.stringify({longFragments:index.stats().fragments,references:index.stats().references,maxCandidates,maxNodes,maxRefs}));
});
test("pathological overlapping registry returns explicit bounded refusal, never partial result",()=>{
 const roads=Array.from({length:9000},(_,i)=>road("O"+i,[{x:-1000,z:-1000},{x:1000,z:1000}]));
 const index=createRendererRoadFragmentIndex(roads);assert.ok(index.ok);assert.equal(index.stats().references,9000);
 const q=index.queryDetailed(0,0,2);assert.deepEqual(q,{ok:false,reason:"query-candidate-budget"});
 assert.equal(index.query(0,0,2),null);
 assert.equal(index.queryDetailed(10_000,10_000,2).ok,true); // no global scan fallback
});

test("full immutable registry builds lazily once; replacement identity invalidates without stale lookup",()=>{
 const lookup=createRendererRoadFragmentLookup<R>(),first=Object.freeze([road("first",[{x:0,z:0},{x:5,z:5}])]);
 const next=Object.freeze([road("next",[{x:30,z:30},{x:35,z:35}])]);
 assert.equal(lookup.stats().builds,0);
 for(let i=0;i<5;i++)assert.deepEqual(lookup.lookup(first,-1,-1,8),oracle(first,-1,-1,8));
 assert.equal(lookup.stats().builds,1);assert.equal(lookup.stats().cacheHits,4);
 assert.deepEqual(lookup.lookup(next,-1,-1,8),[]);
 assert.deepEqual(lookup.lookup(next,29,29,8),oracle(next,29,29,8));
 assert.deepEqual(lookup.lookup(first,-1,-1,8),oracle(first,-1,-1,8));
 assert.equal(lookup.stats().builds,2);assert.equal(lookup.stats().cacheHits,6);
 assert.equal(lookup.stats().indexedQueries,8);assert.equal(lookup.stats().fallbacks,0);
});
test("unsupported immutable registry is refused once and every call uses exact legacy fallback",()=>{
 const lookup=createRendererRoadFragmentLookup<R>(),unsupported=Object.freeze([{...road("unlined",[]),centerline:undefined}]);
 const query=(x:number,z:number,size:number)=>lookup.lookup(unsupported,x,z,size)??oracle(unsupported,x,z,size);
 for(let i=0;i<3;i++)assert.deepEqual(query(i*100,0,8),oracle(unsupported,i*100,0,8));
 assert.equal(lookup.stats().builds,1);assert.equal(lookup.stats().cacheHits,2);
 assert.equal(lookup.stats().indexedQueries,0);assert.equal(lookup.stats().fallbacks,3);
 assert.equal(lookup.stats().refusalReasons["unsupported-no-centerline"],3);
 const mutable=[road("mutable",[{x:0,z:0},{x:1,z:1}])];
 assert.equal(lookup.lookup(mutable,0,0,8),null);assert.equal(lookup.stats().builds,1);
 assert.equal(lookup.stats().refusalReasons["unsealed-registry"],1);
});
test("query refusal preserves good registry index and legacy results including oversized query",()=>{
 const lookup=createRendererRoadFragmentLookup<R>(),registry=Object.freeze([road("wide",[{x:400,z:400},{x:450,z:450}])]);
 const query=(x:number,z:number,size:number)=>lookup.lookup(registry,x,z,size)??oracle(registry,x,z,size);
 assert.deepEqual(query(0,0,513),oracle(registry,0,0,513));
 assert.deepEqual(query(0,0,8),[]);
 assert.deepEqual(query(401,401,8),oracle(registry,401,401,8));
 assert.equal(lookup.stats().builds,1);assert.equal(lookup.stats().cacheHits,2);
 assert.equal(lookup.stats().indexedQueries,2);assert.equal(lookup.stats().fallbacks,1);
 assert.equal(lookup.stats().refusalReasons["invalid-query"],1);
});
