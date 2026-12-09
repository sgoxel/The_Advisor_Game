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
  const punctured=tiles.map(x=>({...x,geometry:{...x.geometry,
    terrain:{...x.geometry.terrain,indices:x.geometry.terrain.indices.slice(0,3)}
  }}));
  assert.equal(resolve(punctured),null,"a nominally present tile with incomplete top terrain cannot supply a floor");
  console.log(`Alderwick #37 mesh survey: ${tiles.length} full detail tiles, ${dog.lane.at(-1)!.distance.toFixed(3)} m guarded frontage`);
});
