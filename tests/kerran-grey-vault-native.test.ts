import assert from "node:assert/strict";
import test from "node:test";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {buildTile} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {withoutCaveLeaf} from "../src/cave-open-packet.ts";
import {prepareCaveMouthPacket} from "../src/cave-runtime-packet.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
import {resolveDungeonStairPlacement} from "../src/dungeon-stair-placement.ts";
import {wildernessCell} from "../src/wilderness.ts";
import {sunkenStairApproach,isForgottenVault} from "../src/sunken-stair-approach.ts";
import {buildSunkenStairShell,planSunkenStairInterior} from "../src/sunken-stair-plan.ts";
import {cavePhysicalMovement} from "../src/cave-physical-movement.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {beginInspection,stepInspection,type InspectionPoint} from "../src/inspection-locomotion.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {finalSurfaceAt,WORLD_SEED,type Tile} from "../src/world.ts";

assert.equal(WORLD_SEED,"ADVISOR-0126-KERRAN","run only with exact Kerran seed hook");
const sourceSite=wildernessCell(895,55).find(s=>s.code.endsWith("/2"))!;
assert.equal(sourceSite.name,"Grey Forgotten Vault");
assert.ok(isForgottenVault(sourceSite));
const approach=sunkenStairApproach(sourceSite)!;
assert.ok(approach);
assert.equal(sourceSite.yaw,(6.19591884457987+10*Math.PI/180)%(2*Math.PI));
const ground=finalSurfaceAt(approach.anchor.x,approach.anchor.z).groundHeight;
const site={x:approach.anchor.x,z:approach.anchor.z,y:ground,yaw:sourceSite.yaw,id:sourceSite.code};
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
function indexed(declared:number,data:TileGeometry){
  const p=captureInspectionTileSource(declared,data);
  assert.ok(p);
  const i=buildInspectionNativeIndex(...p.layerArgs);
  assert.ok(i);
  return i;
}
test("actual Kerran Grey Forgotten Vault gate blocks then its native stairs allow the same entry and exit",t=>{
  const owner=inspectionTile(site.x,site.z)!;
  const frame=new LocalRenderFrame(site.x,site.z),c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  const m=sourceUnitsPerMetreAt(site.z);
  const source=(a:number,b:number)=>({x:site.x+(a*c-b*s)*m.x,z:site.z+(a*s+b*c)*m.z});
  const metric=(a:number,b:number)=>{
    const q=source(a,b),p=frame.sourceToRender(q.x,q.z);
    return {x:p.x*SCALE,z:p.z*SCALE};
  };
  const o=metric(0,0),u=metric(1,0),v=metric(0,1);
  const ax=u.x-o.x,az=u.z-o.z,bx=v.x-o.x,bz=v.z-o.z,det=ax*bz-az*bx;
  const local=(x:number,z:number)=>{
    const dx=x-o.x,dz=z-o.z;
    return {acrossM:(dx*bz-dz*bx)/det,inwardM:(ax*dz-az*dx)/det};
  };
  const project=(a:number,b:number,y:number)=>({x:o.x+a*ax+b*bx,z:o.z+a*az+b*bz,y:site.y+y});
  const tiles=new Map<string,Tile>();
  for(const [a,b] of [[0,0],[0,-5],[0,-2],[0,2],[0,7]]){
    const p=source(a,b),tile=inspectionTile(p.x,p.z)!;
    for(const tx of inspectionHalo(tile)!)tiles.set(tx.key,tx);
  }
  const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:site.id,
    outsideSurfaceKey:owner.key,widthM:3.6,approachDepthM:2,thresholdHeightM:site.y};
  const plan=planSunkenStairInterior("ADVISOR-0126-KERRAN",approach)!;
  const old=new Map<string,Index>(),now=new Map<string,Index>();
  let installed:ReturnType<typeof prepareCaveMouthPacket>;
  for(const tile of tiles.values()){
    const natural=rebuildNaturalSurface(tile,empty());
    let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
    if(natural.replaced)data.terrain=natural.geometry;
    data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
    appendWildernessGeometry(tile,data);
    convertTileGeometryToEnu(tile,data);
    const count=natural.replaced?natural.surfaceVertices:0;
    old.set(tile.key,indexed(count,data));
    if(tile.key!==owner.key){now.set(tile.key,old.get(tile.key)!);continue;}
    const leaf=data.sunkenStairMouthReceipts?.find(r=>r.interiorId===site.id);
    assert.ok(leaf);
    assert.equal(leaf.closedStructureRange[1]-leaf.closedStructureRange[0],30);
    assert.equal(leaf.tileKey,owner.key);
    assert.ok(data.inspectionStairTreads?.length);
    assert.equal(withoutCaveLeaf(data,{...leaf},tile.key,"sunken-stair"),undefined);
    assert.equal(withoutCaveLeaf(data,leaf,tile.key+"wrong","sunken-stair"),undefined);
    assert.equal(withoutCaveLeaf(data,leaf,tile.key,"cave"),undefined);
    installed=prepareCaveMouthPacket(tile,data,count,leaf,plan,frame,"sunken-stair",buildSunkenStairShell);
    assert.ok(installed,"single exact owner must stage real terrain, leaf and collision together");
    const [a,b]=leaf.closedStructureRange;
    assert.deepEqual(installed.structures.indices,Uint32Array.from([...data.structures.indices.slice(0,a),...data.structures.indices.slice(b)]));
    now.set(tile.key,installed.collision);
  }
  assert.ok(installed);
  const original={...sourceSite,x:-32858.080240368865,z:14243.919711589813,yaw:6.19591884457987};
  assert.equal(sunkenStairApproach(original),undefined,"original native seam remains fail-closed");
  assert(Math.hypot((sourceSite.x-original.x)/m.x,(sourceSite.z-original.z)/m.z)<=16.00001);
  assert.deepEqual(resolveDungeonStairPlacement(sourceSite,sunkenStairApproach,finalSurfaceAt),sourceSite,"stable admitted replay");
  assert.equal(resolveDungeonStairPlacement(original,sunkenStairApproach,finalSurfaceAt,()=>false),undefined,"orientation fallback cannot bypass foreign owner check");
  const wet={...finalSurfaceAt(original.x,original.z),water:{...finalSurfaceAt(original.x,original.z).water,kind:"river" as const}};
  assert.equal(resolveDungeonStairPlacement(original,sunkenStairApproach,()=>wet),undefined,"orientation fallback cannot bypass water check");
  t.diagnostic(JSON.stringify({owner:owner.key,gate:[site.x,site.z,site.y,site.yaw],site:[sourceSite.x,sourceSite.z]}));
  const contact=installed.first.contact;
  let opened=false;
  const outdoor=createInspectionNativeWorld({frame,index:tile=>(opened?now:old).get(tile.key),tileAtSource:p=>inspectionTile(p.x,p.z),
    neighbourhood:inspectionHalo,
    isDryWalkable:p=>{const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},
  });
  const motion=cavePhysicalMovement(outdoor,{mouth,local:installed.local,
    readiness:()=>({interiorId:site.id,readyEntryAndExit:opened,leafOpen:opened,ownerSerial:8,displaySerial:8,collisionSerial:8,
      outsideSupportKey:owner.key}),nativeSurfacePoint:outdoor.portalSurfacePoint,contact:()=>opened?contact:undefined});
  const start=metric(0,-1.4),end=metric(0,.3),heading=Math.atan2(end.x-start.x,start.z-end.z);
  let p=beginInspection(start.x,start.z,heading,motion.world)!;
  assert.ok(p,"real approach must start with legal grounded footing");
  function walk(f:number,back=false){
    for(let i=0;i<f;i++){
      const before=p.feet;
      p=stepInspection(p,{forward:!back,back,left:false,right:false},1/30,motion.world);
      assert.ok(Math.hypot(p.feet.x-before.x,p.feet.z-before.z)<.108,"each step moves at ordinary walking speed");
    }
  }
  walk(15);
  const closed=local(p.feet.x,p.feet.z);
  assert.ok(closed.inwardM>=-.5&&closed.inwardM<=0&&motion.currentSide()==="surface","approach reaches the actual blocking leaf");
  opened=true;
  walk(90);
  const inside=local(p.feet.x,p.feet.z);
  t.diagnostic(JSON.stringify({closed,inside,feet:p.feet,side:motion.currentSide()}));
  assert.ok(inside.inwardM>7&&motion.currentSide()==="underground"&&p.feet.y<site.y-2.5,"must reach beneath outdoor terrain");
  const above=source(inside.acrossM,inside.inwardM);
  assert.ok(finalSurfaceAt(above.x,above.z).groundHeight>p.feet.y+2,"physical walk is under existing outdoor ground");
  walk(100,true);
  const returned=local(p.feet.x,p.feet.z);
  t.diagnostic(JSON.stringify({returned,feet:p.feet,side:motion.currentSide(),threshold:site.y}));
  assert.ok(returned.inwardM<-.75&&motion.currentSide()==="surface");
  const returnedGround=outdoor.ground(p.feet.x,p.feet.z,.32);
  assert.ok(returnedGround&&Math.abs(p.feet.y-returnedGround.heightM)<.025,"returns onto actual exterior support, including authored steps");

});


