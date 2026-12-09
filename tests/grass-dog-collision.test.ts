import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { dogSurveyHalo, packDogTileSurvey } from "../src/dog-stream-survey.ts";
import { registerDogSolidPrefix, surveyWarmDogTile, DOG_WARM_READ_MAX_BYTES } from "../src/dog-warm-survey.ts";
import { INDEXFORMAT_UINT16, PRIMITIVE_TRIANGLES, SEMANTIC_POSITION, TYPE_FLOAT32, type Mesh } from "playcanvas";
import { grassWhiteUv } from "../src/grass-blade-atlas.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { ASSET_URLS, assetMesh } from "../src/asset-meshes.ts";
import { dogEmittedObstacleGuard, requiredDogSceneTiles, type DogSceneTile, type DogCollisionLayer } from "../src/dog-scene-occupancy.ts";
import { withEmittedDogTerrainGrades } from "../src/dog-terrain-evidence.ts";
import type { DogRouteSnapshot } from "../src/dog-route-certificate.ts";
import type { TileGeometry } from "../src/geometry-core.ts";
import { villages } from "../src/geography.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT as SCALE, wrapSourceX } from "../src/planet.ts";
import { LocalRenderFrame } from "../src/render-frame.ts";
import { featuresFor, finalSurfaceAt, resolvedSettlementHomeDoorFor, tileForPosition } from "../src/world.ts";
import { certifiedDomesticDogWithEmittedClearance, seededDogHousehold } from "../src/world-domestic-dog.ts";

function extraWall(g: DogCollisionLayer, triangle: readonly number[]): DogCollisionLayer {
  const idx=g.positions.length/3;
  return {...g,positions:Float32Array.from([...g.positions,...triangle]),
    indices:Uint32Array.from([...g.indices,idx,idx+1,idx+2])};
}

