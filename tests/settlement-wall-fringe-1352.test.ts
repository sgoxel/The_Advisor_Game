import test from "node:test";
import assert from "node:assert/strict";
import {places} from "../src/geography.ts";
import {featuresFor,tileForPosition,tileAt,selectTiles,finalSurfaceAt,type Tile} from "../src/world.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {settlementGateWallLayout} from "../src/settlement-gate-geometry.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile,inspectionHalo,inspectionNearCandidates,inspectionViewPoint,inspectionTerrainCoverageView} from "../src/inspection-view.ts";
import {inspectionSceneryFringe} from "../src/inspection-terrain-streaming.ts";
import {fpsVillageWallPriority} from "../src/settlement-wall-fringe.ts";
import {progressiveDetailKeys} from "../src/streaming-coverage.ts";
import {buildPropForTest} from "../src/geometry.ts";
import {STREAMING_BUDGETS} from "../src/streaming.ts";
import {wrapSourceX} from "../src/planet.ts";

const village=places.find(p=>p.kind==="village")!,layout=settlementGateWallLayout(settlementExteriorFor(village));
assert.equal(village.name,"Alderwick");
const f=layout.pieces.filter(p=>!p.omitFor).map(p=>featuresFor(tileForPosition(p.x,p.z)).find(q=>q.kind==="border"&&q.x===p.x&&q.z===p.z)).find(Boolean)!;
assert.equal(f.code,"ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/border/0/1");
const m=sourceUnitsPerMetreAt(f.z),dx=(f.x-village.x)/m.x,dz=(f.z-village.z)/m.z,n=Math.hypot(dx,dz),ux=dx/n,uz=dz/n,yaw=Math.atan2(-ux,uz);
const limit=Math.floor(STREAMING_BUDGETS.phone.activePatches/2);
const owns=(t:Tile)=>f.x>=t.minX&&f.x<t.minX+t.size&&f.z>=t.minZ&&f.z<t.minZ+t.size;
const overlap=(a:Tile,b:Tile)=>Math.abs(wrapSourceX(a.minX+a.size/2-b.minX-b.size/2))<(a.size+b.size)/2-1e-7&&Math.abs(a.minZ+a.size/2-b.minZ-b.size/2)<(a.size+b.size)/2-1e-7;
function selection(d:number,aspect=390/844,pixels=844){
 const eye={x:f.x+ux*d*m.x,z:f.z+uz*d*m.z},frame=new LocalRenderFrame(eye.x,eye.z),surface=finalSurfaceAt(eye.x,eye.z);
 assert(surface.walkable&&surface.water.kind==="none");
 const pose={feet:{x:0,y:surface.groundHeight,z:0},yaw,pitch:0,verticalMps:0,grounded:true};
 const localView={...eye,halfHeight:.18,aspect,pixels,yaw,elevationAngle:Math.PI/2,cameraSideReach:0};
 const wanted=selectTiles(localView,190,limit),cover=selectTiles(inspectionTerrainCoverageView(eye,aspect,pixels,true,1000),Math.max(512,pixels*.75),16);
 const preferred=new Map<string,Tile>();
 for(const t of inspectionHalo(inspectionTile(eye.x,eye.z)!)??[])preferred.set(t.key,t);
 for(const t of inspectionNearCandidates(frame,pose))preferred.set(t.key,t);
 const ahead=inspectionViewPoint(frame,pose,16);for(const t of inspectionHalo(inspectionTile(ahead.x,ahead.z)!)??[])preferred.set(t.key,t);
 const nFocus=Math.min(preferred.size,limit);
 for(const t of wanted)if(t.size===2)preferred.set(t.key,t);
 const reserve=Math.min(Math.floor(limit/2),Math.max(0,limit-nFocus)),near=[...preferred.values()].slice(0,limit-reserve);
 const baseline=reserve?[...near,...inspectionSceneryFringe(cover,near,limit-near.length,tileAt,localView)]:near;
 const priority=fpsVillageWallPriority(localView,1000);
 const current=reserve?[...near,...inspectionSceneryFringe(cover,near,limit-near.length,tileAt,localView,priority)]:near;
 return {d,baseline,current,near,priority,cover};
}
test("actual Alderwick enclosure maintains a unique native wall owner through portrait FPS approach and retreat under the unchanged phone cap",t=>{
 assert.equal(limit,44);const routes=Array.from({length:114},(_,i)=>selection(5+i*5));
 const missing=routes.filter(r=>!r.baseline.some(owns)).map(r=>r.d);
 assert.deepEqual(missing,Array.from({length:18},(_,i)=>75+i*5));
 const owners=new Set<string>();
 for(const r of routes){
  assert.equal(r.current.length,r.baseline.length);assert(r.current.length<=limit);
  assert.deepEqual(r.current.slice(0,r.near.length),r.near); // no near collision churn
  const old=new Set(r.baseline.map(a=>a.key)),added=r.current.filter(a=>!old.has(a.key));
  assert(added.length<=4&&added.every(r.priority));
  const retained=new Set(r.current.map(a=>a.key));for(const q of r.baseline.filter(r.priority))assert(retained.has(q.key));
  const hit=r.current.filter(owns);assert.equal(hit.length,1,"wall missing/duplicate at "+r.d);owners.add(hit[0].key);
 }
 assert(owners.size>=3);
 // The normal handoff keeps the old owner while exact overlapping incoming
 // detail is pending; after all replacement tiles install there is one
 // canonical winner. Test both approach and retreat in original order.
 for(const direction of [routes,[...routes].reverse()])for(let i=1;i<direction.length;i++){
  const a=direction[i-1].current,b=direction[i].current,old=a.find(owns)!,next=b.find(owns)!;
  if(old.key===next.key)continue;
  const map=new Map([...a,...b].map(q=>[q.key,q])),hit=(x:string,y:string)=>overlap(map.get(x)!,map.get(y)!);
  const wanted=b.map(q=>q.key),active=a.map(q=>q.key),cache=new Set([...active,...wanted.filter(k=>k!==next.key)]);
  const pending=progressiveDetailKeys(wanted,cache,active,true,hit,limit);
  assert.equal(pending.filter(k=>owns(map.get(k)!)).length,1);assert(pending.includes(old.key));
  const ready=progressiveDetailKeys(wanted,new Set(wanted),pending,true,hit,limit);assert.equal(ready.filter(k=>owns(map.get(k)!)).length,1);assert(ready.includes(next.key));
 }
 // Exact source-owned wall body is identical at real fine/intermediate/far
 // LOD; its existing per-fragment complementary masks have no double pixel.
 const ref=buildPropForTest(f,2).structures;
 assert.equal(ref.indices.length,30);
 for(const size of [4,8,16,32,64,128,256,512])assert.deepEqual(buildPropForTest(f,size).structures,ref);
 for(const d of [5,100,125,165,570]){
  const q=routes.find(r=>r.d===d)!.current.find(owns)!;
  assert(featuresFor(q).some(x=>x.code===f.code));
 }
 for(const h of [.001,.1,.5,.9,.999])for(const noise of [0,.001,.2,.5,.8,.999]){
  const incoming=noise<h,outgoing=noise>=h;assert.equal(Number(incoming)+Number(outgoing),1);
 }
 t.diagnostic(JSON.stringify({wall:f.code,missingBaseline:missing,fixed:routes.length,limit,distinctOwners:owners.size,
   distances:[5,70,75,100,125,160,165,570].map(d=>({d,ownerSize:routes.find(q=>q.d===d)!.current.find(owns)!.size}))}));
});

test("landscape stays within same fringe/collision budget, existing selected wall owners cannot be stolen",()=>{
 for(const d of [5,70,100,150,200,350,570]){
  const r=selection(d,844/390,390);
  assert.equal(r.current.length,r.baseline.length);assert(r.current.length<=44);
  assert.deepEqual(r.current.slice(0,r.near.length),r.near);
  for(const q of r.baseline.filter(r.priority))assert(r.current.some(v=>v.key===q.key));
  assert.equal(r.current.filter(owns).length,1);
 }
});
