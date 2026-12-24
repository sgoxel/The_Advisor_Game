import assert from "node:assert/strict";
import test from "node:test";
import {pilotBorderWatchtowerSource,PILOT_BORDER_CROSSING,towerLocalToSource} from "../src/border-watchtower-source.ts";
import {towerFloorSlice,towerFloorWindow,buildTowerFloorMesh,towerWalkContact} from "../src/fortification-tower-floor.ts";
import {transportNetwork} from "../src/transport-network.ts";
import {finalSurfaceAt,featuresFor} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {countryAtPosition} from "../src/geography.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {stepInspection,INSPECTION_BODY,type InspectionPose} from "../src/inspection-locomotion.ts";

test("native border road owner supports one exact 7m verge source without replacing the crossing",()=>{
 const p=pilotBorderWatchtowerSource();assert(p);assert.equal(p,pilotBorderWatchtowerSource());
 const c=transportNetwork.borderCrossings.find(c=>c.code===PILOT_BORDER_CROSSING)!;
 const e=transportNetwork.roadEdges.find(e=>e.code===c.roadCode)!;
 assert.equal(e.borderCrossingCode,c.code);assert.equal(p.roadCode,e.code);
 assert.equal(finalSurfaceAt(c.x,c.z).groundMaterialOwnerId,e.code);
 assert.equal(e.widthM,8);assert.equal(p.minRoadClearanceM,2);
 const owner=inspectionTile(p.centre.x,p.centre.z)!;
 assert.equal(owner.key,p.nativeOwner);
 assert.equal(p.status,"native-border-verge-source-not-installed");
 assert.ok(p.maximumFootprintReliefM<.02);
 assert.equal(p.storeys,2);
 let samples=0;
 for(let z=-3.5;z<=3.5;z+=.5)for(let x=-3.5;x<=3.5;x+=.5){
  const q=towerLocalToSource(p,x,z),s=finalSurfaceAt(q.x,q.z);
  assert.equal(inspectionTile(q.x,q.z)?.key,p.nativeOwner);
  assert.equal(countryAtPosition(sourceToLonLat(q.x,q.z))?.code,p.countryCode);
  assert.ok(s.walkable&&s.water.kind==="none"&&s.reservedUse===null&&s.groundMaterial!=="Road");
  assert.ok(Math.abs(p.foundationYM-s.groundHeight)<.04);samples++;
 }
 assert.equal(samples,225);
 assert.equal(p.roadApproach.length,14);
 assert.equal(finalSurfaceAt(p.roadApproach[0].x,p.roadApproach[0].z).groundMaterialOwnerId,e.code);
 assert.deepEqual({x:p.roadApproach.at(-1)!.x,z:p.roadApproach.at(-1)!.z},p.entrance);
 assert.ok(!featuresFor(owner).some(f=>f.code===p.id),"candidate not active world feature");
 assert.equal(pilotBorderWatchtowerSource("wrong-crossing"),undefined);
 console.log({id:p.id,nativeOwner:p.nativeOwner,storeys:p.storeys,samples,approach:p.roadApproach.length});
});

test("lazy tower slices have physical slab apertures, stairs, guarded observation windows and bounded five-floor possible structure",()=>{
 const native=pilotBorderWatchtowerSource()!,p={...native,storeys:5}; // structural maximum control, not a real five-floor native source
 assert.deepEqual(towerFloorWindow(p,2).map(s=>s.level),[1,2,3]);
 assert.equal(towerFloorSlice({...p,storeys:6},0),undefined);
 assert.equal(towerFloorSlice(p,5),undefined);
 let total=0;
 for(let l=0;l<p.storeys;l++){
  const s=towerFloorSlice(p,l)!;assert(s);
  const m=buildTowerFloorMesh(s);
  assert.ok(m.geometry.indices.length/3<800);
  total+=m.geometry.indices.length/3;
  for(const [start,end] of m.supports)for(let i=start;i<end;i++){
   const v=m.geometry.indices[i]*3;assert.equal(m.geometry.normals[v+1],1);
  }
  if(l>0){
   const aperture=s.stairOpening!;assert(aperture);
   const [a,b,c,d]=aperture;
   for(const [x,z,X,Z] of s.floorPanels)assert.ok(!(x<c&&X>a&&z<d&&Z>b),"slab spans stair opening");
   assert.ok(s.boxes.some(b=>b.role==="rail"));
  }
  if(s.stair){
   assert.ok(s.stair.riseM<=.19&&s.stair.clearWidthM>=1.2&&s.stair.treadM>=.28);
   assert.equal(s.stair.toLevel,l+1);
   assert.equal(s.stair.steps.length,15);
  }else assert.equal(l,4);
 }
 const top=towerFloorSlice(p,4)!;
 assert.equal(top.role,"observation");assert.equal(top.windows.length,4);
 for(const a of top.windows){
  assert.ok(a.lowM>=top.yM+1.10&&a.highM>top.yM+INSPECTION_BODY.eyeHeightM);
  // The same physical solid rectangles leave a real eye-height sight ray
  // through each of the four thick external wall planes.
  const point={x:a.side==="left"?-3.3:a.side==="right"?3.3:0,z:a.side==="front"?-3.3:a.side==="rear"?3.3:0,y:top.yM+1.68};
  assert.ok(!top.boxes.some(b=>b.role==="wall"&&b.bounds.minX<point.x&&b.bounds.maxX>point.x&&b.bounds.minZ<point.z&&b.bounds.maxZ>point.z&&b.bounds.minY<point.y&&b.bounds.maxY>point.y));
 }
 assert.ok(top.boxes.some(b=>b.role==="roof"&&!b.support));
 console.log({fiveFloorControlTriangles:total,maxLoadedFloors:3});
});

test("actual native two-storey tower plan has ordinary FPS stair ascent, return and rail/wall collision using emitted solid volumes",()=>{
 const p=pilotBorderWatchtowerSource()!,s=towerFloorWindow(p,0),world=towerWalkContact(s),x=s[0].stair!.xM;
 const keys={forward:true,back:false,left:false,right:false};
 let pose:InspectionPose={feet:{x,z:-2.6,y:0},yaw:Math.PI,pitch:0,verticalMps:0,grounded:true};
 for(let i=0;i<80;i++)pose=stepInspection(pose,keys,.025,world);
 assert.ok(Math.abs(pose.feet.y-3)<1e-9&&pose.feet.z>2.5);
 // No upper-floor shaft, wall or rail can be passed as a missing collider.
 assert.equal(world.clear({x:.85,z:0,y:3},{x:2,z:0,y:3},INSPECTION_BODY),false);
 assert.equal(world.clear({x:0,z:2.5,y:3},{x:0,z:3.8,y:3},INSPECTION_BODY),false);
 pose={...pose,yaw:0};
 for(let i=0;i<90;i++)pose=stepInspection(pose,keys,.025,world);
 assert.ok(Math.abs(pose.feet.y)<1e-9&&pose.feet.z<-2.5);
 // Entrance opening is physical, side wall remains solid.
 assert.equal(world.clear({x:-1.45,z:-3.65,y:0},{x:-1.45,z:-2.85,y:0},INSPECTION_BODY),true);
 assert.equal(world.clear({x:0,z:-3.65,y:0},{x:0,z:-2.85,y:0},INSPECTION_BODY),false);
 console.log({ascentM:3,returned:pose.feet,meshTriangles:s.map(t=>buildTowerFloorMesh(t).geometry.indices.length/3)});
});
