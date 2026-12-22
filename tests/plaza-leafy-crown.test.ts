import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import * as pc from "playcanvas";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {INSPECTION_LENS} from "../src/inspection-view.ts";
import {installFoliageSway} from "../src/surface-presentation.ts";
import {buildTile,squareProgramFor} from "../src/geometry.ts";
import {featuresFor,tileForPosition} from "../src/world.ts";
import {WORLD_SEED} from "../src/config.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";

const town={x:-45266.736861413425,z:14762.994830751933};
const tile=tileForPosition(town.x,town.z,17);

test("WP-S007-004-013 keeps both Falconcross plaza crowns broad, planted and in their existing draw",()=>{
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 const f=featuresFor(tile).find(f=>f.kind==="park"&&f.name==="Town Square");
 assert(f?.widthM&&f.depthM&&f.yawRad);
 const plan=squareProgramFor(f.variant,f.widthM,f.depthM,f.parkShape);
 assert.deepEqual([plan.centre,plan.stalls,plan.trees],["market-cross",4,"corners"]);
 const packet=buildTile(tile,{fpsFoliage:true}), g=packet.closeDetail;
 const weights=g?.leafSway;
 assert(g&&weights instanceof Float32Array);
 assert.equal(weights.length,g.positions.length/3);
 assert.equal(g.uvs,undefined,"same untextured standard close-detail material");
 assert.equal(packet.structures.indices.length/3,124,"stock paver and road geometry remain in their existing layer");
 const groups:{indices:number[];begin:number}[]=[], rigid=createHash("sha256");
 let group:typeof groups[number]|undefined,rigidTriangles=0;
 for(let i=0;i<g.indices.length;i+=3){
  const corners=Array.from(g.indices.slice(i,i+3));
  if(corners.some(v=>weights[v]>0)){
   if(!group){group={indices:[],begin:i};groups.push(group);}
   group.indices.push(...corners);
  }else{
   group=undefined;
   rigidTriangles++;
   for(const v of corners){
    rigid.update(new Uint8Array(g.positions.buffer,g.positions.byteOffset+v*12,12));
    rigid.update(new Uint8Array(g.normals.buffer,g.normals.byteOffset+v*12,12));
    rigid.update(new Uint8Array(g.colors.buffer,g.colors.byteOffset+v*4,4));
   }
  }
 }
 assert.equal(groups.length,2);
 // Exact deployed ba12b89a oracle for every rigid triangle in this native
 // tile's closeDetail: trunks, benches, stalls, market cross and street props.
 assert.equal(rigidTriangles,1245);
 assert.equal(rigid.digest("hex"),"2c6a8f5a3eacbc234cb0aad63c6da3b47bb169d7707ce4f88aae4f1178af798c");
 const at=(v:number,k:number)=>g.positions[3*v+k];
 const span=(idx:readonly number[],height:number)=>{
  const xs:number[]=[],zs:number[]=[];
  for(let i=0;i<idx.length;i+=3)for(let j=0;j<3;j++){
   const a=idx[i+j],b=idx[i+(j+1)%3],ay=at(a,1),by=at(b,1);
   if((ay<=height)===(by<=height))continue;
   const t=(height-ay)/(by-ay);
   xs.push(at(a,0)+(at(b,0)-at(a,0))*t);
   zs.push(at(a,2)+(at(b,2)-at(a,2))*t);
  }
  assert(xs.length>=6&&zs.length>=6);
  return [Math.max(...xs)-Math.min(...xs),Math.max(...zs)-Math.min(...zs)];
 };
 for(const {begin,indices} of groups){
  assert.equal(indices.length/3,24,"only 11 additional triangles per existing shade tree");
  const trunk=Array.from(g.indices.slice(begin-30,begin));
  assert(trunk.every(v=>weights[v]===0));
  const lower=Math.min(...indices.map(v=>at(v,1))),upper=Math.max(...indices.map(v=>at(v,1)));
  const trunkBase=Math.min(...trunk.map(v=>at(v,1)));
  assert.ok(Math.abs(trunkBase*M-(f.y+.08))<.00001);
  assert.ok(Math.abs((lower-trunkBase)*M-1.5)<.00001);
  assert.ok(Math.abs((upper-trunkBase)*M-5)<.00001);
  assert.ok(indices.some(v=>weights[v]===0)&&indices.some(v=>weights[v]===1));
  assert.ok(indices.every(v=>Math.abs(weights[v]-(at(v,1)-lower)/(upper-lower))<.000001));
  const u=sourceUnitsPerMetreAt(f.z);
  const cx=(Math.max(...trunk.map(v=>at(v,0)))+Math.min(...trunk.map(v=>at(v,0))))*.5;
  const cz=(Math.max(...trunk.map(v=>at(v,2)))+Math.min(...trunk.map(v=>at(v,2))))*.5;
  assert.ok(indices.every(v=>Math.hypot((at(v,0)-cx)/u.x,(at(v,2)-cz)/u.z)<=1.8001),"reserved 1.8m crown radius is unchanged");
  const low=span(indices,lower+.39*(upper-lower)),high=span(indices,lower+.67*(upper-lower));
  assert.ok(high.every((width,i)=>width>=.75*low[i]),"both axes retain upper shoulders unlike the old pointed cones");
 }
 const repeat=buildTile(tile,{fpsFoliage:true}).closeDetail;
 assert.deepEqual(repeat?.positions,g.positions);
 assert.deepEqual(repeat?.leafSway,weights);
 // Test signed outward orientation of actual worker-space faces, not just
 // the projection of the outline. Top/bottom normals should agree too.
 convertTileGeometryToEnu(tile,packet);
 for(const {begin,indices} of groups){
  const trunk=Array.from(g.indices.slice(begin-30,begin));
  const center=[trunk.reduce((x,v)=>x+at(v,0),0)/trunk.length,
   Math.min(...trunk.map(v=>at(v,1)))+3.25/M,
   trunk.reduce((z,v)=>z+at(v,2),0)/trunk.length];
  for(let i=0;i<indices.length;i+=3){
   const face=indices.slice(i,i+3),n=g.normals.slice(face[0]*3,face[0]*3+3);
   const outward=n.reduce((sum,value,k)=>sum+value*(face.reduce((s,v)=>s+at(v,k),0)/3-center[k]),0);
   assert.ok(outward>.065,"native face normal points out of the canopy");
   if(i%12===0)assert.ok(n[1]<-.65,"base faces downward");
   if(i%12===9)assert.ok(n[1]>.65,"upper tier faces upward");
  }
 }
});

