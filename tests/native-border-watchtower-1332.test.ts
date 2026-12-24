import assert from "node:assert/strict";
import test from "node:test";
import {pilotBorderWatchtowerSource,towerLocalToSource} from "../src/border-watchtower-source.ts";
import {appendNativeBorderTower,borderTowerOwnsPoint,borderTowerDoorApproach,type BorderTowerPacketReceipt} from "../src/border-watchtower-runtime.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {buildTile,type Geometry} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {appendCriticalSiteGeometry} from "../src/site-geometry.ts";
import {LocalRenderFrame,convertTileGeometryToEnu} from "../src/render-frame.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "../src/planet.ts";
import {finalSurfaceAt,type Tile} from "../src/world.ts";
import {vegetationForTile} from "../src/vegetation.ts";
import {forestCoverForTile} from "../src/forest-cover.ts";
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});

test("actual border tower normal worker packet installs one owner and native current-index FPS ascent/return",()=>{
 const p=pilotBorderWatchtowerSource();assert(p);
 const tile=inspectionTile(p.centre.x,p.centre.z)!;assert.equal(tile.key,p.nativeOwner);
 const haloByKey=new Map(inspectionHalo(tile)!.map(t=>[t.key,t]));
 for(const q of p.roadApproach)for(const t of inspectionHalo(inspectionTile(q.x,q.z)!)??[])haloByKey.set(t.key,t);
 const halo=[...haloByKey.values()];assert.ok(halo.length>=9&&halo.length<=18);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),
  loaded=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>();
 let receipt:BorderTowerPacketReceipt|undefined;
 const dist=(q:{x:number;z:number})=>Math.hypot((q.x-p.centre.x)/p.unitsX,(q.z-p.centre.z)/p.unitsZ);
 for(const t of halo){
  const n=rebuildNaturalSurface(t,empty());let data=buildTile(t,{skipBaseTerrain:n.replaced});
  if(n.replaced)data.terrain=n.geometry;data=refineTileSurfacePresentation(t,data,n.replaced,n.waterBoundary4);
  appendCriticalSiteGeometry(t,data);appendWildernessGeometry(t,data);
  const count=data.structures.indices.length;
  appendNativeBorderTower(t,data);appendNativeBorderTower(t,data);
  if(t.key===tile.key){
   assert.equal(data.structures.indices.length-count,(552+576)*3);
   assert.equal(data.inspectionBorderTower?.id,p.id);receipt=data.inspectionBorderTower;
   assert.ok(data.inspectionTowerTops?.length);
  }else{assert.equal(data.structures.indices.length,count);assert.equal(data.inspectionBorderTower,undefined);}
  // Same native feature sources used by normal worker are clear of the owner.
  for(const f of vegetationForTile(t).features)assert.ok(dist(f)>10);
  for(const f of forestCoverForTile(t).patches)assert.ok(dist(f)-f.radiusM>5);
  convertTileGeometryToEnu(t,data);
  const stored=captureInspectionTileSource(n.replaced?n.surfaceVertices:0,data);assert(stored,t.key);
  const index=buildInspectionNativeIndex(...stored.layerArgs);assert(index,t.key);loaded.set(t.key,index);
 }
 assert(receipt);
 let current=true;
 const world=createInspectionNativeWorld({frame,tileAtSource:q=>inspectionTile(q.x,q.z),
  index:t=>current?loaded.get(t.key):undefined,neighbourhood:inspectionHalo,
  stackedStructure:q=>current&&receipt&&(borderTowerOwnsPoint(receipt,q.x,q.z)||borderTowerDoorApproach(receipt,q.x,q.z))?{owner:receipt.id,tileKey:receipt.nativeOwner,foundationYM:receipt.foundationYM,inside:borderTowerOwnsPoint(receipt,q.x,q.z)}:undefined,
  classifySupport:q=>{const f=finalSurfaceAt(q.x,q.z);return f.walkable&&f.water.kind==="none"?{kind:"dry"}:undefined;}});
 const render=(x:number,z:number)=>{const q=towerLocalToSource(p,x,z),v=frame.sourceToRender(q.x,q.z);return {x:v.x*SCALE,z:v.z*SCALE};};
 const road=p.roadApproach[0],r=frame.sourceToRender(road.x,road.z),rp={x:r.x*SCALE,z:r.z*SCALE};
 const roadGround=world.ground(rp.x,rp.z,.26,road.y+.30);assert(roadGround?.walkable);
 const walkTo=(pose:InspectionPose,target:{x:number;z:number})=>{
  for(let i=0;i<240;i++){
   const dx=target.x-pose.feet.x,dz=target.z-pose.feet.z,dist=Math.hypot(dx,dz);
   if(dist<.045)break;
   pose=stepInspection({...pose,yaw:Math.atan2(dx,-dz)},
    {forward:true,back:false,left:false,right:false,analog:{forward:Math.min(1,dist/.08)}},.025,world);
  }
  return pose;
 };
 let entry:InspectionPose={feet:{...rp,y:roadGround.heightM},yaw:0,pitch:0,verticalMps:0,grounded:true};
 const innerDoor=render(-1.45,-2.75);
 entry=walkTo(entry,innerDoor);
 console.log("entry",entry.feet,"target",innerDoor);
 assert.ok(Math.hypot(entry.feet.x-innerDoor.x,entry.feet.z-innerDoor.z)<.12,"ordinary road-to-door entry blocked");
 const start=render(2,-2.6),end=render(2,2.7),y=p.foundationYM,
  ground=world.ground(start.x,start.z,.26,y+.03);
 assert.ok(ground?.walkable);assert.ok(Math.abs(ground.heightM-y)<.025);
 let pose=walkTo(entry,start);assert.ok(Math.hypot(pose.feet.x-start.x,pose.feet.z-start.z)<.12);
 pose={...pose,yaw:Math.atan2(end.x-start.x,start.z-end.z)};
 const keys={forward:true,back:false,left:false,right:false};
 for(let i=0;i<80;i++)pose=stepInspection(pose,keys,.025,world);
 console.log("up",pose.feet,"target",end,"y",y);
 assert.ok(Math.abs(pose.feet.y-y-3)<.05);assert.ok(Math.hypot(pose.feet.x-end.x,pose.feet.z-end.z)<.25);
 const upper=pose.feet;pose={...pose,yaw:pose.yaw+Math.PI};
 for(let i=0;i<90;i++)pose=stepInspection(pose,keys,.025,world);
 console.log("down",pose.feet,"target",start);
 assert.ok(Math.abs(pose.feet.y-y)<.05);assert.ok(Math.hypot(pose.feet.x-start.x,pose.feet.z-start.z)<.35);
 pose=walkTo(pose,innerDoor);pose=walkTo(pose,rp);
 assert.ok(Math.hypot(pose.feet.x-rp.x,pose.feet.z-rp.z)<.12,"ordinary return to original road failed");
 const a=render(.8,0),b=render(2,0);
 assert.equal(world.clear({...a,y:y+3},{...b,y:y+3},INSPECTION_BODY),false);
 current=false;assert.equal(world.ground(upper.x,upper.z,.26,upper.y+.02),undefined);
});
