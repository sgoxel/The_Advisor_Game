import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {ASSET_URLS,assetMesh} from "../src/asset-meshes.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {beginInspection,INSPECTION_BODY,stepInspection} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {featuresFor,finalSurfaceAt,tileAt,tileForPosition,type Tile} from "../src/world.ts";

test("native Alderwick pavement, road joints and grassy terrain are walkable in both directions",async t=>{
  const x=-48947.357,z=11612.017,tile=tileForPosition(x,z);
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
  for(let j=-2;j<=1;j++)for(let i=-2;i<=2;i++){
    const next=tileAt(tile.level,tile.x+i,tile.z+j);
    await renderTileJob({tile:next,kind:"detail"},performance.now());
    const packet=packets.pop();
    assert(packet?.natural?.surfaceVertices&&packet.data,packet?.error);
    const query=buildInspectionNativeIndex(packet.data.terrain,packet.natural.surfaceVertices,
      [{...packet.data.structures,groundOverlays:packet.data.inspectionGroundOverlays,stairTreads:packet.data.inspectionStairTreads},packet.data.detail,...packet.data.closeDetail?[packet.data.closeDetail]:[]],SCALE);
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
      return s.walkable&&s.water.kind==="none"&&s.deckHeight===null;
    },
  });
  const feature=(X:number,Z:number,kind:string,part:string)=>{
    const t=tileForPosition(X,Z);
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const f=featuresFor(tileAt(t.level,t.x+dx,t.z+dz)).find(f=>f.kind===kind&&f.code?.includes(part));
      if(f)return f;
    }
    throw new Error("fixed fixture lost its street owner");
  };
  const road=feature(-48947.43545924153,11611.874623417745,"street","/street/28/");
  assert.ok(road.pavementWidth&&road.footprintWidth&&road.yawRad!==undefined);
  const cYaw=Math.cos(road.yawRad),sYaw=Math.sin(road.yawRad),
    edge=road.footprintWidth/2, node={x:road.x+sYaw*road.length!/2,z:road.z+cYaw*road.length!/2};
  function line(side:number,along=0){
    return {x:road.x+cYaw*side+sYaw*along,z:road.z-sYaw*side+cYaw*along};
  }
  const legs=[
    {name:"pavement and road",a:line(-edge-road.pavementWidth*.60),b:line(0)},
    {name:"two neighbouring road mesh segments",a:line(0,road.length!/2-.085),
      b:{x:node.x+sYaw*.085,z:node.z+cYaw*.085}},
    // This measured path crosses the old open material edge near its centre;
    // it then continues out beyond the pavement and onto visible grass.
    {name:"road and grass",a:{x,z:z-.075},b:{x,z:z+.24}},
  ];
  const p=(s:{x:number;z:number})=>{const q=frame.sourceToRender(s.x,s.z);return {x:q.x*SCALE,z:q.z*SCALE};};
  assert.equal(finalSurfaceAt(legs[2].a.x,legs[2].a.z).groundMaterial,"Road");
  assert.notEqual(finalSurfaceAt(legs[2].b.x,legs[2].b.z).groundMaterial,"Road");
  const forward={forward:true,back:false,left:false,right:false};
  const rows=[];
  for(const leg of legs)for(const reverse of [false,true]){
    const a=p(reverse?leg.b:leg.a),b=p(reverse?leg.a:leg.b),dx=b.x-a.x,dz=b.z-a.z,
      yaw=Math.atan2(dx,-dz),distance=Math.hypot(dx,dz);
    const begin=beginInspection(a.x,a.z,yaw,c);
    assert.ok(begin,`${leg.name} has valid loaded starting ground (reverse=${reverse})`);
    let pose=begin, used=0;
    while(used<distance/INSPECTION_BODY.speedMps){
      const dt=Math.min(1/60,distance/INSPECTION_BODY.speedMps-used);
      if(dt<1e-10)break;
      pose=stepInspection(pose,forward,dt,c);
      used+=dt;
    }
    rows.push({name:leg.name,reverse,distance,moved:Math.hypot(pose.feet.x-a.x,pose.feet.z-a.z),
      remaining:Math.hypot(pose.feet.x-b.x,pose.feet.z-b.z),to:reverse?leg.a:leg.b,from:reverse?leg.b:leg.a});
  }
  console.log(JSON.stringify(rows));
  for(const r of rows)assert.ok(r.remaining<.065,`${r.name}, reverse=${r.reverse}: ${r.remaining} m short`);
  allowNeighbour=false;
  const start=p(legs[0].b);
  assert.equal(beginInspection(start.x,start.z,0,c),undefined,"unknown neighbourhood still fails closed");
});
