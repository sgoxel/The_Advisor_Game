import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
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
});