test("native noon plaza canopy stays inside both clip depth conventions at every wind phase",t=>{
 const material=new pc.StandardMaterial();
 installFoliageSway(material);
 const glsl=material.getShaderChunks(pc.SHADERLANGUAGE_GLSL).get("litUserMainEndVS")!,
   wgsl=material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).get("litUserMainEndVS")!;
 assert.ok(glsl.includes("gl_Position += matrix_viewProjection * vec4(sway, 0.0);"));
 assert.ok(wgsl.includes("output.position = output.position + uniform.matrix_viewProjection * vec4f(sway, 0.0);"));
 assert.ok(glsl.includes("if (vertex_leafSway > 0.001)"));
 assert.ok(wgsl.includes("if (input.vertex_leafSway > 0.001)"));
 const lean=material.getParameter("leafSwayLean")?.data as Float32Array;
 assert.ok(Math.abs(lean[0]*M-.11)<1e-7&&lean[1]===0&&Math.abs(lean[2]*M-.05)<1e-7);
 assert.ok(Math.hypot(...lean)*M*1.45<.176,"physically bounded tip; cadence and planted weights unchanged");
 material.destroy();

 // Exact source position and ground from the rejected EVPC noon witness.
 // Its final capture turns north after recording the approach yaw. Only
 // clip depth is tested here; screen coverage/lighting still need EVPC.
 const eye={x:-45266.19888540217,z:14764.210059557683,y:16.55065430404167+INSPECTION_BODY.eyeHeightM};
 const frame=new LocalRenderFrame(eye.x,eye.z), transform=frame.patchTransform(tile);
 const angle=transform.yawDegrees*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
 const pitch=-7*Math.PI/180,near=INSPECTION_LENS.nearM/M,far=90/M;
 const depth=(y:number,z:number)=>y*Math.sin(pitch)-z*Math.cos(pitch);
 const packet=buildTile(tile,{fpsFoliage:true});
 convertTileGeometryToEnu(tile,packet);
 const {positions,leafSway}=packet.closeDetail!;
 const vertices=Array.from(leafSway!, (weight,v)=>{
  const x=positions[3*v],y=positions[3*v+1],z=positions[3*v+2];
  return {weight,x,z,d:depth(y-eye.y/M,transform.z-sin*x+cos*z)};
 }).filter(v=>v.weight>0);
 assert.equal(vertices.length,132);
 for(const wg of [false,true]){
  const k=(far+(wg?0:near))/(far-near), bias=(wg?1:2)*far*near/(far-near);
  const depthInside=(z:number,w:number)=>w>=near-1e-9&&z>= (wg?0:-w)&&z<=w;
  let clippedSideAndTop=0, recovered=0;
  for(let step=0;step<64;step++){
   const phase=2*Math.PI*step/64;
   let oldTopLost=0,oldSideEntered=0;
   for(const {d,weight,x,z} of vertices){
    const gust=Math.sin(phase+x*.11+z*.17)+.45*Math.sin(phase*1.7-z*.23);
    const oldD=depth(0,.05*weight*gust), newD=depth(0,lean[2]*weight*gust);
    const old=depthInside(k*(d+oldD)-bias,d);
    const fixed=depthInside(k*(d+newD)-bias,d+newD);
    assert(fixed,"complete homogeneous delta must keep these physically in-range vertices inside clip depth");
    if(weight>=.69&&!old){oldTopLost++;recovered++;}
    if(weight<.40&&old)oldSideEntered++;
   }
   if(oldSideEntered>0)clippedSideAndTop=Math.max(clippedSideAndTop,oldTopLost);
  }
  assert.ok(recovered>100&&clippedSideAndTop>40,"the old shader reproduces a clipped upper crown with some lower shoulder surviving");
  t.diagnostic(JSON.stringify({backend:wg?"WebGPU":"WebGL2",legacyPeakHighClipped:clippedSideAndTop,legacyHighClipSamples:recovered,fixedDepthClipSamples:0}));
 }
});