test("actual Alderwick worker yard geometry clears the fixed frontage and blocks the real wall", async t=>{
  const place=villages[0], index=37, home=seededDogHousehold(place,index)!;
  const required=requiredDogSceneTiles(home.home);
  assert.equal(required.length,9);
  const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),nativeFetch=globalThis.fetch;
  let emitted:DogSceneTile|undefined, failure:string|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(msg:{tile:DogSceneTile["tile"];data?:TileGeometry;error?:string}) {
    failure=msg.error;emitted=msg.data?{tile:msg.tile,geometry:msg.data}:undefined;
  }}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):nativeFetch(input,init);
  };
  t.after(()=>{
    globalThis.fetch=nativeFetch;
    if(previous)Object.defineProperty(globalThis,"self",previous);
    else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const tiles: DogSceneTile[]=[];
  for(const tile of required) {
    await renderTileJob({tile,kind:"detail"},performance.now());
    assert.ok(emitted,failure);
    tiles.push(emitted);
  }
  assert.ok(Object.keys(ASSET_URLS).every(code=>assetMesh(code)),"use actual GLBs, not missing-asset procedural substitutions");
  const mesh=dogEmittedObstacleGuard(home,tiles);
  assert.ok(mesh);
  assert.equal(dogEmittedObstacleGuard(home,tiles.slice(1)),null,"missing the halo cannot certify clearance");
  assert.equal(dogEmittedObstacleGuard(home,[...tiles.slice(0,8),tiles[0]]),null);
  const houseTile=tileForPosition(home.home.x,home.home.z,13), features=featuresFor(houseTile);
  const approach=features.find(f=>f.kind==="path"&&f.ownerId===home.ownerId)!;
  const at=(meters:number,p:Readonly<{x:number;z:number}>,yaw:number)=>{
    const u=sourceUnitsPerMetreAt(p.z);
    return {x:wrapSourceX(p.x+Math.sin(yaw)*meters*u.x), z:p.z+Math.cos(yaw)*meters*u.z};
  };
  const patch: DogRouteSnapshot={origin:home.home,ownerId:home.ownerId,homeId:home.homeId,settlementId:home.settlementId,
    minX:-8,minZ:-8,width:16,depth:16,cells:Array.from({length:256},()=>({
      access:"household",ownerId:home.ownerId,dry:true,clear:true,maxGrade:0
    }))};
  const ground=withEmittedDogTerrainGrades(home,patch,houseTile);
  const ownRecord={id:"controlled-mesh-dog",ownerId:home.ownerId,homeId:home.homeId,settlementId:home.settlementId};
  const resolve=(survey:readonly DogSceneTile[])=>certifiedDomesticDogWithEmittedClearance(place,index,ownRecord,
    [home.home,at(1,approach,approach.yawRad!)],ground,features,survey);
  const dog=resolve(tiles);
  assert.ok(dog,"the actual frontage should remain usable with the explicit independent test certificate");
  const door=resolvedSettlementHomeDoorFor(place,index)!;
  assert.equal(mesh(at(.25,door,home.facingRad),at(.40,door,home.facingRad),.45),false,"actual front wall blocks even when no endpoint is inside it");
  const p=at(-.2,approach,approach.yawRad!);
  const tile=tileForPosition(p.x,p.z), pack=tiles.find(x=>x.tile.key===tile.key)!;
  const frame=new LocalRenderFrame(home.home.x,home.home.z), point=frame.sourceToRender(p.x,p.z),
    transform=frame.patchTransform(tile), yaw=transform.yawDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw),
    dx=point.x-transform.x,dz=point.z-transform.z,
    lx=c*dx-s*dz,lz=s*dx+c*dz,y=finalSurfaceAt(p.x,p.z).surfaceHeight/SCALE;
  const surveyedWith=(h:number)=>tiles.map(x=>x===pack?{...x,geometry:{...x.geometry,detail:extraWall(x.geometry.detail,
      [lx-.08/SCALE,y,lz,lx+.08/SCALE,y,lz,lx,y+h/SCALE,lz])}}:x);
  assert.ok(resolve(surveyedWith(.04)),"a 4 cm bevel is below the traversal allowance");
  assert.equal(resolve(surveyedWith(.65)),null,"an inter-sample vertical prop blocks even with a clear independent snapshot");
  // Use an unchanged PR #912 alpha card, but pin its root inside the
  // exact known route only in this controlled interaction test.
  const {geometry:g,telemetry}=buildVegetationGeometry(tileForPosition(-48893,11661));
  assert.ok(telemetry.grassTufts>0);
  let card: number[]|undefined;
  for(let i=0;i<g.indices.length;i+=3){
    const ids=Array.from(g.indices.subarray(i,i+3));
    if(ids.every(j=>g.uvs![2*j]===Math.fround(grassWhiteUv[0])&&g.uvs![2*j+1]===Math.fround(grassWhiteUv[1])))continue;
    const ys=ids.map(j=>g.positions[3*j+1]);
    if((Math.max(...ys)-Math.min(...ys))*SCALE<.15)continue;
    const xs=ids.map(j=>g.positions[3*j]), zs=ids.map(j=>g.positions[3*j+2]);
    card=ids.flatMap((_,j)=>[lx+(xs[j]-(Math.min(...xs)+Math.max(...xs))/2),y+(ys[j]-Math.min(...ys)),lz+(zs[j]-(Math.min(...zs)+Math.max(...zs))/2)]);
    break;
  }
  assert.ok(card);
  const withGrass=tiles.map(x=>x===pack?{...x,geometry:{...x.geometry,nature:extraWall(x.geometry.nature,card!)}}:x);
  assert.equal(resolve(withGrass),null,"the unfiltered visible cutout is currently a false wall");
  const withPrefix=withGrass.map(x=>x.tile.key!==pack.tile.key?x:{...x,geometry:{...x.geometry,
    nature:{...x.geometry.nature,
      solidPrefix:{vertices:pack.geometry.nature.positions.length/3,indices:pack.geometry.nature.indices.length}
    }}});
  const cold=withPrefix.map(x=>packDogTileSurvey(x.tile,x.geometry,[home.home]));
  assert.ok(cold.every(x=>x!==null));
  const halo=dogSurveyHalo(home.home,new Map(cold.flatMap(x=>x?[[x.tile.key,x] as const]:[])));
  assert.ok(halo);
  assert.ok(resolve(halo),"the actual cold pack ignores the non-solid decorative triangle");
  const realWall=dogEmittedObstacleGuard(home,halo)!;
  assert.equal(realWall(at(.25,door,home.facingRad),at(.40,door,home.facingRad),.45),false);
  const invalid={...pack.geometry,nature:{...pack.geometry.nature,solidPrefix:{vertices:0,indices:3}}};
  assert.equal(packDogTileSurvey(pack.tile,invalid,[home.home]),null);
  assert.ok(g.solidPrefix);
  assert.equal(g.indices.length-g.solidPrefix.indices,telemetry.grassTufts*18);
  const white=(j:number)=>g.uvs![2*j]===Math.fround(grassWhiteUv[0])&&g.uvs![2*j+1]===Math.fround(grassWhiteUv[1]);
  assert.ok(g.indices.subarray(0,g.solidPrefix.indices).every(j=>j<g.solidPrefix!.vertices&&white(j)));
  assert.ok(g.indices.subarray(g.solidPrefix.indices).every(j=>j>=g.solidPrefix!.vertices&&!white(j)));

  const punctured=tiles.map(x=>({...x,geometry:{...x.geometry,
    terrain:{...x.geometry.terrain,indices:x.geometry.terrain.indices.slice(0,3)}
  }}));
  assert.equal(resolve(punctured),null,"a nominally present tile with incomplete top terrain cannot supply a floor");
  console.log(`Alderwick #37 mesh survey: ${tiles.length} full detail tiles, ${dog.lane.at(-1)!.distance.toFixed(3)} m guarded frontage`);
});

