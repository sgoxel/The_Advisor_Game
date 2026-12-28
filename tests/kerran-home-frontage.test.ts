import assert from "node:assert/strict";
import test from "node:test";

// Set before importing the same world/geometry modules that the tile worker
// uses. Node isolates each test file, so the Falconcross suite stays on its seed.
const seed="ADVISOR-0126-KERRAN";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {WORLD_SEED,featuresFor,finalSurfaceAt,tileAt,tileForPosition}=await import("../src/world.ts");
const {buildTile}=await import("../src/geometry.ts");
const {nearbyPlaces,roads}=await import("../src/geography.ts");
const {closeCivicScope,closedHomeFrontageForTile,closedSquareVergeForTile}=await import("../src/city-dressing-source.ts");
const {nativeResidenceFrontage,residenceFrontageCurrent}=await import("../src/residence-frontage-dressing.ts");
const {nativeStreetDressingForTile}=await import("../src/street-dressing-native.ts");
const {streetDressingReceipts,streetDressingModelSize}=await import("../src/street-themed-dressing.ts");
const {settlementExteriorFor}=await import("../src/settlement-exterior.ts");
const {themedArtGeometry}=await import("../src/themed-art-geometry.ts");
const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M,wrapSourceX}=await import("../src/planet.ts");

assert.equal(WORLD_SEED,seed);
const target={x:-30821.691708870847,z:14960.368702168036};
const centre=tileForPosition(target.x,target.z);
const start=nearbyPlaces(target.x,target.z).find(p=>p.id==="0/0/0/0");
assert(start?.kind==="village");assert.equal(start.name,"Alderwick");
const tiles=Array.from({length:25},(_,i)=>tileAt(centre.level,centre.x+i%5-2,centre.z+Math.floor(i/5)-2));
const stock=tiles.flatMap(tile=>featuresFor(tile,true));
const home=stock.find(f=>f.kind==="residence"&&f.code.endsWith("/RESIDENCE/56"));
assert(home);assert.equal(home.name,"Mill House");
const tile=tileForPosition(-30822.0752598811,14960.297290762426);
const stamp={tile,workerSeed:seed,serial:412};
const absoluteOrder=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
function local(p:{x:number;z:number},q:{x:number;z:number},yaw:number){
 const u=sourceUnitsPerMetreAt(q.z),east=wrapSourceX(p.x-q.x)/u.x,north=(p.z-q.z)/u.z,c=Math.cos(yaw),s=Math.sin(yaw);
 return {x:east*c-north*s,z:east*s+north*c};
}

