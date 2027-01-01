import {canonicalJson,foundationDigest,type FoundationCache,type FoundationKey,type FoundationCodec} from "./foundation-cache.ts";
import type {Geometry} from "./geometry-core.ts";
import type {NativeSwampPigmentTile} from "./swamp-biome.ts";
import type {Tile} from "./world.ts";
import type {rebuildNaturalSurface} from "./natural-surface-mesh.ts";

export const NATURAL_SURFACE_RECORD_VERSION="native-natural-surface-v1";
/** Missing/incomplete build identity fails closed. Only the single pilot LOD
 * is eligible; other native tile families keep the exact current path. */
declare const __NATURAL_SURFACE_CACHE_INPUT_HASH__:string|undefined;
export function naturalSurfacePilotVersion(tile:Pick<Tile,"size">,revision=
 typeof __NATURAL_SURFACE_CACHE_INPUT_HASH__==="string"?__NATURAL_SURFACE_CACHE_INPUT_HASH__:undefined){
 return tile.size===1024&&revision&&/^[a-f0-9]{64}$/.test(revision)
  ? NATURAL_SURFACE_RECORD_VERSION+"/1024/"+revision : undefined;
}

const MAX_BYTES=16*1024*1024,MAX_VERTICES=262144,MAX_INDICES=1048576;
type TerrainReceipt=ReturnType<typeof rebuildNaturalSurface>;
type Identity=Readonly<{seed:string;tileKey:string;minX:number;minZ:number;size:number;swamp:string;version:string}>;
type Record=Readonly<{identity:Identity;receipt:TerrainReceipt}>;
const allowed=["positions","normals","colors","indices","uvs","forestCoarseTint"] as const;
function integer(n:number,limit:number){return Number.isSafeInteger(n)&&n>=0&&n<=limit;}
function identityFor(seed:string,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,swamp:NativeSwampPigmentTile|undefined,version:string):Identity{
 return {seed,tileKey:tile.key,minX:tile.minX,minZ:tile.minZ,size:tile.size,swamp:canonicalJson(swamp),version};
}
function validIdentity(i:Identity){return !!i&&typeof i.seed==="string"&&i.seed.length>0&&typeof i.tileKey==="string"&&i.tileKey.length>0&&
 Number.isFinite(i.minX)&&Number.isFinite(i.minZ)&&Number.isFinite(i.size)&&i.size>0&&i.size<=2048&&
 typeof i.swamp==="string"&&i.swamp.length<=65536&&typeof i.version==="string"&&i.version.length>0;}
function keyFor(i:Identity):FoundationKey{return {seed:i.seed,family:"natural-surface/"+encodeURIComponent(i.tileKey)+"/"+foundationDigest(i),version:i.version};}
function channels(g:Geometry):readonly [string,Float32Array|Uint8Array|Uint32Array][]{
 if(!g||Object.keys(g).some(k=>!(allowed as readonly string[]).includes(k)))throw new Error("unknown channel");
 const {positions,normals,colors,indices,uvs,forestCoarseTint}=g;
 if(!(positions instanceof Float32Array)||!(normals instanceof Float32Array)||!(colors instanceof Uint8Array)||!(indices instanceof Uint32Array)||
    (uvs!==undefined&&!(uvs instanceof Float32Array))||(forestCoarseTint!==undefined&&!(forestCoarseTint instanceof Uint8Array)))throw new Error("channel types");
 const v=positions.length/3;
 if(!integer(v,MAX_VERTICES)||normals.length!==positions.length||colors.length!==v*4||!integer(indices.length,MAX_INDICES)||indices.length%3||
    (uvs!==undefined&&uvs.length!==v*2)||(forestCoarseTint!==undefined&&forestCoarseTint.length!==v*4))throw new Error("channel size");
 const arrays:[string,Float32Array|Uint8Array|Uint32Array][]=[["positions",positions],["normals",normals],["colors",colors],["indices",indices]];
 if(uvs!==undefined)arrays.push(["uvs",uvs]);if(forestCoarseTint!==undefined)arrays.push(["forestCoarseTint",forestCoarseTint]);
 let size=0;
 for(const [,a] of arrays){
  if(!(a.buffer instanceof ArrayBuffer))throw new Error("shared/detached channel");
  size+=a.byteLength;
  if(a instanceof Float32Array)for(const n of a)if(!Number.isFinite(n))throw new Error("non-finite float");
 }
 if(size>MAX_BYTES)throw new Error("record byte cap");
 for(const n of indices)if(n>=v)throw new Error("index outside vertices");
 return arrays;
}
/** Byte digest of validated typed channels, not a JSON number array. Each
 * caller receives a fresh independent view per channel, safe for worker transfer. */
