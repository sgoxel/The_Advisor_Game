import assert from "node:assert/strict";
import {CAVE_CELL_M} from "../src/cave-shell-mesh.ts";
import {FUNGAL_ART_RECIPES} from "../src/fungal-prop-art.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import type {ThemedWorldProp} from "../src/themed-world-scene.ts";
import type {CaveMouthReceipt} from "../src/cave-mouth-approach.ts";
import type {UndergroundDressingNativeSection} from "../src/underground-themed-dressing.ts";
export function assertCaveBracketNative(p:ThemedWorldProp,all:readonly ThemedWorldProp[],leaf:CaveMouthReceipt,
 localGround:UndergroundDressingNativeSection["ground"],localWall:(i:number,j:number,di:number,dj:number)=>string|undefined){
 assert.equal(p.art.kind,"cave-bracket-fungus");
 const at=p.id.lastIndexOf("/fungal-wall-v1/");assert(at>0);
 const [owner,room]=JSON.parse(p.id.slice(0,at));assert.equal(owner,leaf.interiorId);
 const same=all.filter(q=>q.id.startsWith(JSON.stringify([owner,room])+"/fungal-wall-v1/"));
 assert.equal(same.length,2);assert.equal(same.filter(q=>q.art.kind==="climbing-vine").length,1);
 const [i,j,di,dj]=p.id.slice(at+"/fungal-wall-v1/".length).split("/").map(Number);
 assert.equal(localWall(i,j,di,dj),room);assert.equal(Math.abs(di)+Math.abs(dj),1);
 const m=sourceUnitsPerMetreAt(leaf.sourceZ),cs=Math.cos(leaf.yawRad),sn=Math.sin(leaf.yawRad);
 const e=(p.x-leaf.sourceX)/m.x,f=(p.z-leaf.sourceZ)/m.z;
 const x=e*cs+f*sn,z=-e*sn+f*cs;const yaw=p.yaw+leaf.yawRad;
 const wx=(i+.5+di*.5)*CAVE_CELL_M,wz=(j+.5+dj*.5)*CAVE_CELL_M;
 const scale=p.scale??1,heightScale=p.heightScale??1,dim=FUNGAL_ART_RECIPES["cave-bracket-fungus"].sizeM;
 const gap=(x-wx)*-di+(z-wz)*-dj-dim[2]*scale*.5;
 assert(gap>=.002&&gap<=.01,"back plane fits actual wall gap");
 const f0=localGround(x,z,owner);assert.equal(f0?.owner,room);
 for(const a of [-dim[0]*scale/2,dim[0]*scale/2])for(const b of [-dim[2]*scale/2,dim[2]*scale/2]){
  const xx=x+a*Math.cos(yaw)+b*Math.sin(yaw),zz=z-a*Math.sin(yaw)+b*Math.cos(yaw);
  const sample=localGround(xx,zz,owner);assert.equal(sample?.owner,room);
  assert(sample!.slope<=.30&&Math.abs(sample!.heightM-f0!.heightM)<=.16);
  assert(Math.hypot(xx-(wx-di*.025),zz-(wz-dj*.025))<=.30);
 }
 const oldHeight=FUNGAL_ART_RECIPES["climbing-vine"].sizeM[1]*scale*heightScale;
 assert(Math.abs(p.y-leaf.thresholdHeightM-oldHeight*.5-f0!.heightM-.08)<.081);
 assert.equal(themedArtGeometry(p.art)?.triangles,120);
}
