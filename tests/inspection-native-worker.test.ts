import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {ASSET_URLS,assetMesh} from "../src/asset-meshes.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {beginInspection,INSPECTION_BODY,stepInspection} from "../src/inspection-locomotion.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX} from "../src/planet.ts";
import {villages} from "../src/geography.ts";
import {featuresFor,finalSurfaceAt,resolvedSettlementHomeDoorFor,tileAt,tileForPosition,type Tile} from "../src/world.ts";
import {seededDogHousehold} from "../src/world-domestic-dog.ts";

test("fixed Alderwick worker detail supports walking and rejects an actual building wall", async t=>{
  const home=seededDogHousehold(villages[0],37)!;
  const feature=featuresFor(tileForPosition(home.home.x,home.home.z,13))
    .find(f=>f.kind==="path"&&f.ownerId===home.ownerId)!;
  assert(feature);
  const {x,z}=feature,tile=tileForPosition(x,z);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
  type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
  const packets:Packet[]=[];
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(packet:Packet){packets.push(packet);}}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):fetchBefore(input,init);
  };
  t.after(()=>{
    globalThis.fetch=fetchBefore;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const frame=new LocalRenderFrame(x,z);
  const indices=new Map<string, {tile:Tile;query:NonNullable<ReturnType<typeof buildInspectionNativeIndex>>}>();
  for(let j=-1;j<=1;j++)for(let i=-1;i<=2;i++){
    const next=tileAt(tile.level,tile.x+i,tile.z+j);
    await renderTileJob({tile:next,kind:"detail"},performance.now());
    const packet=packets.pop();
    assert(packet?.natural?.surfaceVertices&&packet.data,packet?.error);
    const query=buildInspectionNativeIndex(packet.data.terrain,packet.natural.surfaceVertices,
      [{...packet.data.structures,groundOverlays:packet.data.inspectionGroundOverlays},packet.data.detail,...packet.data.closeDetail?[packet.data.closeDetail]:[]],SCALE);
    assert(query,"native fine tile fits the index limits");
    indices.set(next.key,{tile:next,query});
  }
  assert(Object.keys(ASSET_URLS).every(code=>assetMesh(code)));
  let allowNeighbour=true;
  const c=createInspectionNativeWorld({
    frame,
    index(t){
      if(!allowNeighbour&&t.key!==tile.key)return;
      return indices.get(t.key)?.query;
    },
    tileAtSource:p=>tileForPosition(p.x,p.z),
    neighbourhood(t){
      const result:Tile[]=[];
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)result.push(tileAt(t.level,t.x+i,t.z+j));
      return result;
    },
    isDryWalkable(p){
      const s=finalSurfaceAt(p.x,p.z);
      return s.walkable&&s.water.kind==="none";
    },
  });
  const street=beginInspection(0,0,feature.yawRad??0,c);
  assert(street,"the real semantically tagged gravel surface is not a wall");
  const streetWalk=stepInspection(street,{forward:true,back:false,left:false,right:false},1/30,c);
  assert(Math.hypot(streetWalk.feet.x,streetWalk.feet.z)>.05);
  const p=beginInspection(-1,0,feature.yawRad??0,c);
  assert(p,"dry ground one metre beside the access path must accept entry");
  const walk=stepInspection(p,{forward:true,back:false,left:false,right:false},1/30,c);
  assert(Math.hypot(walk.feet.x-p.feet.x,walk.feet.z-p.feet.z)>.05);
  const door=resolvedSettlementHomeDoorFor(villages[0],37)!;
  assert(door);
  const scale=sourceUnitsPerMetreAt(door.z);
  const pAt=(m:number)=>{
    const v=frame.sourceToRender(wrapSourceX(door.x+Math.sin(home.facingRad)*m*scale.x),
      door.z+Math.cos(home.facingRad)*m*scale.z);
    return {x:v.x*SCALE,z:v.z*SCALE,y:p.feet.y};
  };
  // Removing the known gravel overlay must not remove real building walls.
  const from=pAt(.65),to=pAt(-.65);
  assert.equal(c.clear({...p.feet,y:p.feet.y+.2},{...p.feet,z:-.4,y:p.feet.y+.2},INSPECTION_BODY),true);
  assert.equal(c.clear(from,to,INSPECTION_BODY),false);
  // Controlled east seam of the same nearby fine patch; both 3x3 halos are loaded.
  const seam=frame.sourceToRender(tile.minX+tile.size,z).x*SCALE;
  let crossing=beginInspection(seam-.45,0,Math.PI/2,c);
  assert(crossing,"dry ground immediately before the seam must accept entry");
  const forward={forward:true,back:false,left:false,right:false};
  for(let step=0;step<11;step++)crossing=stepInspection(crossing,forward,1/30,c);
  assert(crossing.feet.x>seam+.45,"physical motion crosses the actual native tile boundary");
  let faced=beginInspection(0,0,-.22,c);
  assert(faced);
  for(let i=0;i<48;i++)faced=stepInspection(faced,forward,1/30,c);
  const stopped=Math.hypot(faced.feet.x,faced.feet.z);
  assert(stopped>.2&&stopped<4.2,"the real door wall stops a continuous approach before the building centre: "+stopped);
  for(let i=0;i<18;i++)faced=stepInspection(faced,forward,1/30,c);
  assert(Math.abs(Math.hypot(faced.feet.x,faced.feet.z)-stopped)<.02);
  console.log("Fixed house continuous wall stop: "+stopped.toFixed(4)+" m");
  allowNeighbour=false;
  assert.equal(beginInspection(-1,0,0,c),undefined,"unloaded neighbours must not silently grant collision clearance");
});
