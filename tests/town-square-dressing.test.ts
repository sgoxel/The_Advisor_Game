import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {buildTile,squareProgramFor} from "../src/geometry.ts";
import {WORLD_SEED} from "../src/config.ts";
import {places,roads} from "../src/geography.ts";
import {settlementExteriorFor} from "../src/settlement-exterior.ts";
import {nativeSquareStreetVerge,nativeTownSquareDressing,type TownSquareProp} from "../src/town-square-dressing.ts";
import {featuresFor,tileForPosition,finalSurfaceAt} from "../src/world.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {marketPropRecipe} from "../src/market-prop-art.ts";

const place=places.find(p=>p.name==="Falconcross")!;
const plan=settlementExteriorFor(place);
const parent=tileForPosition(-45266.736861413425,14762.994830751933,13);
const features=featuresFor(parent,true);
const square=features.find(f=>f.kind==="park"&&f.label==="square"&&f.name==="Town Square")!;
const tile=tileForPosition(square.x,square.z);
const program=squareProgramFor(square.variant,square.widthM!,square.depthM!,square.parkShape);
const packet=buildTile(tile,{fpsFoliage:true});
const window=(mesh:NonNullable<typeof packet.closeDetail>)=>({mesh,start:0,end:mesh.indices.length});
const input={seed:WORLD_SEED,plan,feature:square,tile,program,paving:window(packet.structures),furnishings:window(packet.closeDetail!)};
const oneMetre=sourceUnitsPerMetreAt(square.z);
const distance=(p:{x:number;z:number})=>Math.hypot((p.x-square.x)/oneMetre.x,(p.z-square.z)/oneMetre.z);
const bins=features.filter(f=>f.kind==="street"&&distance(f)<37&&[plan.streets[0].id,plan.streets[7].id].some(id=>f.code.endsWith(id)));
const streetInput=(street:typeof square)=>({seed:WORLD_SEED,place,plan,square,street,
 tile:tileForPosition(street.x,street.z),survey:{tile:parent,features},roads});
function validate(models:readonly TownSquareProp[]){
 for(const p of models){
  assert.equal(p.model.family,"market");
  assert.equal(p.y,p.footY+marketPropRecipe(p.model.kind,p.model.variant).sizeM[1]*.5);
  assert.ok(finalSurfaceAt(p.x,p.z).walkable);
 }
 assert.equal(new Set(models.map(p=>p.id)).size,models.length);
}
test("Falconcross square accepts only authored paver and furniture geometry with fixed, non-invasive low density",t=>{
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 assert.deepEqual([square.widthM,square.depthM,square.parkShape,program.centre,program.stalls,program.decks],[30.5,23,"octagon","market-cross",4,1]);
 const before=packet.structures.positions.slice(),furniture=packet.closeDetail!.positions.slice();
 const rows=nativeTownSquareDressing(input);
 t.diagnostic(JSON.stringify(rows));
 assert.equal(rows.length,4);
 assert.deepEqual(rows.map(r=>r.model.kind),["woven-basket","woven-basket","street-bench","street-sign"]);
 assert.ok(rows.some(r=>r.model.kind==="woven-basket"));
 assert.ok(rows.some(r=>r.model.kind==="street-bench"||r.model.kind==="street-sign"));
 for(const r of rows)assert.ok(Math.abs(r.footY-(square.y+.07))<.0001);
 validate(rows);
 assert.deepEqual(nativeTownSquareDressing(input),rows);
 assert.deepEqual(packet.structures.positions,before);
 assert.deepEqual(packet.closeDetail!.positions,furniture);
 assert.deepEqual(nativeTownSquareDressing({...input,tile:parent}),[]);
 assert.deepEqual(nativeTownSquareDressing({...input,feature:{...square,label:"flower-garden"}}),[]);
 assert.deepEqual(nativeTownSquareDressing({...input,feature:{...square,x:square.x+.03}}),[]);
 assert.deepEqual(nativeTownSquareDressing({...input,paving:{...input.paving,end:3}}),[]);
 assert.deepEqual(nativeTownSquareDressing({...input,furnishings:{...input.furnishings,end:0}}),[]);
 assert.deepEqual(nativeTownSquareDressing({...input,veto:()=>true}),[]);
});

