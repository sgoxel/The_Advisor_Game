import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry} from "../src/geometry-core.ts";
import {createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import {beginInspection,stepInspection} from "../src/inspection-locomotion.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {finalSurfaceAt,type Tile} from "../src/world.ts";
import {nearbyWilderness} from "../src/wilderness.ts";

const witness={x:-48732.336860656775,z:11685.663187384605,yaw:1.1693705988362006,
  code:"ADVISOR-0126-ALDERWICK/WILDERNESS/833/45/0"};
const forward={forward:true,back:false,left:false,right:false};
const back={...forward,forward:false,back:true};
test("authored dungeon treads are supplied by the native owner packet across a fine seam",async t=>{
  const {x,z,yaw}=witness;
  assert(nearbyWilderness(x,z,4,4).some(s=>s.code===witness.code&&s.kind==="dungeon"));
  const metric=sourceUnitsPerMetreAt(z);
  const at=(a:number,b:number)=>({x:x+(a*Math.cos(yaw)-b*Math.sin(yaw))*metric.x,
    z:z+(a*Math.sin(yaw)+b*Math.cos(yaw))*metric.z});
  const from=at(0,-6.12),far=at(0,-10), flank=at(2.7,-8.8);
  const tiles=new Map<string,Tile>();
  for(const p of [from,far,flank,{x,z}]){
    const tile=inspectionTile(p.x,p.z)!;
    for(const t of inspectionHalo(tile)!)tiles.set(t.key,t);
  }
  const owner=inspectionTile(x,z)!;
  assert.notEqual(inspectionTile(from.x,from.z)!.key,owner.key,"fixture crosses emitted ownership boundary");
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
  const frame=new LocalRenderFrame(from.x,from.z), cache=createInspectionDetailCache(), required=new Set(tiles.keys());
  let ownerRanges=0,ordinaryTops=0;
  for(const [key,tile] of tiles){
    await renderTileJob({tile,kind:"detail"},performance.now());
    const packet=packets.pop();
    assert(packet?.natural&&packet.data&&(packet.natural.surfaceVertices||packet.data.inspectionTerrainTops?.length),packet?.error);
    if(!packet.natural.surfaceVertices&&packet.data.inspectionTerrainTops?.length)ordinaryTops++;
    if(key===owner.key)ownerRanges=packet.data.inspectionStairTreads?.length??0;
    cache.retain(key,1,packet.natural.surfaceVertices??0,packet.data,required);
  }
  for(const _ of required)cache.prepareOne([...required]);
  assert(ordinaryTops>0,"real countryside uses ordinary rendered fine tops");
  assert.equal(ownerRanges,4,"only the four actual top quads are tagged");
  assert(cache.get(owner.key,1)?.hasTreads);
  assert([...required].every(key=>cache.get(key,1)));
  let withoutOwner=false;
  const world=createInspectionNativeWorld({
    frame,
    index:tile=>withoutOwner&&tile.key===owner.key?undefined:cache.get(tile.key,1),
    tileAtSource:p=>inspectionTile(p.x,p.z),
    neighbourhood:inspectionHalo,
    isDryWalkable(p){const s=finalSurfaceAt(p.x,p.z);return s.walkable&&s.water.kind==="none"&&s.deckHeight===null;},
  });
  const point=(a:number,b:number)=>{const p=at(a,b),q=frame.sourceToRender(p.x,p.z);return {x:q.x*SCALE,z:q.z*SCALE};};
  const start=beginInspection(0,0,yaw,world);
  assert(start,"open ground before the stair supplies entry");
  let up=start, maxRise=0;
  for(let i=0;i<25;i++){
    const next=stepInspection(up,forward,1/30,world);
    maxRise=Math.max(maxRise,next.feet.y-up.feet.y);
    up=next;
  }
  assert(Math.hypot(up.feet.x,up.feet.z)>2.4,JSON.stringify({start,up,maxRise}));
  assert(up.grounded&&up.feet.y>start.feet.y+.35);
  assert(maxRise<=.30+.001);
  const t2=point(0,-7.6), realTread=world.ground(t2.x,t2.z,.26);
  assert(realTread&&realTread.heightM>finalSurfaceAt(at(0,-7.6).x,at(0,-7.6).z).groundHeight+.10);
  let down=up;
  for(let i=0;i<26;i++)down=stepInspection(down,back,1/30,world);
  assert(Math.hypot(down.feet.x,down.feet.z)<.9,JSON.stringify({start,up,down}));
  const end=point(0,-10), highSide=beginInspection(end.x,end.z,yaw,world);
  assert(highSide);
  let blocked=highSide;
  for(let i=0;i<20;i++)blocked=stepInspection(blocked,back,1/30,world);
  assert(Math.hypot(blocked.feet.x-end.x,blocked.feet.z-end.z)<.9,"do not climb the tall outer face in a single step");
  assert(Math.abs(blocked.feet.y-highSide.feet.y)<.02);
  withoutOwner=true;
  assert.equal(world.ground(t2.x,t2.z,.26),undefined,"absence cannot invent support from a coarse patch");
});
