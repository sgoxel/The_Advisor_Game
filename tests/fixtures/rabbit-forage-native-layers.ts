import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import type {TestContext} from "node:test";
import type {Tile} from "../../src/world.ts";
import type {TileGeometry} from "../../src/geometry-core.ts";
import type {WolfNativeTile} from "../../src/wolf-native-corridor.ts";
import {ASSET_URLS,assetMesh} from "../../src/asset-meshes.ts";

export async function worldLayers(t:TestContext,required:readonly Tile[]):Promise<WolfNativeTile[]> {
 const prev=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 type Reply={tile:Tile;data?:TileGeometry;natural?:{replaced?:boolean};error?:string};let reply:Reply|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(m:Reply){reply=m}}});
 globalThis.fetch=async(input,init)=>{
  const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  return url.protocol==="file:"?new Response(await readFile(url)):oldFetch(input,init);
 };
 t.after(()=>{globalThis.fetch=oldFetch;if(prev)Object.defineProperty(globalThis,"self",prev);else Reflect.deleteProperty(globalThis,"self")});
 const {renderTileJob}=await import("../../src/tile-render-worker.ts"),tiles:WolfNativeTile[]=[];
 for(const tile of required){
  reply=undefined;await renderTileJob({tile,kind:"detail"},performance.now());
  const m=reply as Reply|undefined;assert.ok(m?.data,m?.error);assert.equal(m.tile.key,tile.key);tiles.push({tile,geometry:m.data,nativeAdaptive:m.natural?.replaced===true});
 }
 assert.ok(Object.keys(ASSET_URLS).every(k=>assetMesh(k)));
 return tiles;
}