test("warm CPU cache reads only the bounded solid prefix, and matches cold packing",()=>{
  const home=seededDogHousehold(villages[0],37)!,tile=tileForPosition(home.home.x,home.home.z);
  const xyz=new Float32Array([0,0,0,.01,0,0,0,.01,.01]);
  const tri=new Uint32Array([0,1,2]);
  const vb=new ArrayBuffer(40000*32),ib=new ArrayBuffer(12);
  const view=new DataView(vb);
  for(let n=0;n<3;n++)for(let c=0;c<3;c++)view.setFloat32(4+n*32+c*4,xyz[n*3+c],true);
  new Uint16Array(ib).set([0,1,2,3,4,5]);
  assert.ok(40000*12>DOG_WARM_READ_MAX_BYTES);
  const fake=(count:number,indexCount:number,renderOnly:boolean)=>({
    vertexBuffer:{getFormat:()=>({elements:[{name:SEMANTIC_POSITION,
      numComponents:3,dataType:TYPE_FLOAT32,stride:32,offset:4}]}),
      getNumVertices:()=>count,lock:()=>vb},
    indexBuffer:[{getNumIndices:()=>indexCount,getFormat:()=>INDEXFORMAT_UINT16,lock:()=>ib}],
    primitive:[{type:PRIMITIVE_TRIANGLES,indexed:true,base:0,count:indexCount}],
    getPositions:(into:Float32Array)=>{assert.ok(!renderOnly);into.set(xyz);return 3;},
    getIndices:(into:Uint32Array)=>{assert.ok(!renderOnly);into.set(tri);return 3;},
  }) as unknown as Mesh;
  const terrain=fake(3,3,false),nature=fake(40000,6,true);
  const children=[["terrain",terrain],["nature",nature]].map(([name,mesh])=>({name,render:{meshInstances:[{mesh}]}}));
  const record={tile,kind:"detail",serial:4,meshes:[terrain,nature],entity:{name:tile.key,children}} as unknown as Parameters<typeof surveyWarmDogTile>[0];
  assert.equal(surveyWarmDogTile(record,[home.home]),null,"whole render mesh exceeds warm budget");
  registerDogSolidPrefix(nature,{vertices:3,indices:3});
  const warm=surveyWarmDogTile(record,[home.home]);
  const layer={positions:xyz,indices:tri},empty={positions:new Float32Array(),indices:new Uint32Array()};
  assert.ok(warm);
  assert.deepEqual(warm,packDogTileSurvey(tile,{terrain:layer,nature:layer,structures:empty,detail:empty},[home.home]));
  registerDogSolidPrefix(nature,{vertices:3,indices:6});
  assert.equal(surveyWarmDogTile(record,[home.home]),null,"solid indices cannot refer to decorative vertices");
});
