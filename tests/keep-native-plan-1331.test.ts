import assert from "node:assert/strict";
import test from "node:test";
import {featuresFor,finalSurfaceAt,WORLD_SEED} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt} from "../src/inspection-entry-target.ts";
import {buildPropForTest} from "../src/geometry.ts";
import {residenceFootSupport} from "../src/residence-foot-support.ts";
import {KEEP_PILOT,planNativeKeepInterior,keepInteriorCandidateMesh,keepFloorContent,type KeepBox} from "../src/keep-native-plan.ts";
const inside=(b:KeepBox,x:number,y:number,z:number)=>x>b[0]+1e-5&&x<b[3]-1e-5&&y>b[1]+1e-5&&y<b[4]-1e-5&&z>b[2]+1e-5&&z<b[5]-1e-5;
test("actual existing Reedwell Hall keep has one certified three-floor stone candidate, no invented owner",t=>{
 const tile=inspectionTile(-48956.78519395507,11609.20859091165)!;assert.equal(tile.key,KEEP_PILOT.tile);
 const matches=featuresFor(tile).filter(f=>f.kind==="keep"&&f.code===KEEP_PILOT.id);assert.equal(matches.length,1);const f=matches[0];assert.equal(f.name,"Reedwell Hall");
 const stock=buildPropForTest(f,2);assert.equal(stock.structures.indices.length/3,40);assert.equal(stock.residenceGlass.indices.length,0);assert.equal(inspectionEntryPlanAt({x:f.x,z:f.z}).kind,"door","exact keep may prepare its real native portal; permission remains separate");
 const p=planNativeKeepInterior(WORLD_SEED,tile,f)!;assert(p);assert.equal(p.storeys,3);assert.equal(p.shell.floors.length,3);assert.equal(p.wallThicknessM,.45);assert.equal(p.windows.length,24);assert.equal(p.glass.length,24);
 assert(!planNativeKeepInterior("foreign",tile,f));assert(!planNativeKeepInterior(WORLD_SEED,{...tile,key:"wrong"},f));assert(!planNativeKeepInterior(WORLD_SEED,tile,{...f,code:"fake"}));assert(!planNativeKeepInterior(WORLD_SEED,tile,f,6));assert(!planNativeKeepInterior(WORLD_SEED,tile,f,5),"five stories do not fit actual 10 m height; never squash occupants");
 for(const [a,b] of [[0,-.2],[0,.2],[0,4],[0,10],[-6,11],[6,11]]){const w=p.toWorld(a,b,0),s=finalSurfaceAt(w.x,w.z);assert(s.walkable&&s.water.kind==="none");assert(Math.abs(s.groundHeight-f.y)<.012);}
 const m=keepInteriorCandidateMesh(p)!;assert(m&&m.geometry.indices.length/3<=1400);assert(m.geometry.positions.every(Number.isFinite));assert(m.geometry.normals.every(Number.isFinite));
 const solid=[...p.walls,...p.turrets];const center=(p.door.left+p.door.right)/2;
 assert(!solid.some(b=>inside(b,center,1.1,.2)));assert(solid.some(b=>inside(b,3.8,1.1,.2)),"solid adjacent stone wall");
 for(const [j,g] of p.glass.entries()){const x=(g[0]+g[3])/2,y=(g[1]+g[4])/2,z=(g[2]+g[5])/2;assert(!solid.some(b=>inside(b,x,y,z)),"window aperture travels through actual thick stone");assert(inside(g,x,y,z));assert.equal(p.windows[j].storey,Math.floor(y/(10/3)));}
 for(const flight of p.shell.stairs){const [l,n,r,F]=flight.opening,x=(l+r)/2;let prior=p.shell.floors[flight.fromLevel].yM;
  for(const step of flight.steps){const z=(step.tread[1]+step.tread[3])/2;assert.equal(residenceFootSupport(p.shell,x,z,{minYM:step.yM-.001,maxYM:step.yM+.001}),step.yM);assert(step.yM-prior<=.19+1e-8);assert(!solid.some(b=>inside(b,x,step.yM+1,z)));prior=step.yM;}
  assert.equal(residenceFootSupport(p.shell,x,(n+F)/2,{minYM:p.shell.floors[flight.toLevel].yM-.001,maxYM:p.shell.floors[flight.toLevel].yM+.001}),undefined,"real slab opening over stairs");
  assert.equal(residenceFootSupport(p.shell,x,F+.5,{minYM:p.shell.floors[flight.toLevel].yM-.001,maxYM:p.shell.floors[flight.toLevel].yM+.001}),p.shell.floors[flight.toLevel].yM);
 }
 assert.equal(keepFloorContent(p,{acrossM:0,inwardM:-.1,aboveFloorM:0},true),undefined);assert.equal(keepFloorContent(p,{acrossM:0,inwardM:2,aboveFloorM:0},false),undefined);
 for(const floor of p.shell.floors){const content=keepFloorContent(p,{acrossM:0,inwardM:2,aboveFloorM:floor.yM},true)!;assert(content&&content.floor===floor.level&&content.props.length===3&&content.lights.length===4);assert.equal(new Set([...content.props,...content.lights].map(q=>q.id)).size,7);
  for(let x=-6.8;x<=6.8;x+=.4)for(let z=.6;z<=12.4;z+=.4){if(z<3.2&&Math.abs(x)>4.3)continue;assert(Math.min(...content.lights.map(q=>Math.hypot(q.x-x,q.z-z)))<10);}
 }
 t.diagnostic(JSON.stringify({nativeOwner:p.owner,tile:p.tileKey,name:f.name,centre:p.position,door:p.toWorld(center,0,0),nativeStockTriangles:stock.structures.indices.length/3,candidateTriangles:m.geometry.indices.length/3,floors:p.shell.floors.map(f=>f.yM),steps:p.shell.stairs.map(s=>s.steps.length),windowCount:p.windows.length,perFloorLightAnchors:4,perFloorProps:3}));
});
