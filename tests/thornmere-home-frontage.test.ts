import assert from "node:assert/strict";
import test from "node:test";

const seed="ADVISOR-0126-THORNMERE";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {WORLD_SEED,featuresFor,finalSurfaceAt,tileAt,tileForPosition}=await import("../src/world.ts");
const {buildTile}=await import("../src/geometry.ts");
const {nearbyPlaces}=await import("../src/geography.ts");
const {closeCivicScope,closedHomeFrontageForTile,closedSquareVergeForTile}=await import("../src/city-dressing-source.ts");
const {nativeResidenceFrontage,residenceFrontageCurrent}=await import("../src/residence-frontage-dressing.ts");
const {inspectionEntryPlanAt}=await import("../src/inspection-entry-target.ts");
const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
const {settlementExteriorFor}=await import("../src/settlement-exterior.ts");
const {villages}=await import("../src/geography.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M,wrapSourceX}=await import("../src/planet.ts");

assert.equal(WORLD_SEED,seed);
const focus={x:123776.11656357086,z:13094.880114382304};
const village=nearbyPlaces(focus.x,focus.z).find(p=>p.id==="0/0/0/0");
assert(village?.kind==="village");assert.equal(village.name,"Alderwick");
const m=sourceUnitsPerMetreAt(village.z);
const tile37=tileForPosition(123775.77376827323,13094.953638965208);
const tile79=tileForPosition(123773.52834065177,13087.753797525167);
const homeTile37=tileForPosition(focus.x,focus.z);
const lawnTile=tileForPosition(village.x+120,village.z);
const ownerId=(n:number)=>village.code+"/RESIDENT/"+n;
const rank=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
const radial=(p:{x:number;z:number})=>Math.hypot(wrapSourceX(p.x-village.x)/m.x,(p.z-village.z)/m.z);
function local(p:{x:number;z:number},q:{x:number;z:number},yaw:number){
 const metric=sourceUnitsPerMetreAt(q.z),east=wrapSourceX(p.x-q.x)/metric.x,north=(p.z-q.z)/metric.z,c=Math.cos(yaw),s=Math.sin(yaw);
 return {x:east*c-north*s,z:east*s+north*c};
}

test("Thornmere worker-backed Wheatfield /37 and beyond-radius /79 use only their real homes and approaches",()=>{
 for(const [index,dst,ownerTile,models] of [[37,tile37,homeTile37,["woven-basket","glazed-basin","wood-crates"]],
  [79,tile79,tile79,["woven-basket","glazed-basin","fuel-carrier"]]] as const){
  const ownerPack=buildTile(ownerTile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
  const home=featuresFor(ownerTile,true).find(f=>f.kind==="residence"&&f.ownerId===ownerId(index));
  assert(home&&!home.shop&&!home.fpsSupplement&&home.house?.storeys===1&&home.house.roomCount>=2);
  assert(ownerPack.residenceInteriorSources?.some(s=>s.interiorId===home.code&&s.closedLeafDetailRange));
  const path=featuresFor(dst,true).find(f=>f.kind==="path"&&f.ownerId===home.ownerId&&!f.serviceEntrancePath);
  assert(path?.length&&path.length*M>=1.2&&path.footprintDepth===path.length);
  const entry=inspectionEntryPlanAt(home);assert(entry.kind==="door");
  assert.deepEqual(entry.door,{x:home.entranceX,z:home.entranceZ});
  const mesh=buildTile(dst,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
  assert(mesh.frontageDressing&&mesh.civicDressing===undefined);
  assert.deepEqual(structuredClone(mesh.frontageDressing),closedHomeFrontageForTile(dst));
  const r=mesh.frontageDressing.filter(row=>row.ownerCode===home.code);
  assert.deepEqual(r.map(row=>row.model),models);assert(r.every(row=>row.season==="spring"));
  assert.equal(index===37,ownerTile.key!==dst.key);
  for(const row of r){
   assert.equal(row.ownerTileKey,ownerTile.key);assert.equal(row.routeTileKey,dst.key);assert.equal(row.routeCode,path.code);
   assert.equal(row.workerSeed,seed);assert(!Object.hasOwn(row,"serial"));
   const sealed={...row,serial:300};
   assert(residenceFrontageCurrent(sealed,{tile:dst,serial:300,workerSeed:seed}));
   assert(!residenceFrontageCurrent(sealed,{tile:dst,serial:301,workerSeed:seed}));
   assert(!residenceFrontageCurrent(sealed,{tile:dst,serial:300,workerSeed:"ADVISOR-0126-KERRAN"}));
   const p=local(row,path,path.yawRad!),rFoot=Math.hypot(row.sizeM[0],row.sizeM[2])/2;
   assert(Math.hypot(Math.max(0,Math.abs(p.x)-.60),Math.max(0,Math.abs(p.z)-path.length*M/2))>.30+rFoot);
   const s=finalSurfaceAt(row.x,row.z);
   assert(s.walkable&&s.water.kind==="none"&&s.deckHeight===null&&s.reservedUse===village.code);
  }
 }
 assert(radial({x:tile79.minX+1,z:tile79.minZ+1})>174);
 const street=featuresFor(tile37,true).find(f=>f.kind==="street"&&f.code.includes("/street/11/")&&f.name==="Bridge Walk");
 assert(street);assert.equal(inspectionEntryPlanAt(street).kind,"open");
 assert(finalSurfaceAt(street.x,street.z).walkable);
});

test("bounded Thornmere survey rejects arbitrary geography and stale seed while keeping deterministic tile/owner caps",()=>{
 const tiles=Array.from({length:81},(_,i)=>tileAt(tile37.level,tile37.x+i%9-4,tile37.z+Math.floor(i/9)-4));
 const receipts=tiles.flatMap(t=>{const r=closedHomeFrontageForTile(t);assert(r.length<=18);return r;}).sort(rank);
 assert(receipts.length>=6);
 assert.deepEqual(tiles.slice().reverse().flatMap(closedHomeFrontageForTile).sort(rank),receipts);
 assert.equal(new Set(receipts.map(row=>row.id)).size,receipts.length);
 const owners=new Map<string,number>();
 for(const r of receipts){
  assert(r.residentId.startsWith(village.code+"/RESIDENT/"));owners.set(r.ownerCode,(owners.get(r.ownerCode)??0)+1);
 }
 assert([...owners.values()].every(n=>n<=3));
 assert.deepEqual(closedHomeFrontageForTile(lawnTile),[]);
 const other=villages.filter(p=>p.code!==village.code).sort((a,b)=>radial(a)-radial(b))[0];
 assert(other);assert(settlementExteriorFor(other).border.length>=3);
 assert.deepEqual(closedHomeFrontageForTile(tileForPosition(other.x,other.z)),[]);
 assert.deepEqual(closedHomeFrontageForTile({...tile37,key:"forged"}),[]);
 assert.deepEqual(closedHomeFrontageForTile(tileForPosition(focus.x,focus.z,16)),[]);
 assert.deepEqual(nativeResidenceFrontage({tile:tile79,workerSeed:"ADVISOR-0126-KERRAN",settlementCode:village.code}),[]);
 assert.deepEqual(nativeResidenceFrontage({tile:tile79,workerSeed:seed,settlementCode:other.code}),[]);
 assert.equal(closeCivicScope(tile37),undefined);
 assert.deepEqual(closedSquareVergeForTile(tile37,featuresFor(tile37,true)),[]);
});