export const naturalSurfaceCodec:FoundationCodec<Record>={
 measure(record){
  if(!record||Object.keys(record).length!==2||!validIdentity(record.identity)||!record.receipt||
   Object.keys(record.receipt).some(k=>!["geometry","replaced","leaves","samples","surfaceVertices","cpuScratchBytesEstimated","waterBoundary4"].includes(k)))throw new Error("identity");
  const {geometry:g,replaced,leaves,samples,surfaceVertices,cpuScratchBytesEstimated,waterBoundary4}=record.receipt,arrays=channels(g);
  const v=g.positions.length/3;
  if(typeof replaced!=="boolean"||!integer(leaves,16384)||!integer(samples,65536)||!integer(surfaceVertices,v)||
   !integer(cpuScratchBytesEstimated,Number.MAX_SAFE_INTEGER)||(waterBoundary4!==undefined&&typeof waterBoundary4!=="boolean")||
   (replaced?(!v||!g.indices.length||!g.uvs||surfaceVertices===0):(v||g.indices.length||leaves||samples||surfaceVertices||cpuScratchBytesEstimated)))throw new Error("receipt metadata");
  const text=new TextEncoder().encode(canonicalJson({identity:record.identity,replaced,leaves,samples,surfaceVertices,cpuScratchBytesEstimated,waterBoundary4,
   fields:arrays.map(([k,a])=>[k,a.byteLength])}));
  let a=2166136261,b=3166136261,index=0;
  const update=(bytes:Uint8Array)=>{for(const n of bytes){a=Math.imul(a^n,16777619);b=Math.imul(b^(n+31*index++),2246822519);}};
  update(text);for(const [,value] of arrays)update(new Uint8Array(value.buffer,value.byteOffset,value.byteLength));
  const bytes=text.length+arrays.reduce((n,[,v])=>n+v.byteLength,0);
  if(bytes>MAX_BYTES)throw new Error("record byte cap");
  return {digest:(a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0"),bytes};
 }
};
function cloneReceipt(r:TerrainReceipt):TerrainReceipt{
 const g=r.geometry;
 if(!g||Object.keys(g).some(k=>!(allowed as readonly string[]).includes(k)))throw new Error("unknown channel");
 return {...r,geometry:{positions:g.positions.slice(),normals:g.normals.slice(),colors:g.colors.slice(),indices:g.indices.slice(),
  ...(g.uvs!==undefined?{uvs:g.uvs.slice()}:{}),...(g.forestCoarseTint!==undefined?{forestCoarseTint:g.forestCoarseTint.slice()}:{})}};
}
/** One exact immutable terrain replacement. Non-replacement receipts keep
 * the original fallback, including their waterBoundary4 tri-state. */
export async function readNaturalSurfaceFoundation(cache:FoundationCache,seed:string,tile:Pick<Tile,"key"|"minX"|"minZ"|"size">,
 swamp:NativeSwampPigmentTile|undefined,generate:()=>TerrainReceipt,version=NATURAL_SURFACE_RECORD_VERSION):
 Promise<{receipt:TerrainReceipt;source:"generated"|"persisted"}>{
 const identity=identityFor(seed,tile,swamp,version);
 if(!validIdentity(identity))return {receipt:generate(),source:"generated"};
 const key=keyFor(identity),fingerprint=canonicalJson(identity);
 const hit=await cache.load<Record>(key,r=>r.receipt.replaced&&canonicalJson(r.identity)===fingerprint,naturalSurfaceCodec);
 if(hit)return {receipt:cloneReceipt(hit.receipt),source:"persisted"};
 const receipt=generate();
 if(receipt.replaced)try{const record={identity,receipt:cloneReceipt(receipt)};await cache.save(key,record,naturalSurfaceCodec);}catch{/* optional cache */}
 return {receipt,source:"generated"};
}
