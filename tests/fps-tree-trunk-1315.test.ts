import assert from "node:assert/strict";
import test from "node:test";
import {forestCoverForTile} from "../src/forest-cover.ts";
import {inspectionHalo,inspectionTile} from "../src/inspection-view.ts";
import {buildFpsLeafyForestPilot,buildFpsForestGeometry,closeForestTreeProfile} from "../src/fps-forest-scene.ts";
import {fpsTreeTrunkProfile,fpsLowTreeCanopy,captureFpsTrunkContact,fpsTrunkSolids} from "../src/fps-tree-trunk.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as S} from "../src/planet.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import type {Geometry} from "../src/geometry-core.ts";
const centre=inspectionTile(-81955,-26239)!,tiles=inspectionHalo(centre)!;
const stock=tiles.flatMap(tile=>forestCoverForTile(tile).patches.map(tree=>({tile,tree})));
const unique=new Set(stock.map(({tree})=>tree.code));assert.equal(stock.length,unique.size);
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
const form=(q:typeof stock[number])=>fpsTreeTrunkProfile(q.tree,closeForestTreeProfile(q.tree));
function native(q:typeof stock[number]){
 const {tree,tile}=q,geometry=buildFpsLeafyForestPilot(tile,[tree],"leafy",true),old=buildFpsLeafyForestPilot(tile,[tree],"leafy");
 const count=geometry.indices.length/3;assert(geometry.trunkRanges?.length===2);
 const [start,end]=geometry.trunkRanges;assert.equal(start,0);assert(end===form(q).segments.length*8*3);assert(count<=48);
 assert.deepEqual(geometry.positions.slice(-72),old.positions.slice(-72),"high canopy positions preserved");
 assert.deepEqual(geometry.uvs?.slice(-48),old.uvs?.slice(-48));assert.deepEqual(geometry.leafyWind?.slice(-48),old.leafyWind?.slice(-48));
 assert(geometry.leafyWind?.slice(0,end*2).every(n=>n===0),"opaque trunk rigid");
 const metric=sourceUnitsPerMetreAt(tree.z);const lowered=fpsLowTreeCanopy(tree,closeForestTreeProfile(tree));
 if(lowered){assert.equal(geometry.indices.length-end-24,24);const low=Array.from(geometry.positions.subarray(end*3,(end+24)*3)).filter((_,i)=>i%3===1).map(y=>y/metric.z-tree.y);assert(Math.min(...low)<1.0&&Math.max(...low)>1.68,"eye-height low leaves");}
 else assert.equal(geometry.indices.length-end,24);
 assert.deepEqual(buildFpsLeafyForestPilot(tile,[tree],"leafy",true),geometry);
 convertTileGeometryToEnu(tile,{terrain:empty(),structures:empty(),detail:empty(),nature:geometry});
 const receipt=captureFpsTrunkContact(geometry)!;assert(receipt);assert.equal(receipt.positions.length,end*3);assert(receipt.bytes<=32*9*4+32);
 const frame=new LocalRenderFrame(tree.x,tree.z),transform=frame.patchTransform(tile),query={minX:-5,maxX:5,minY:tree.y-1,maxY:tree.y+20,minZ:-5,maxZ:5};
 assert.equal(fpsTrunkSolids(receipt,transform,end-3,query).length,0,"not fully visible prefix cannot collide");
 const actual=fpsTrunkSolids(receipt,transform,geometry.indices.length,query);assert.equal(actual.length,end/3);
 const collision=inspectionCollision({supports:()=>({heightM:tree.y,slope:0,walkable:true}),solids:b=>fpsTrunkSolids(receipt,transform,geometry.indices.length,b)});
 assert.equal(collision.clear({x:-.75,y:tree.y,z:0},{x:.75,y:tree.y,z:0},INSPECTION_BODY),false,"native trunk blocks an ordinary capsule sweep");
 // Witness exact branch-space with the same real SEED trunk dimensions/pose.
 const place=(x:number,z:number)=>{const p=frame.sourceToRender(tree.x+x*metric.x,tree.z+z*metric.z);return {x:p.x*S,z:p.z*S,y:tree.y};};
 return {geometry,receipt,collision,place,tree,oldTris:old.indices.length/3,actualTris:count,low:Boolean(lowered)};
}
test("four real Alderwick near-forest Y,V,J,L trunks and same upper canopy, visible-prefix physical source",t=>{
 assert(stock.length>20);for(const kind of ["Y","V","J","L"] as const){const q=stock.find(q=>form(q).form===kind);assert(q,kind);const n=native(q);t.diagnostic(JSON.stringify({form:kind,tree:q.tree.code,x:q.tree.x,z:q.tree.z,y:q.tree.y,tile:q.tile.key,oldTris:n.oldTris,newTris:n.actualTris,receiptBytes:n.receipt.bytes,low:n.low}));}
});
test("actual low-L limb blocks upright travel while actual high-L limb is passable beneath",t=>{
 for(const low of [true,false]){const q=stock.find(q=>form(q).form==="L"&&Boolean(!((q.tree.variant>>>19)&1))===low);assert(q,"native L height witness");const n=native(q),limb=form(q).segments[1],x=(limb.a[0]+limb.b[0])*.5,z=(limb.a[2]+limb.b[2])*.5,dx=limb.b[0]-limb.a[0],dz=limb.b[2]-limb.a[2],d=Math.hypot(dx,dz);
  const a=n.place(x-dz/d*.95,z+dx/d*.95),b=n.place(x+dz/d*.95,z-dx/d*.95);
  assert.equal(n.collision.clear(a,b,INSPECTION_BODY),!low,"low limb must block, high limb pass beneath");
  t.diagnostic(JSON.stringify({low,tree:q.tree.code,x:q.tree.x,z:q.tree.z,tile:q.tile.key,limbHeight:limb.a[1]}));
 }
});
test("actual nine-tile close batch keeps index/contact ownership bounded",t=>{
 let trees=0,oldTris=0,newTris=0,bytes=0;
 for(const tile of tiles){const old=buildFpsForestGeometry(tile,undefined,true,"leafy"),next=buildFpsForestGeometry(tile,undefined,true,"leafy",undefined,true,undefined,true);if(!next){assert(!old);continue;}assert(old);
  const receipt=captureFpsTrunkContact(next.geometry);assert(receipt);assert.equal(receipt.ranges.length/2,next.treeCount);trees+=next.treeCount;oldTris+=old.geometry.indices.length/3;newTris+=next.geometry.indices.length/3;bytes+=receipt.bytes;
  assert.equal(next.geometry.leafyDensityEnds?.at(-1),next.geometry.indices.length);
 }
 assert(trees>20&&bytes<=trees*(32*9*4+32));assert(newTris<=oldTris+trees*16);
 t.diagnostic(JSON.stringify({trees,oldTris,newTris,contactBytes:bytes}));
});
