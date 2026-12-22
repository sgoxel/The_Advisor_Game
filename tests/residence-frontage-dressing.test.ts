import assert from "node:assert/strict";
import test from "node:test";
import {places,roadDistanceAt,roads} from "../src/geography.ts";
import {buildTile} from "../src/geometry.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt,metresToSource} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {residenceFrontageCurrent,residenceFrontageReceipts} from "../src/residence-frontage-dressing.ts";
import {ROAD_SHOULDER_M,roadWidthM} from "../src/road-dimensions.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {featuresFor,finalSurfaceAt,tileAt,tileForPosition,WORLD_SEED,type Tile} from "../src/world.ts";

assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
const place=places.find(p=>p.name==="Falconcross");assert(place);
const centre=tileForPosition(place.x,place.z),tiles=Array.from({length:49},(_,i)=>
 tileAt(centre.level,centre.x+i%7-3,centre.z+Math.floor(i/7)-3));
const survey=Array.from({length:81},(_,i)=>tileAt(centre.level,centre.x+i%9-4,centre.z+Math.floor(i/9)-4))
 .flatMap(t=>featuresFor(t,true));
const stamp=(tile:Tile,serial=90)=>({tile,workerSeed:WORLD_SEED,serial});
const rows=tiles.flatMap(tile=>residenceFrontageReceipts({stamp:stamp(tile),season:"autumn"}));
const halfFoot=(r:typeof rows[number])=>Math.hypot(r.sizeM[0]/2,r.sizeM[2]/2);
function local(p:{x:number;z:number},q:{x:number;z:number},yaw:number){
 const u=sourceUnitsPerMetreAt(q.z),east=wrapSourceX(p.x-q.x)/u.x,north=(p.z-q.z)/u.z,c=Math.cos(yaw),s=Math.sin(yaw);
 return {x:east*c-north*s,z:east*s+north*c};
}
function segment(p:{x:number;z:number},a:{x:number;z:number},b:{x:number;z:number}){
 const x=b.x-a.x,z=b.z-a.z,d=x*x+z*z,t=d?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/d)):0;
 return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z);
}
test("Falconcross actual owner-frontage window preserves real walkways, garden dressings and public plots",()=>{
 const owners=new Map<string,Set<string>>(), models=new Set(rows.map(r=>r.model));
 assert(rows.length>=50&&models.size===5);
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 const plan=settlementExteriorFor(place), nearbyRoads=roads.filter(r=>r.maxZ>centre.minZ-10&&r.minZ<centre.minZ+10);
 for(const row of rows){
  const home=survey.find(q=>q.code===row.ownerCode),path=survey.find(q=>q.code===row.routeCode);
  assert(home&&home.kind==="residence"&&!home.shop&&home.ownerId===row.residentId);
  assert(path&&path.kind==="path"&&path.ownerId===row.residentId);
  const door={x:home.entranceX!,z:home.entranceZ!},point=local(row,door,row.yaw);
  assert(Math.abs(point.x)-row.sizeM[0]/2>=1.159&&point.z-row.sizeM[2]/2>=.279);
  assert.equal(row.tileKey,tileForPosition(row.x,row.z).key);
  assert.equal(row.ownerTileKey,tileForPosition(home.x,home.z).key);
  assert.equal(row.routeTileKey,tileForPosition(path.x,path.z).key);
  assert.equal(row.y,row.anchorYM+row.sizeM[1]/2);
  assert.equal(row.physics,"static-dressing");
  const ground=finalSurfaceAt(row.x,row.z);
  assert.equal(row.anchorYM,ground.groundHeight);assert.equal(ground.reservedUse,place.code);
  assert.equal(ground.water.kind,"none");assert(ground.walkable);assert.equal(ground.deckHeight,null);
  const r=halfFoot(row);
  for(const lane of plan.streets)for(let i=1;i<lane.points.length;i++){
   assert(segment({x:0,z:0},local(lane.points[i-1],row,0),local(lane.points[i],row,0))>lane.width*M/2+1.8+r);
  }
  for(const road of nearbyRoads){const d=metresToSource(roadWidthM(road)/2+ROAD_SHOULDER_M+r+.3);assert(roadDistanceAt(row.x,row.z,road,d)>=d);}
  for(const q of survey.filter(q=>q.kind==="yard-prop"||q.kind==="park"||q.service==="market"||q.service==="merchant")){
   const a=local(row,q,q.yawRad??0),w=q.widthM??(q.footprintWidth??0)*M,d=q.depthM??(q.footprintDepth??0)*M;
   assert(Math.hypot(Math.max(0,Math.abs(a.x)-w/2),Math.max(0,Math.abs(a.z)-d/2))>r);
  }
  const owned=owners.get(row.ownerCode)??new Set<string>();assert(!owned.has(row.model));owned.add(row.model);owners.set(row.ownerCode,owned);
 }
 assert([...owners.values()].every(o=>o.size<=3));assert([...owners.values()].filter(o=>o.size>=2).length>=20);
 for(const model of models){
  const row=rows.find(r=>r.model===model)!;
  for(const variant of [0,1] as const){
   const art=themedArtGeometry({...row.art,variant});assert(art?.triangles&&art.triangles<=350);
   assert.deepEqual(art.sizeM,row.sizeM);
   assert(art.positions.every(Number.isFinite)&&art.normals.every(Number.isFinite)&&art.uvs.every(Number.isFinite));
  }
 }
});
test("Falconcross residence 592: real fascia/door and fine render collision admit all three dry ground footprints without mutating stock",()=>{
 const focused=rows.filter(q=>q.ownerCode.endsWith("/RESIDENCE/592"));assert.equal(focused.length,3);
 const home=survey.find(x=>x.code===focused[0].ownerCode)!;
 const homeTile=tileForPosition(home.x,home.z),homeGeometry=buildTile(homeTile,{includeResidenceInteriorSources:true});
 assert(homeGeometry.residenceInteriorSources?.some(s=>s.interiorId===home.code&&s.closedLeafDetailRange));
 const indices=new Map<string,ReturnType<typeof buildInspectionNativeIndex>>();
 for(const row of focused){
  const frame=new LocalRenderFrame(row.x,row.z),u=sourceUnitsPerMetreAt(row.z),sin=Math.sin(row.yaw),cos=Math.cos(row.yaw);
  const index=(tile:Tile)=>{
   if(!indices.has(tile.key)){
    const capture=captureInspectionTileSource(0,buildTile(tile,{includeResidenceInteriorSources:true}));
    assert(capture);indices.set(tile.key,buildInspectionNativeIndex(...capture.layerArgs));
   }
   return indices.get(tile.key);
  };
  const native=createInspectionNativeWorld({frame,index,tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
   classifySupport(p){const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none"&&s.deckHeight===null?{kind:"dry"}:undefined;}});
  const [w,height,d]=row.sizeM;
  for(const x of [-w/2,0,w/2])for(const z of [-d/2,0,d/2]){
   const sample=frame.sourceToRender(row.x+(x*cos+z*sin)*u.x,row.z+(-x*sin+z*cos)*u.z);
   const sx=sample.x*M,sz=sample.z*M;
   const g=native.ground(sx,sz,.025);assert(g&&g.walkable&&Math.abs(g.heightM-row.anchorYM*M)<.05);
   const feet={x:sx,y:g.heightM,z:sz};
   assert.equal(native.clear(feet,feet,{radiusM:.025,heightM:height}),true,"nothing visible occupies this model footprint sample");
  }
 }
 assert.deepEqual(buildTile(homeTile,{includeResidenceInteriorSources:true}).detail,homeGeometry.detail);
});
test("regeneration, reversed fine flight, explicit season and stale/wet/forged stamps",()=>{
 const tile=tileForPosition(rows[0].x,rows[0].z),normal=residenceFrontageReceipts({stamp:stamp(tile),season:"autumn"});
 assert(normal.length>0);
 assert.deepEqual(residenceFrontageReceipts({stamp:stamp(tile),season:"autumn"}),normal);
 const again=residenceFrontageReceipts({stamp:stamp(tile,91),season:"autumn"});
 assert.deepEqual(again.map(({serial,...r})=>r),normal.map(({serial,...r})=>r));
 assert(normal.every(r=>residenceFrontageCurrent(r,stamp(tile))&&!residenceFrontageCurrent(r,stamp(tile,91))));
 assert.deepEqual(residenceFrontageReceipts({stamp:{...stamp(tile),workerSeed:"wrong"},season:"autumn"}),[]);
 assert.deepEqual(residenceFrontageReceipts({stamp:stamp({...tile,minX:tile.minX+.2}),season:"autumn"}),[]);
 assert.deepEqual(residenceFrontageReceipts({stamp:stamp(tileAt(tile.level-1,Math.floor(tile.x/2),Math.floor(tile.z/2))),season:"autumn"}),[]);
 assert.deepEqual(residenceFrontageReceipts({stamp:stamp(tile),season:"autumn",vetoSupport:()=>true}),[]);
 const winterSamples=tiles.slice().reverse().flatMap(t=>residenceFrontageReceipts({stamp:stamp(t),season:"winter"}));
 assert(winterSamples.length>=50);
 assert(winterSamples.every(r=>r.season==="winter"));
 assert(winterSamples.some(r=>rows.find(s=>s.id===r.id&&s.model!==r.model)));
 assert.deepEqual(tiles.slice().reverse().flatMap(t=>residenceFrontageReceipts({stamp:stamp(t),season:"autumn"})).sort((a,b)=>a.id.localeCompare(b.id)),
  rows.slice().sort((a,b)=>a.id.localeCompare(b.id)));
});
