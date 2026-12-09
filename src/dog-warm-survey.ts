import {INDEXFORMAT_UINT8,INDEXFORMAT_UINT16,INDEXFORMAT_UINT32,PRIMITIVE_TRIANGLES,SEMANTIC_POSITION,TYPE_FLOAT32,type Entity,type Mesh} from "playcanvas";
import type {DogPoint} from "./domestic-dog.ts";
import type {DogCollisionGeometry,DogCollisionLayer} from "./dog-scene-occupancy.ts";
import {packDogTileSurvey,validSolidPrefix,type SolidPrefix} from "./dog-stream-survey.ts";
import type {Tile} from "./world.ts";

const names=["terrain","structures","detail","closeDetail","nature","streetTrees"] as const;
const layerSet:ReadonlySet<string>=new Set(names);
const empty:DogCollisionLayer={positions:new Float32Array(),indices:new Uint32Array()};
export const DOG_WARM_READ_MAX_BYTES=384*1024;
export type DogWarmTile=Readonly<{tile:Tile;kind:string;serial:number;entity:Entity;meshes:readonly Mesh[]}>;

const renderOnlySuffixes=new WeakMap<Mesh,SolidPrefix>();
export function registerDogSolidPrefix(mesh:Mesh,prefix:SolidPrefix):void {
  renderOnlySuffixes.set(mesh,prefix);
}
function cpuBytes(storage:ArrayBuffer|ArrayBufferView):DataView {
  return ArrayBuffer.isView(storage)
    ? new DataView(storage.buffer,storage.byteOffset,storage.byteLength)
    : new DataView(storage);
}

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
    const position=vertices?.getFormat().elements.find(x=>x.name===SEMANTIC_POSITION);
    if(!vertices||!indices||primitive?.type!==PRIMITIVE_TRIANGLES||!primitive.indexed||primitive.base!==0
      ||position?.numComponents!==3||position.dataType!==TYPE_FLOAT32)return null;
    const numVertices=vertices.getNumVertices(), numIndices=indices.getNumIndices();
    if(numIndices!==primitive.count||numIndices<=0||numIndices%3||numVertices<=0)return null;
    const prefix=renderOnlySuffixes.get(mesh);
    if(prefix!==undefined&&!validSolidPrefix(prefix,numVertices,numIndices))return null;
    const vertexCount=prefix?.vertices??numVertices,indexCount=prefix?.indices??numIndices;
    bytes+=vertexCount*12+indexCount*4;
    if(bytes>DOG_WARM_READ_MAX_BYTES)return null;
    if(!indexCount){geometry[child.name as typeof names[number]]=empty;continue;}
    const positions=new Float32Array(vertexCount*3),triangles=new Uint32Array(indexCount);
    if(prefix===undefined){
      if(mesh.getPositions(positions)!==numVertices||mesh.getIndices(triangles)!==numIndices)return null;
    }else{
      // lock() exposes existing CPU bytes; do not unlock, copy the cutout
      // suffix, or read back GPU data.
      const vb=cpuBytes(vertices.lock()),ib=cpuBytes(indices.lock());
      const stride=position.stride,offset=position.offset;
      const format=indices.getFormat();
      const width=format===INDEXFORMAT_UINT8?1:format===INDEXFORMAT_UINT16?2:format===INDEXFORMAT_UINT32?4:0;
      if(!width||stride<12||offset<0||offset+(vertexCount-1)*stride+12>vb.byteLength||
        indexCount*width>ib.byteLength)return null;
      for(let n=0;n<vertexCount;n++)for(let c=0;c<3;c++)
        positions[n*3+c]=vb.getFloat32(offset+n*stride+c*4,true);
      for(let i=0;i<indexCount;i++)
        triangles[i]=width===1?ib.getUint8(i):width===2?ib.getUint16(i*2,true):ib.getUint32(i*4,true);
    }
    geometry[child.name as typeof names[number]]={positions,indices:triangles};
  }
  if(!seen.has("terrain"))return null;
  return packDogTileSurvey(cached.tile,geometry,homes);
}