test("Kerran worker geometry emits only native start-village residential frontage, independently of the city hardcode",()=>{
 const mesh=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const receipts=mesh.frontageDressing;assert(receipts);
 assert.deepEqual(structuredClone(receipts),closedHomeFrontageForTile(tile));
 assert.deepEqual(receipts,nativeResidenceFrontage({tile,workerSeed:seed,settlementCode:start.code}));
 assert.equal(mesh.civicDressing,undefined);
 assert.equal(closeCivicScope(tile),undefined);
 assert.deepEqual(closedSquareVergeForTile(tile,featuresFor(tile,true)),[]);
 const rows=receipts.filter(r=>r.ownerCode===home.code);
 assert.deepEqual(rows.map(r=>[r.slot,r.model,r.art.variant,r.season]),[
   ["left/0.62","water-barrel",1,"winter"],["left/1.54","glazed-basin",0,"winter"],
 ]);
 assert.deepEqual(rows.map(r=>r.art),[
   {family:"medieval",kind:"barrel",variant:1},{family:"medieval",kind:"wash-basin",variant:0},
 ]);
 const basin=rows[1];
 assert.deepEqual(JSON.parse(basin.id),[seed,home.code,"frontage-v1","left/1.54"]);
 assert.equal(basin.physics,"static-dressing");assert.deepEqual(basin.sizeM,[.28,.17,.25]);
 assert.equal(basin.y,basin.anchorYM+.17/2);
 assert.equal(basin.yaw,home.yawRad);
 const anchor=local(basin,{x:home.entranceX!,z:home.entranceZ!},basin.yaw);
 assert(Math.abs(anchor.x-(-home.widthM!/2+1.54))<1e-7&&Math.abs(anchor.z-.405)<1e-7,"exact unaltered stock placement");
 const {x:sx,z:sz}=sourceUnitsPerMetreAt(home.entranceZ!);
 const c=Math.cos(basin.yaw),s=Math.sin(basin.yaw);
 for(const a of [-.14,0,.14])for(const b of [-.125,0,.125]){
  const support=finalSurfaceAt(wrapSourceX(basin.x+(a*c+b*s)*sx),basin.z+(-a*s+b*c)*sz);
  assert(support.walkable&&support.water.kind==="none"&&support.deckHeight===null&&support.traversal==="open");
  assert.equal(support.reservedUse,start.code);assert(Math.abs(support.groundHeight-basin.anchorYM)<=.008);
 }
 assert.equal(home.entranceX,-30821.997139983414);assert.equal(home.entranceZ,14960.439718018326);
 const nativeOwner=buildTile(centre,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 assert(nativeOwner.residenceInteriorSources?.some(q=>q.interiorId===home.code&&q.closedLeafDetailRange));
 for(const q of rows){
  const route=stock.find(f=>f.code===q.routeCode);
  assert(route?.kind==="path"&&!route.serviceEntrancePath&&route.ownerId===home.ownerId);
  assert.equal(q.ownerTileKey,centre.key);assert.equal(q.routeTileKey,tileForPosition(route.x,route.z).key);
  assert.notEqual(q.ownerTileKey,q.routeTileKey);
  assert.equal(q.tileKey,tile.key);assert.equal(q.workerSeed,seed);
  assert(!Object.hasOwn(q,"serial"));
  assert(residenceFrontageCurrent({...q,serial:412},stamp));
  assert(!residenceFrontageCurrent({...q,serial:412},{...stamp,serial:413}));
  assert(!residenceFrontageCurrent({...q,serial:412},{...stamp,workerSeed:"ADVISOR-0126-ALDERWICK"}));
  const [w,,d]=q.sizeM,foot=Math.hypot(w,d)/2,p=local(q,route,route.yawRad!);
  assert(Math.hypot(Math.max(0,Math.abs(p.x)-.60),Math.max(0,Math.abs(p.z)-route.length!*M/2))>.30+foot);
  const s=finalSurfaceAt(q.x,q.z);
  assert.equal(s.groundHeight,q.anchorYM);assert.equal(s.reservedUse,start.code);
  assert(s.walkable&&s.water.kind==="none"&&s.deckHeight===null);
  for(const old of stock.filter(f=>f.kind==="yard-prop"||f.kind==="garden"||f.kind==="gate")){
   const near=local(q,old,old.yawRad??0),w=old.widthM??(old.footprintWidth??0)*M,d=old.depthM??(old.footprintDepth??0)*M;
   assert(Math.hypot(Math.max(0,Math.abs(near.x)-w/2),Math.max(0,Math.abs(near.z)-d/2))>foot);
  }
 }
});

test("keeps same-seed order, patch ownership, owner/tile caps and the adjacent Stoneford Forge placements",()=>{
 const rows=tiles.flatMap(t=>{
  const out=closedHomeFrontageForTile(t);
  assert(out.length<=18);
  return out;
 }).sort(absoluteOrder);
 assert(rows.length>2);assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 assert.deepEqual(tiles.slice().reverse().flatMap(closedHomeFrontageForTile).sort(absoluteOrder),rows);
 const owners=new Map<string,number>();
 for(const row of rows)owners.set(row.ownerCode,(owners.get(row.ownerCode)??0)+1);
 assert([...owners.values()].every(n=>n<=3));
 // Preserve the original Mill House witness and require every other admitted
 // domestic basin to select the same exact matching recipe, not shrine art.
 const basins=rows.filter(p=>p.model==="glazed-basin");
 assert(basins.some(p=>p.ownerCode===home.code&&p.slot==="left/1.54"));
 assert(basins.some(p=>p.ownerCode!==home.code));
 assert.deepEqual(rows.filter(p=>p.art.kind==="wash-basin").map(p=>[p.ownerCode,p.slot]),basins.map(p=>[p.ownerCode,p.slot]));
 assert(basins.every(p=>p.art.family==="medieval"&&p.art.kind==="wash-basin"));
 for(const basin of basins)assert.deepEqual(basin.sizeM,[.28,.17,.25]);
 assert(rows.every(r=>r.residentId.startsWith(start.code+"/RESIDENT/")));
 assert.deepEqual(closedHomeFrontageForTile(tileForPosition(target.x,target.z,16)),[]);
 assert.deepEqual(closedHomeFrontageForTile({...tile,key:"wrong"}),[]);
 assert.deepEqual(closedHomeFrontageForTile(tileForPosition(start.x+32,start.z)),[]);
 assert.deepEqual(nativeResidenceFrontage({tile,workerSeed:"ADVISOR-0126-ALDERWICK"}),[]);
 assert.deepEqual(nativeResidenceFrontage({tile,workerSeed:seed,settlementCode:"not-the-admitted-start"}),[]);
 const forge=stock.find(q=>q.kind==="service"&&q.service==="blacksmith"&&q.name==="Stoneford Forge");assert(forge);
 const street=tiles.flatMap(nativeStreetDressingForTile).filter(r=>r.ownerCode===forge.code);
 assert.deepEqual(street.map(r=>r.kind).sort(),["barrel","basket","delivery-crate","signpost","street-bench"]);
 for(const p of street)for(const homeProp of rows){
  const size=streetDressingModelSize(p.model);
  const gap=local(p,homeProp,0),foot=Math.hypot(size[0],size[2])/2+Math.hypot(homeProp.sizeM[0],homeProp.sizeM[2])/2;
  assert(Math.hypot(gap.x,gap.z)>foot);
 }
});

test("Stoneford reuses the one admitted delivery ID, exact footing and atlas while preserving the other four props",()=>{
 const forge=stock.find(q=>q.kind==="service"&&q.service==="blacksmith"&&q.name==="Stoneford Forge");assert(forge);
 const tile=tileForPosition(forge.x,forge.z,15),features=featuresFor(tile,true),plan=settlementExteriorFor(start);
 const input={seed,ownerCode:forge.code,survey:{tile,features},plan,roads};
 const rows=streetDressingReceipts(input);
 assert.equal(rows.length,5);
 const slot=rows.find(p=>p.kind==="delivery-crate");assert(slot);
 assert.deepEqual(JSON.parse(slot.id),[seed,forge.code,"theme-prop-v1","verge/left/0/delivery-crate"]);
 assert.deepEqual(slot.model,{family:"natural",kind:"mine-ore-crate",variant:0});
 assert.equal(rows.filter(p=>p.model.family==="natural").length,1);
 assert.equal(slot.x,-30822.415241844206);assert.equal(slot.z,14958.784560982416);
 assert.equal(slot.y,22.172753280550335);assert.equal(slot.yaw,-1.5412208417575162);
 const route=features.find(f=>f.code===slot.routeCode);assert(route?.serviceEntrancePath);
 assert.equal(route.ownerId,forge.ownerId);
 assert.equal(route.widthM,1.2);assert.equal(route.yawRad,slot.yaw);
 const r=local(slot,{x:forge.entranceX!,z:forge.entranceZ!},slot.yaw);
 assert(Math.abs(r.x+1.78)<1e-6&&r.z>2.33&&r.z<2.35);
 const fine=tileForPosition(slot.x,slot.z,17);
 assert.deepEqual((buildTile(fine,{skipBaseTerrain:true}).streetDressing??[]).filter(p=>p.ownerCode===forge.code),rows);
 assert.deepEqual(streetDressingReceipts({...input,survey:{tile,features:[...features].reverse()}}),rows);

 const geom=themedArtGeometry(slot.model);assert(geom);
 const [w,h,d]=streetDressingModelSize(slot.model);
 assert.deepEqual(geom.sizeM,[w,h,d]);
 assert.deepEqual([w,h,d],[.69,.41,.53]);
 assert.equal(geom.triangles,180);
 assert(geom.normals.every(Number.isFinite)&&geom.uvs.every(n=>n>=0&&n<=1));
 const meshBottom=Math.min(...geom.positions.filter((_,i)=>i%3===1));
 assert.equal(meshBottom,-.5);
 assert.equal(slot.y+h*.5+meshBottom*h,slot.y,"no legacy barrel lift");
 const u=sourceUnitsPerMetreAt(forge.entranceZ!),c=Math.cos(slot.yaw),s=Math.sin(slot.yaw);
 const at=(x:number,z:number)=>({x:wrapSourceX(slot.x+(x*c+z*s)*u.x),z:slot.z+(-x*s+z*c)*u.z});
 const hx=w*.5+.08,hz=d*.5+.08;
 for(const [x,z] of [[0,0],[-hx,-hz],[-hx,hz],[hx,-hz],[hx,hz]]){
  const p=at(x,z),ground=finalSurfaceAt(p.x,p.z);
  assert.equal(ground.groundHeight,slot.y);
  assert.equal(ground.reservedUse,start.code);
  assert(ground.walkable&&ground.traversal==="open"&&ground.water.kind==="none"&&ground.deckHeight===null);
 }
 const expected=rows.map(p=>p===slot?{...p,model:{family:"market",kind:"stacked-goods",variant:0}}:p);
 const corner=at(-hx,hz);
 assert.deepEqual(streetDressingReceipts({...input,vetoSupport:(x,z)=>Math.hypot((x-corner.x)/u.x,(z-corner.z)/u.z)<.015}),expected,
    "one unverified smaller contact falls back without moving or deleting the five stock rows");
 assert.deepEqual(streetDressingReceipts({...input,survey:{tile,features:features.map(f=>f===route?{...f,ownerId:undefined}:f)}}),
    expected,"a route with no matching forge owner keeps the old visuals");
 const bench=rows.find(p=>p.kind==="street-bench");assert(bench);
 assert.deepEqual(streetDressingReceipts({...input,vetoSupport:(x,z)=>Math.hypot((x-bench.x)/u.x,(z-bench.z)/u.z)<.015}),
    expected.filter(p=>p.id!==bench.id),"partial frontage keeps the original delivery crate");
});
