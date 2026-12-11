import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {beginDoorInspection,inspectionEntryPlanAt,planInspectionEntry} from "../src/inspection-entry-target.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {INSPECTION_BODY,type InspectionCollision} from "../src/inspection-locomotion.ts";
import {inspectionEntry,inspectionHalo,inspectionTile,inspectionViewPoint} from "../src/inspection-view.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {villages} from "../src/geography.ts";
import {featuresFor,finalSurfaceAt,resolvedSettlementHomeDoorFor,settlementFrontWallDoor,tileForPosition} from "../src/world.ts";

const sourceUnit=(base:{x:number;z:number},rad:number,m:number)=>{
  const u=sourceUnitsPerMetreAt(base.z);
  return {x:wrapSourceX(base.x+u.x*Math.sin(rad)*m),z:base.z+u.z*Math.cos(rad)*m};
};
const dry:InspectionCollision={ground:()=>({heightM:0,walkable:true,slope:0}),clear:()=>true};

test("a rotated canonical door is discovered from its footprint and faced from its exact outside axis",()=>{
  const site={x:131071.91,z:15000,y:0,kind:"residence",code:"house",yawRad:Math.PI/3,widthM:8,depthM:10};
  const door=settlementFrontWallDoor(site,{yawRad:site.yawRad,depthM:10,depth:10/SCALE});
  assert(door.x<0, "final longitude wraps at the seam");
  const feature={...site,entranceX:door.x,entranceZ:door.z};
  const plan=planInspectionEntry(site,[feature]);
  assert.equal(plan.kind,"door");
  if(plan.kind!=="door")return;
  assert.deepEqual(plan.door,door);
  assert(plan.tiles.length>=9&&plan.tiles.length<=16);
  const frame=new LocalRenderFrame(site.x,site.z);
  const pose=beginDoorInspection(plan,frame,dry);
  assert(pose);
  const p=inspectionViewPoint(frame,pose), directed=sourceUnit(site,site.yawRad,7);
  assert(Math.abs(wrapSourceX(p.x-directed.x))<1e-7&&Math.abs(p.z-directed.z)<1e-7);
  assert(Math.abs(Math.atan2(Math.sin(pose.yaw+site.yawRad),Math.cos(pose.yaw+site.yawRad)))<.001);
  assert(pose.pitch<0&&pose.grounded);
  assert.equal(beginDoorInspection(plan,frame,{...dry,ground:()=>undefined}),undefined);
  assert.equal(beginDoorInspection(plan,frame,{...dry,clear:()=>false}),undefined);
});

test("missing or non-canonical entrances never fall back inside; the open case keeps its ordinary stance",()=>{
  const house={x:0,z:0,y:0,kind:"residence",code:"home",yawRad:0,widthM:7,depthM:9};
  assert.deepEqual(planInspectionEntry(house,[house]),{kind:"unavailable"});
  assert.deepEqual(planInspectionEntry(house,[{...house,entranceX:0,entranceZ:0}]),{kind:"unavailable"});
  assert.deepEqual(planInspectionEntry(house,[{...house,kind:"service",entranceX:0,entranceZ:4.5/SCALE}]),{kind:"unavailable"});
  const justOutside={x:0,z:4.6/SCALE}, plan=planInspectionEntry(justOutside,[house]);
  assert.equal(plan.kind,"open");
  if(plan.kind!=="open")return;
  assert.equal(plan.outside(house),false);
  const wild=planInspectionEntry({x:20,z:20},[house]);
  assert.equal(wild.kind,"open");
  if(wild.kind!=="open")return;
  const frame=new LocalRenderFrame(20,20);
  assert.deepEqual(inspectionEntry(.5,dry,(x,z)=>wild.outside(frame.renderToSource(x/SCALE,z/SCALE))),inspectionEntry(.5,dry));
});

test("two Alderwick owned homes, including a rotated frontage, use real dry worker floor and cannot spawn through the sealed wall",async t=>{
  const targets=[{x:-48948.06200933019,z:11616.464628623502,id:37},
    {x:-48946.51104877317,z:11617.09821120928,id:8}];
  const packets:{data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}[]=[];
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(packet:typeof packets[number]){packets.push(packet);}}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);
  };
  t.after(()=>{
    globalThis.fetch=fetchBefore;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const indices=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>();
  let reproducedOldInside=false;
  for(const target of targets){
    const building=featuresFor(tileForPosition(target.x,target.z)).find(f=>f.kind==="residence"&&f.ownerId?.endsWith("/RESIDENT/"+target.id));
    assert(building?.depthM&&building.widthM&&building.yawRad!==undefined);
    assert.deepEqual([building.x,building.z],[target.x,target.z]);
    const plan=inspectionEntryPlanAt(target);
    assert.equal(plan.kind,"door");
    if(plan.kind!=="door")continue;
    assert.equal(plan.code,building.code);
    assert.deepEqual(plan.door,resolvedSettlementHomeDoorFor(villages[0],target.id));
    for(const tile of plan.tiles){
      if(indices.has(tile.key))continue;
      await renderTileJob({tile,kind:"detail"},performance.now());
      const packet=packets.pop();
      assert(packet?.data&&packet.natural,packet?.error);
      const receipt=captureInspectionTileSource(packet.natural.surfaceVertices,packet.data);
      assert(receipt);
      const index=buildInspectionNativeIndex(...receipt.layerArgs);
      assert(index);
      indices.set(tile.key,index);
    }
    const frame=new LocalRenderFrame(target.x,target.z);
    const world=createInspectionNativeWorld({frame,tileAtSource:p=>inspectionTile(p.x,p.z),
      index:tile=>indices.get(tile.key),neighbourhood:inspectionHalo,
      isDryWalkable:p=>{const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none"&&s.deckHeight===null;}});
    const pose=beginDoorInspection(plan,frame,world);
    assert(pose,"native worker has dry clearance at the real doorstep");
    const eye=inspectionViewPoint(frame,pose), door=frame.sourceToRender(plan.door.x,plan.door.z);
    const x=(door.x*SCALE-pose.feet.x),z=(door.z*SCALE-pose.feet.z);
    const offset=Math.hypot(x,z);
    assert(offset>=1.99&&offset<=3.36);
    assert((x*Math.sin(pose.yaw)-z*Math.cos(pose.yaw))/offset>.99999);
    assert(world.clear(pose.feet,pose.feet,INSPECTION_BODY));
    assert.equal(world.clear(pose.feet,{x:0,z:0,y:pose.feet.y},INSPECTION_BODY),false,"native facade still blocks entering");
    const open=inspectionEntryPlanAt(eye);
    assert.equal(open.kind,"open");
    const nativeEntryAtCenter=inspectionEntry(-.22,world);
    if(nativeEntryAtCenter&&Math.hypot(nativeEntryAtCenter.feet.x,nativeEntryAtCenter.feet.z)<1.2)reproducedOldInside=true;
    console.log(JSON.stringify({buildingId:target.id,code:plan.code,door:plan.door,eye,offset,pose,tiles:plan.tiles.length}));
  }
  assert(reproducedOldInside,"reproduce the old interior spawn on the real city mesh");
});
