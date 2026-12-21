import assert from "node:assert/strict";
import test from "node:test";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {buildTile} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {withoutCaveLeaf} from "../src/cave-open-packet.ts";
import {buildCaveTerrainVariant} from "../src/cave-terrain-variant.ts";
import type {CaveMouthFootprint} from "../src/cave-mouth-approach.ts";
import {buildCaveContact} from "../src/cave-shell-contact.ts";
import {buildCaveShell} from "../src/cave-shell-mesh.ts";
import {planCaveInterior,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {cavePhysicalMovement} from "../src/cave-physical-movement.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {beginInspection,stepInspection,type InspectionPoint} from "../src/inspection-locomotion.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {finalSurfaceAt,type Tile} from "../src/world.ts";

const site={x:-49311.80151002818,z:21600.567586849484,y:24.260395984444234,yaw:.32622346243664074,
  id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-193/84/0/ENTRANCE"};
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
function indexed(declared:number,data:TileGeometry){
  const p=captureInspectionTileSource(declared,data);
  assert.ok(p);
  const i=buildInspectionNativeIndex(...p.layerArgs);
  assert.ok(i);
  return i;
}
test("actual closed Alderwick leaf and exact opened native geometry govern one continuous cave route",t=>{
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
  for(const [a,b] of [[0,0],[0,-2],[0,2],[0,7]]){
    const p=source(a,b),tile=inspectionTile(p.x,p.z)!;
    for(const tx of inspectionHalo(tile)!)tiles.set(tx.key,tx);
  }
  const old=new Map<string,Index>(),now=new Map<string,Index>();let changedTiles=0;
  for(const tile of tiles.values()){
    const natural=rebuildNaturalSurface(tile,empty());
    let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
    if(natural.replaced)data.terrain=natural.geometry;
    data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
    appendWildernessGeometry(tile,data);
    convertTileGeometryToEnu(tile,data);
    const count=natural.replaced?natural.surfaceVertices:0;
    old.set(tile.key,indexed(count,data));
    let opened=data;
    if(tile.key===owner.key){
      const leaf=data.caveMouthReceipts?.find(r=>r.interiorId===site.id);
      assert.ok(leaf);
      assert.equal(withoutCaveLeaf(data,{...leaf},tile.key),undefined);
      assert.equal(withoutCaveLeaf(data,leaf,tile.key+"wrong"),undefined);
      opened=withoutCaveLeaf(data,leaf,tile.key)!;
      assert.ok(opened);
      const [a,b]=leaf.closedStructureRange;
      assert.deepEqual(opened.structures.indices,Uint32Array.from([...data.structures.indices.slice(0,a),...data.structures.indices.slice(b)]));
    }
    const tr=frame.patchTransform(tile),rot=tr.yawDegrees*Math.PI/180,cr=Math.cos(rot),sr=Math.sin(rot);
    const cut=buildCaveTerrainVariant(data.terrain,count?{kind:"adaptive-prefix",surfaceVertices:count}:
      {kind:"tagged",ranges:data.inspectionTerrainTops??[]},
      (x,y,z)=>{
        const p=local(SCALE*(tr.x+cr*x+sr*z),SCALE*(tr.z-sr*x+cr*z));
        return {x:p.acrossM,inward:p.inwardM,y:y*SCALE-site.y};
      },{halfWidth:1.55,depth:4.25,clearance:2.45});
    if(cut){
      changedTiles++;
      opened={...opened,terrain:cut.geometry,inspectionTerrainTops:cut.surfaceRanges};
    }
    now.set(tile.key,opened===data?old.get(tile.key)!:indexed(cut?cut.topVertexCount:count,opened));
  }
  assert.ok(changedTiles>0);
  const mouth:CaveMouthFootprint={kind:"installed-surface-mouth",interiorId:site.id,
    outsideSurfaceKey:owner.key,widthM:3.3,approachDepthM:2,thresholdHeightM:site.y};
  const plan=planCaveInterior("ADVISOR-0126-ALDERWICK",mouth)!;
  const shell=buildCaveShell(plan,nearbyCaveSections(plan,plan.entranceId))!;
  const contact=buildCaveContact(shell,{local,project});
  assert.ok(contact);
  let opened=false;
  const outdoor=createInspectionNativeWorld({frame,index:tile=>(opened?now:old).get(tile.key),tileAtSource:p=>inspectionTile(p.x,p.z),
    neighbourhood:inspectionHalo,
    isDryWalkable:p=>{const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},
  });
  const motion=cavePhysicalMovement(outdoor,{mouth,local:(p:InspectionPoint)=>({...local(p.x,p.z),feetHeightM:p.y}),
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
  walk(47);
  const inside=local(p.feet.x,p.feet.z);
  t.diagnostic(JSON.stringify({changedTiles,closed,inside,feet:p.feet,side:motion.currentSide()}));
  assert.ok(inside.inwardM>3&&motion.currentSide()==="underground"&&p.feet.y<site.y-.45,"must reach beneath outdoor terrain");
  const above=source(inside.acrossM,inside.inwardM);
  assert.ok(finalSurfaceAt(above.x,above.z).groundHeight>p.feet.y+3,"physical walk is under existing outdoor ground");
  walk(62,true);
  const returned=local(p.feet.x,p.feet.z);
  assert.ok(returned.inwardM<-.75&&motion.currentSide()==="surface"&&Math.abs(p.feet.y-site.y)<.025);
  t.diagnostic(JSON.stringify({returned,side:motion.currentSide()}));
});
