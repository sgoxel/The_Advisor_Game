import test from "node:test";
import assert from "node:assert/strict";
import * as pc from "playcanvas";
import {installNaturalCaveSurfaceMaterial,installMossCaveMaterial} from "../src/moss-cave-material.ts";
import {selectMountedCaveRouteLights,type MountedCaveRouteLight} from "../src/ordinary-cave-route-lights.ts";
test("route fixture material keeps base rock response, no emissive channel, and masks fixture-only relief",()=>{
 const stock=new pc.StandardMaterial(),plain=stock.clone(),route=stock.clone(),moss=stock.clone();
 installNaturalCaveSurfaceMaterial(plain,"fixture");installNaturalCaveSurfaceMaterial(route,"fixture",true);installMossCaveMaterial(moss);
 assert.deepEqual(route.emissive,stock.emissive);assert.equal(route.emissiveVertexColor,stock.emissiveVertexColor);
 for(const lang of [pc.SHADERLANGUAGE_GLSL,pc.SHADERLANGUAGE_WGSL]){
  const r=route.getShaderChunks(lang),p=plain.getShaderChunks(lang);
  assert(!r.has("emissivePS"));assert(!p.has("emissivePS"));assert(moss.getShaderChunks(lang).has("emissivePS"));
  assert.equal(r.get("diffusePS"),p.get("diffusePS"));assert.equal(r.get("normalMapPS"),p.get("normalMapPS"));
  assert.match(r.get("litUserMainStartPS")!,/step\(0.998,vVertexColor.a\)/);assert(!p.get("litUserMainStartPS")!.includes("vVertexColor.a"));
 }
});
test("only applicable real mount rows can consume the remaining three shared slots",()=>{
 const make=(id:string,x:number,visible=true):MountedCaveRouteLight=>({id,owner:"native-room",x,y:1,z:0,rangeM:6,color:[255,186,112],intensity:.90,visibleAt:()=>visible});
 const rows=[make("b",2),make("a",2),make("c",1),make("blocked",.1,false),make("far",8)];
 const select=(n:number)=>selectMountedCaveRouteLights(rows,n,{x:0,z:0},l=>l.x).map(l=>l.id);
 assert.deepEqual(select(0),["c","a","b"]);assert.deepEqual(select(1),["c","a"]);assert.deepEqual(select(2),["c"]);assert.deepEqual(select(3),[]);
 assert.equal(selectMountedCaveRouteLights(Array(13).fill(rows[0]),0,{x:0,z:0},l=>l.x).length,0);
});

import {CAVE_ROUTE_OMNI_GAIN,FUNGAL_OMNI_GAIN} from "../src/fungal-light-tone.ts";
import {readFileSync} from "node:fs";
test("ordinary route presentation gain leaves source authority, shared capacity and fungal gain intact",()=>{
 const focus={x:0,z:0};
 const route:MountedCaveRouteLight={id:"mount",owner:"native-room",x:3,y:1,z:0,rangeM:6,color:[255,186,112],intensity:.90,visibleAt:()=>true};
 const [selected]=selectMountedCaveRouteLights([route],2,focus,l=>l.x);
 assert.equal(selected,route);assert.equal(selected.intensity,.90);assert.equal(selected.rangeM,6);
 assert.equal(selectMountedCaveRouteLights([route],3,focus,l=>l.x).length,0);
 assert.equal(selectMountedCaveRouteLights([{...route,intensity:1.44}],0,focus,l=>l.x).length,0);
 assert.equal(CAVE_ROUTE_OMNI_GAIN,1.6);assert(Math.abs(selected.intensity*CAVE_ROUTE_OMNI_GAIN-1.44)<1e-12);
 assert.equal(FUNGAL_OMNI_GAIN,2);assert.equal(.36*FUNGAL_OMNI_GAIN,.72);
 const scene=readFileSync(new URL("../src/themed-world-scene.ts",import.meta.url),"utf8");
 assert(scene.includes('e.light!.intensity="domain" in l?l.intensity*FUNGAL_OMNI_GAIN:l.intensity*CAVE_ROUTE_OMNI_GAIN;'));
});
