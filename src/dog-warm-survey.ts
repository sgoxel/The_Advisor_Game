import {PRIMITIVE_TRIANGLES,SEMANTIC_POSITION,type Entity,type Mesh} from "playcanvas";
import type {DogPoint} from "./domestic-dog.ts";
import type {DogCollisionGeometry,DogCollisionLayer} from "./dog-scene-occupancy.ts";
import {packDogTileSurvey} from "./dog-stream-survey.ts";
import type {Tile} from "./world.ts";

const names=["terrain","structures","detail","closeDetail","nature","streetTrees"] as const;
const layerSet:ReadonlySet<string>=new Set(names);
const empty:DogCollisionLayer={positions:new Float32Array(),indices:new Uint32Array()};
export const DOG_WARM_READ_MAX_BYTES=384*1024;
export type DogWarmTile=Readonly<{tile:Tile;kind:string;serial:number;entity:Entity;meshes:readonly Mesh[]}>;

/** Read only existing CPU buffers behind this exact terrain cache record.
 * Never ask the GPU to read back, regenerate the tile or retain the raw copy. */
export function surveyWarmDogTile(cached:DogWarmTile,homes:readonly DogPoint[]) {
  if(cached.kind!=="detail"||cached.tile.size!==2||cached.entity.name!==cached.tile.key||!homes.length)return null;
  const geometry:DogCollisionGeometry={terrain:empty,structures:empty,detail:empty,nature:empty};
  const seen=new Set<string>();
  let bytes=0;
  for(const child of cached.entity.children as Entity[]){
    if(!layerSet.has(child.name))continue;
    const instances=child.render?.meshInstances;
    const mesh=instances?.length===1?instances[0].mesh:undefined;
    if(!mesh||!cached.meshes.includes(mesh)||seen.has(child.name))return null;
    seen.add(child.name);
    const vertices=mesh.vertexBuffer,indices=mesh.indexBuffer[0],primitive=mesh.primitive[0];
    if(!vertices||!indices||primitive?.type!==PRIMITIVE_TRIANGLES||!primitive.indexed||primitive.base!==0
      ||vertices.getFormat().elements.find(x=>x.name===SEMANTIC_POSITION)?.numComponents!==3)return null;
    const numVertices=vertices.getNumVertices(), numIndices=indices.getNumIndices();
    if(numIndices!==primitive.count||numIndices<=0||numIndices%3||numVertices<=0)return null;
    bytes+=numVertices*12+numIndices*4;
    if(bytes>DOG_WARM_READ_MAX_BYTES)return null;
    const positions=new Float32Array(numVertices*3),triangles=new Uint32Array(numIndices);
    if(mesh.getPositions(positions)!==numVertices||mesh.getIndices(triangles)!==numIndices)return null;
    geometry[child.name as typeof names[number]]={positions,indices:triangles};
  }
  if(!seen.has("terrain"))return null;
  return packDogTileSurvey(cached.tile,geometry,homes);
}