test("only selected native street segments host outside-pavement bays, never guessed geometry or incomplete survey",t=>{
 const rows=bins.flatMap(f=>nativeSquareStreetVerge(streetInput(f)));
 t.diagnostic(JSON.stringify({bins:bins.length,rows}));
 assert.equal(bins.length,9);
 assert.deepEqual(rows.map(p=>p.owner.match(/\/street\/(53|18)\//)?.[1]),["53","18"]);
 assert.deepEqual(rows.map(p=>p.model.kind),["street-bench","street-sign"]);
 validate(rows);
 for(const p of rows){
  const owner=bins.find(f=>f.code===p.owner)!;
  assert.ok(owner);
  const q=sourceUnitsPerMetreAt(owner.z),x=(p.x-owner.x)/q.x,z=(p.z-owner.z)/q.z,yaw=owner.yawRad!;
  const lateral=Math.abs(x*Math.cos(yaw)-z*Math.sin(yaw));
  const r=marketPropRecipe(p.model.kind,p.model.variant);
  assert.ok(lateral-r.footprintHalfM[1]>(owner.footprintWidth!*.5+owner.pavementWidth!)/q.z+.15);
  assert.ok(Math.abs(p.footY-finalSurfaceAt(p.x,p.z).groundHeight)<.04);
  const shuffled=[...features].reverse();
  assert.deepEqual(nativeSquareStreetVerge({...streetInput(owner),survey:{tile:parent,features:shuffled}}),[p]);
 }
 const s=streetInput(bins[0]);
 assert.deepEqual(nativeSquareStreetVerge({...s,survey:{...s.survey,features:[s.street]}}),[]);
 assert.deepEqual(nativeSquareStreetVerge({...s,street:{...s.street,code:s.street.code+"/wrong"}}),[]);
 assert.deepEqual(bins.flatMap(f=>nativeSquareStreetVerge({...streetInput(f),additionalClearance:()=>false})),[]);
});


test("both sparse verge props use the same elevations as normal native fine-world support",async t=>{
 const props=bins.flatMap(f=>nativeSquareStreetVerge(streetInput(f)));
 assert.equal(props.length,2);
 const originalSelf=Object.getOwnPropertyDescriptor(globalThis,"self"),originalFetch=globalThis.fetch;
 type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 let current:Packet | undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(value:Packet){current=value;}}});
 globalThis.fetch=async input=>{
  const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  if(u.protocol!=="file:")throw new Error("CPU test runs offline");
  return new Response(await readFile(u));
 };
 t.after(()=>{
  if(originalSelf)Object.defineProperty(globalThis,"self",originalSelf);
  else Reflect.deleteProperty(globalThis,"self");
  globalThis.fetch=originalFetch;
 });
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 for(const prop of props){
  const patch=tileForPosition(prop.x,prop.z,17);
  current=undefined;
  await renderTileJob({tile:patch,kind:"detail"},performance.now());
  const out=current as Packet|undefined;
  assert(out?.data&&out.natural,out?.error);
  const src=captureInspectionTileSource(out.natural.surfaceVertices,out.data);
  assert(src);
  const ix=buildInspectionNativeIndex(...src.layerArgs);
  assert(ix);
  const f=new LocalRenderFrame(patch.minX+patch.size/2,patch.minZ+patch.size/2).sourceToRender(prop.x,prop.z);
  const floor=ix.support(f.x*M,f.z*M);
  assert(floor?.walkable);
  assert.ok(Math.abs(floor.heightM-prop.footY)<.004,JSON.stringify({id:prop.id,floor,footY:prop.footY}));
 }
});
