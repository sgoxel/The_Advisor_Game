import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {litSurfaceKind,SURFACE_KIND as K,surfaceDetailChunks} from "../src/surface-detail.ts";
import {WORLD_METAL,WORLD_SURFACE} from "../src/world-metal.ts";
import {SLEEPY_CAT_SEED,SLEEPY_CAT_OWNER,SLEEPY_CAT_TILE} from "../src/cafe-table-dressing.ts";
import {CORN_COUNTER_OWNER,CORN_COUNTER_TILE} from "../src/corn-counter-produce.ts";
const W=WORLD_SURFACE.wood, C=WORLD_SURFACE.cloth;
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const asBytes=v=>new Uint8Array(v.buffer,v.byteOffset,v.byteLength);

test("authored wood/cloth wins for every original colour and angle; unmarked masonry and metal remain unchanged",()=>{
 for(const color of [[120,46,40],[92,64,42],[58,78,64],[70,58,50],[176,52,46],[238,234,226],[52,92,150],[62,120,72],[196,146,52],[232,220,190]]){
  for(const ny of [0,.1,.7,.975,.98,1]){
   assert.equal(litSurfaceKind(color,ny,W),K.wood);assert.equal(litSurfaceKind(color,ny,C),K.cloth);
  }
 }
 assert.equal(litSurfaceKind([120,46,40],0),K.brick);assert.equal(litSurfaceKind([238,234,226],1),K.paving);
 for(const tag of [WORLD_METAL.iron,WORLD_METAL.brass,WORLD_METAL.none,210,235]){
  for(const [col,ny,kind] of [[[168,70,52],0,K.brick],[[150,150,146],1,K.paving],[[52,50,48],0,K.metal]])
   assert.equal(litSurfaceKind(col,ny,tag),kind);
 }
 assert(W>255*.75&&C>255*.75&&W!==C&&C!==WORLD_METAL.none,"dielectric tags never enter the exposed-metal interval");
 const lit=surfaceDetailChunks("lit"),terrain=surfaceDetailChunks("terrain");
 for(const code of [lit.glslDeclaration,lit.wgslDeclaration]){
  assert.match(code,/abs\(tag \* 255\.0 - 224\.0\) < 0\.5/);
  assert.match(code,/abs\(tag \* 255\.0 - 240\.0\) < 0\.5/);
  const cloth=code.slice(code.indexOf("if (kind > 21.5 && kind < 22.5)"),code.indexOf("sdKindLit("));
  assert.match(cloth,/sdNoise\(uv \* 2\.7\)/);assert.match(cloth,/sdVis\(0\.045, fp\)/);
  assert(!/sdCells\(|sdBlocks\(|sdGroove\(|textureSample|texture2D/.test(cloth),"matte cloth is texture-free noise, not tiled masonry");
 }
 for(const code of [lit.glslMainStart,lit.wgslMainStart]){
  assert.match(code,/sdKindLit\(sdC, sdNy, vVertexColor\.a\)/);
  assert.match(code,/sdKind > 20\.5 && sdKind < 21\.5/);
  assert.match(code,/sdFp < 0\.45/);
 }
 for(const code of [terrain.glslMainStart,terrain.wgslMainStart])assert(!code.includes("sdKindLit("));
});

const witnesses=[
 // Digests measured on exact live 4d99b503289006baffcc9af6b3f2ef1aaaadcb8f,
 // before changing alpha, from the same actual native emitter.
 {name:"Sleepy Cat",x:-45263.723261423605,z:14761.38987687239,owner:SLEEPY_CAT_OWNER,tile:SLEEPY_CAT_TILE,
  tris:1369,wood:132,cloth:32,iron:28,misclassifiedBrick:40,misclassifiedPaving:0,
  hashes:["4fca9af6b5adb01ed7658b3235e0b4b967da46ccea5171cde3c6b6e9feab5dec","046d0b1f832af9f50fe3c1b2101c91730aa74b0cafcac0f76f260f35953f6fdb","637e2c3799aeccdeeffa8c004764558ce08400a46153257dccb429d2a06f5985","85750bddf85176c0f47e26aa53a76b237e4995628959c237557468cb9766f26f"]},
 {name:"Corn Market",x:-45264.6013945726,z:14767.118646199917,owner:CORN_COUNTER_OWNER,tile:CORN_COUNTER_TILE,
  tris:2634,wood:132,cloth:140,iron:12,misclassifiedBrick:0,misclassifiedPaving:24,
  hashes:["d0117fb4bd3bd09c4d830ecc129e321a077359624a26e34428d91822d53ab7d0","395b1557d3526a178f1926631ecacd8cfebcb6e4d9917ef869ab643684615947","778601116d2d8075af55a457876c1f41bf87fbd5cc968c363924e3e8adf12031","3c6502fb27be444a9f7341bb5eb0eb202eda8136e8cafeb77c9e45c407bff91f"]},
];
function meshStats(g){
 const stats={wood:0,cloth:0,iron:0,misclassifiedBrick:0,misclassifiedPaving:0};
 for(let t=0;t<g.indices.length;t+=3){
  const ix=g.indices.slice(t,t+3),i=ix[0],alpha=g.colors[i*4+3],rgb=Array.from(g.colors.slice(i*4,i*4+3)),ny=Math.abs(g.normals[i*3+1]);
  if(alpha!==W&&alpha!==C){if(alpha===WORLD_METAL.iron)stats.iron++;continue;}
  assert(ix.every(j=>g.colors[j*4+3]===alpha),"constant recipe tag on every tagged triangle");
  assert.equal(litSurfaceKind(rgb,ny,alpha),alpha===W?K.wood:K.cloth);
  if(alpha===W){stats.wood++;if(litSurfaceKind(rgb,ny)===K.brick)stats.misclassifiedBrick++;}
  if(alpha===C){stats.cloth++;if(litSurfaceKind(rgb,ny)===K.paving)stats.misclassifiedPaving++;}
 }
 return stats;
}
test("actual Alderwick close emitters retain every baseline geometry and RGB byte; actual worker transfers authored alpha",async t=>{
 globalThis.__ADVISOR_SEED__=SLEEPY_CAT_SEED;
 const [{inspectionTile},{featuresFor},{buildTile}]=await Promise.all([
  import("../src/inspection-view.ts"),import("../src/world.ts"),import("../src/geometry.ts")]);
 for(const w of witnesses){
  const tile=inspectionTile(w.x,w.z);assert.equal(tile.key,w.tile);
  const f=featuresFor(tile).find(o=>o.code===w.owner);assert(f?.shop==="cafe"||f?.service==="market");
  const g=buildTile(tile,{skipBaseTerrain:true}).closeDetail,stats=meshStats(g);
  assert.equal(g.indices.length/3,w.tris);
  assert.deepEqual([stats.wood,stats.cloth,stats.iron,stats.misclassifiedBrick,stats.misclassifiedPaving],[w.wood,w.cloth,w.iron,w.misclassifiedBrick,w.misclassifiedPaving]);
  const rgb=new Uint8Array(g.colors.length/4*3);for(let i=0;i<g.colors.length/4;i++)rgb.set(g.colors.subarray(i*4,i*4+3),i*3);
  assert.deepEqual([hash(asBytes(g.positions)),hash(asBytes(g.normals)),hash(asBytes(g.indices)),hash(rgb)],w.hashes);
  assert.deepEqual(buildTile(tile,{skipBaseTerrain:true}).closeDetail.colors,g.colors,"same seed and owner emits identical material bytes");
 }
 let frame;
 const oldSelf=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(x){frame=x}}});
 globalThis.fetch=async input=>{const u=new URL(input);assert.equal(u.protocol,"file:");return new Response(await readFile(u));};
 t.after(()=>{globalThis.fetch=oldFetch;if(oldSelf)Object.defineProperty(globalThis,"self",oldSelf);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 for(const w of witnesses){
  frame=undefined;await renderTileJob({tile:inspectionTile(w.x,w.z),kind:"detail",includeResidenceInteriorSources:true},0);
  assert(frame?.data?.closeDetail&&!frame.error,frame?.error);
  const stats=meshStats(frame.data.closeDetail);
  assert.deepEqual([stats.wood,stats.cloth],[w.wood,w.cloth],w.name+" final worker material tags");
  for(const name of ["terrain","nature","streetTrees","nightGlow","lampPools","residenceGlass"]){
   const layer=frame.data[name];if(layer&&name!=="terrain")for(let i=3;i<layer.colors.length;i+=4)assert(layer.colors[i]!==W&&layer.colors[i]!==C,name);
  }
 }
});
