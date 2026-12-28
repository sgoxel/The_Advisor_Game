import assert from "node:assert/strict";
import test from "node:test";
import * as pc from "playcanvas";
import {nativeMasonryInteriorFaces} from "../src/native-masonry-faces.ts";
import {nativeMasonryBounceWeight,nativeMasonryOwnerExclusive,nativeMasonryBounce,applyNativeMasonryBounce,installNativeMasonryBounce} from "../src/residence-native-wall-bounce.ts";
import {litSurfaceKind,SURFACE_KIND, surfaceDetailChunks} from "../src/surface-detail.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import type {RoomBounce} from "../src/residence-room-bounce.ts";
import type {ResidenceInteriorSource} from "../src/residence-interior-source.ts";
const tag=WORLD_SURFACE.interiorMasonry;
const b:RoomBounce={origin:[0,0,0],across:[M,0,0],inward:[0,0,M],half:[4,1.5,4],gain:[.6,.45,.3],lamp:[0,1.34,0],otherLamps:[]};
test("exact opaque native wall box faces preserve outside, reveals, turrets and roof",()=>{
 assert.equal(tag,250);assert.equal(new Set(Object.values(WORLD_SURFACE)).size,Object.values(WORLD_SURFACE).length);
 for(const t of [.42,.45]){
  assert.deepEqual(nativeMasonryInteriorFaces([-4,0,0,4,3,t],t),[0]);
  assert.deepEqual(nativeMasonryInteriorFaces([-4,0,13-t,4,3,13],t),[2]);
  assert.deepEqual(nativeMasonryInteriorFaces([-7.5,0,2,-7.5+t,3,9],t),[1]);
  assert.deepEqual(nativeMasonryInteriorFaces([7.5-t,0,2,7.5,3,9],t),[3]);
  for(const box of [[-7.5,0,0,-4.3,12.9,3.2],[-7.5,9.8,0,7.5,10,13],[0,0,0,1,1,1]] as const)assert.deepEqual(nativeMasonryInteriorFaces(box,t),[]);
 }
 assert.equal(litSurfaceKind([152,145,132],0,tag),SURFACE_KIND.ashlar);
 for(const decl of [surfaceDetailChunks("lit").glslDeclaration,surfaceDetailChunks("lit").wgslDeclaration])assert.match(decl,/250\.0\) < 0\.5.*13\.0/);
 for(const decl of [surfaceDetailChunks("terrain").glslDeclaration,surfaceDetailChunks("terrain").wgslDeclaration])assert(!decl.includes("250.0) < 0.5"));
});
test("current room facing semantic wall only, native owner nonoverlap, zero on switch and exit",()=>{
 const p=[4/M,0,0] as const;
 assert(nativeMasonryBounceWeight(b,p,[-1,0,0],tag)>0);
 assert.equal(nativeMasonryBounceWeight(b,p,[1,0,0],tag),0);
 assert.equal(nativeMasonryBounceWeight(b,p,[0,1,0],tag),0);
 assert.equal(nativeMasonryBounceWeight(b,p,[-1,0,0],WORLD_SURFACE.stone),0);
 assert.equal(nativeMasonryBounceWeight(b,[4.42/M,0,0],[-1,0,0],tag),0);
 assert.equal(nativeMasonryBounceWeight(b,[4/M,3/M,0],[-1,0,0],tag),0);
 assert.equal(nativeMasonryBounceWeight(undefined,p,[-1,0,0],tag),0);
 const src:ResidenceInteriorSource={interiorId:"native",recipeVersion:"residence-entry-1",centreX:0,centreZ:0,centreY:0,halfWidthM:7.5,halfDepthM:6.5,unitsPerMetreX:1/M,unitsPerMetreZ:1/M,sinYaw:0,cosYaw:1,entranceX:0,entranceZ:0,openingWidthM:1.74,openingHeightM:2.35,hasWindowOpenings:true,closedLeafDetailRange:[0,30],keepInteriorPilot:true};
 assert.equal(nativeMasonryBounce(src,"native",b),b);assert.equal(nativeMasonryBounce(src,"foreign",b),undefined);
 assert.equal(nativeMasonryOwnerExclusive(src,[src,{...src,interiorId:"other",centreX:100/M}]),true);
 assert.equal(nativeMasonryOwnerExclusive(src,[src,{...src,interiorId:"other",centreX:5/M}]),false);
 assert.equal(nativeMasonryOwnerExclusive(src,[{...src}]),false);
 const material=new pc.StandardMaterial();installNativeMasonryBounce(material);
 const m1=new pc.MeshInstance(new pc.Mesh(null),material),m2=new pc.MeshInstance(new pc.Mesh(null),material);
 applyNativeMasonryBounce(m1,b);
 assert.deepEqual(m1.getParameters().get("nativeWallGain")?.data,[...b.gain]);assert.equal(m2.getParameters().has("nativeWallGain"),false);
 applyNativeMasonryBounce(m1,undefined);
 assert.deepEqual(m1.getParameters().get("nativeWallGain")?.data,[0,0,0]);
 for(const lang of [pc.SHADERLANGUAGE_GLSL,pc.SHADERLANGUAGE_WGSL]){
  const shader=material.getShaderChunks(lang).get("emissivePS")!;
  assert(shader.includes("nativeWallGain.x>0.0")&&shader.includes("250.0")&&shader.includes("dot(dVertexNormalW,-q)>0.0"));
  assert(!/textureSample|texture2D/.test(shader));
 }
 m1.destroy();m2.destroy();material.destroy();
});
