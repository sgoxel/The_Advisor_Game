import assert from "node:assert/strict";
import test from "node:test";
import {enclosedBakedSurfaceEnergy} from "../src/enclosed-light-tone.ts";
import {mineNativeSurfaceKinds,packedMineSurface,unpackMineSurface,mineSurfaceSeedPhase,MINE_SURFACE_KIND} from "../src/mine-surface-encoding.ts";
import {mineSurfaceChunks} from "../src/mine-surface-material.ts";
import {themedMineLightTier} from "../src/themed-world-scene.ts";
import {buildTile,type Geometry} from "../src/geometry-core.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {appendWildernessGeometry} from "../src/wilderness-geometry.ts";
import {convertTileGeometryToEnu,LocalRenderFrame} from "../src/render-frame.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {caveMouthFootprint,prepareCaveMouthPacket,rawMineRenderGeometry} from "../src/cave-runtime-packet.ts";
import {caveFloorAtDepth,nearbyCaveSections} from "../src/cave-room-plan.ts";
import {planMineInterior} from "../src/mine-route-plan.ts";
import {buildMineShell,readStockMineTimber} from "../src/mine-shell-geometry.ts";
import {SHALLOW_WATER_PAIL,SHALLOW_ORE_TUB} from "../src/mine-grade-rack.ts";
import {SHALLOW_MINE_LANTERN_ID as id,shallowMineLanternRoute,planShallowMineLanterns,bakeShallowMineLanterns,mineLanternGlow,mineWorkPropLightTier} from "../src/mine-lantern-pilot.ts";
const seed="ADVISOR-0126-ALDERWICK";
const x=-49486.180145587496,z=7858.221464643144,tile=inspectionTile(x,z);assert(tile);
const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
const natural=rebuildNaturalSurface(tile,empty);let data=buildTile(tile,{skipBaseTerrain:natural.replaced});if(natural.replaced)data.terrain=natural.geometry;
data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);appendWildernessGeometry(tile,data);convertTileGeometryToEnu(tile,data);
const mouth=data.mineMouthReceipts?.find(m=>m.interiorId===id);assert(mouth);const mine=planMineInterior(seed,caveMouthFootprint(mouth));assert(mine);assert.equal(mine.variant,"shallow-braced");
const packet=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,mouth,mine.shell,new LocalRenderFrame(x,z),"mine",(_p,ids)=>buildMineShell(mine,ids));assert(packet);
const route=shallowMineLanternRoute(mine.shell);assert(route);
const allIds=mine.shell.rooms.map(r=>r.id),allShell=buildMineShell(mine,allIds);assert(allShell);const allTimber=readStockMineTimber(allShell);assert(allTimber);assert.equal(allTimber.length,18);
const g=(x:number,z:number)=>allShell.ground(x,z,id),lanterns=planShallowMineLanterns(mine.shell,allIds,allTimber,g,[],allShell.loadedNativeWall);assert(lanterns);assert.equal(lanterns.length,6);
const entryLamp=lanterns.find(l=>l.id.endsWith("entry-wall")),workLamp=lanterns.find(l=>l.id.endsWith("work-wall"));assert(entryLamp&&workLamp);
test("exact shallow mine authentic stock posts, route endpoints and stable streamed lamps",()=>{
 assert(workLamp.wallCell&&entryLamp.wallCell);assert.equal(allShell.loadedNativeWall(...workLamp.wallCell),workLamp.owner);assert.equal(workLamp.facingX,-1);assert.equal(allShell.loadedNativeWall(...entryLamp.wallCell),entryLamp.owner);assert.equal(entryLamp.facingX,1);assert(entryLamp.keepout.x1 < -1.55);
 assert(Math.max(...route.gaps)<=6);
 for(const l of lanterns.filter(l=>l.mount)){assert(l.mount);assert.equal(l.mount.frameId,l.frameId);assert.equal(l.mount.kind,"left-post");assert.equal(g(l.head[0],l.head[2])?.owner,l.owner);assert(l.keepout.x0<l.mount.x1&&l.keepout.x1<=-1.11&&1.24-l.keepout.x1>=2.35);assert(l.keepout.z0>=l.mount.z0&&l.keepout.z1<=l.mount.z1);assert(l.center[1]-.11>=l.mount.y0&&l.center[1]+.11<=l.mount.y1);}
 for(const room of mine.shell.rooms){const ids=nearbyCaveSections(mine.shell,room.id),section=packet.section(ids);assert(section?.hasMineLanternMaterial&&section.nativeFixtures);assert.equal(rawMineRenderGeometry(section),undefined);const wanted=lanterns.filter(l=>ids.includes(l.owner));assert.deepEqual(section.mineLanterns.map(l=>l.id),wanted.map(l=>l.id));assert.equal(section.nativeFixtures.stockLights,wanted.length?"mine-baked":"none");assert.equal(section.nativeFixtures.rects.filter(r=>r.kind==="light").length,wanted.length);const stock=buildMineShell(mine,ids);assert(stock);assert.equal(section.geometry.indices.length-stock.geometry.indices.length,80*3*wanted.length);assert.deepEqual(section.mineLanterns,packet.section([...ids].reverse())?.mineLanterns);}
});
test("baked emission is bounded, never through unloaded cells, exterior or stock beam; exact material mesh and finite normals",()=>{
 const bake=bakeShallowMineLanterns(allShell.geometry,lanterns,(x,z)=>!!g(x,z),allTimber,allShell.supports);assert.equal((bake.indices.length-allShell.geometry.indices.length)/3,480);assert(bake.normals.every(Number.isFinite));
 for(let i=allShell.geometry.normals.length;i<bake.normals.length;i+=3)assert(Math.abs(Math.hypot(bake.normals[i],bake.normals[i+1],bake.normals[i+2])-1)<1e-5);
 for(let i=0;i<allShell.geometry.positions.length;i+=3)if(allShell.geometry.positions[i+2]<=0)assert.equal(unpackMineSurface(bake.colors[i/3*4+3]).emission,0);
 const l=lanterns.find(l=>l.mount)!,floor=[0,caveFloorAtDepth(l.head[2]),l.head[2]] as const;assert(mineLanternGlow(floor,[0,1,0],l,(x,z)=>!!g(x,z),allTimber)>0);
 assert.equal(mineLanternGlow(floor,[0,1,0],l,()=>false,allTimber),0);
 const block={...l.mount,x0:-.8,x1:-.5,y0:-2,y1:2,z0:l.head[2]-.2,z1:l.head[2]+.2};assert.equal(mineLanternGlow(floor,[0,1,0],l,(x,z)=>!!g(x,z),[...allTimber,block]),0);
 const workFloor=[0,caveFloorAtDepth(22.6),22.6] as const;assert(mineLanternGlow(workFloor,[0,1,0],workLamp,(x,z)=>!!g(x,z),allTimber)>.09);
 const entryFloor=[0,caveFloorAtDepth(.8),.8] as const;
 const entryGlow=mineLanternGlow(entryFloor,[0,1,0],entryLamp,(x,z)=>!!g(x,z),allTimber);
 assert(entryGlow>.035, "entry glow="+entryGlow);
 assert.equal(mineLanternGlow([0,0,-.1],[0,1,0],entryLamp,()=>true,allTimber),0);
 const amberCount=Array.from(bake.colors.slice(allShell.geometry.colors.length)).filter((v,i)=>i%4===3&&v===packedMineSurface(MINE_SURFACE_KIND.fixture,210/255)).length;assert.equal(amberCount,36*lanterns.length);
});
test("unrecognized, missing, foreign or occupied post fails closed; exact work props preserved",()=>{
 assert.equal(planShallowMineLanterns(mine.shell,allIds,allTimber.filter(q=>q.frameId!==lanterns[3].frameId),g,[],allShell.loadedNativeWall),undefined);
 assert.equal(planShallowMineLanterns(mine.shell,allIds,allTimber,()=>undefined,[],allShell.loadedNativeWall),undefined);
 assert.equal(planShallowMineLanterns(mine.shell,allIds,allTimber,g,[{...lanterns[0].keepout,kind:"rail"}],allShell.loadedNativeWall),undefined);
 assert.equal(shallowMineLanternRoute({...mine.shell,interiorId:id+"-other"}),undefined);assert.equal(planShallowMineLanterns(mine.shell,allIds,allTimber,g,[],()=>undefined),undefined);
 const ids=nearbyCaveSections(mine.shell,mine.workChamber),section=packet.section(ids);assert(section?.nativeFixtures);
 const stamp={interiorId:id,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:5,sectionId:mine.workChamber,loadedSectionKey:section.loadedSectionKey,open:true,side:"underground" as const,fixtures:{complete:true,nativeSerial:5,rects:[]}};
 const props=packet.dressing(seed,section,stamp);assert.deepEqual(props.map(r=>r.model),[SHALLOW_ORE_TUB.model,SHALLOW_WATER_PAIL.model]);assert(props.every(r=>Number.isInteger(r.mineLightTier)&&r.mineLightTier!>=1&&r.mineLightTier!<=4),JSON.stringify(props));
 assert.deepEqual(packet.dressing(seed,{...section},stamp),[]);
});
test("work prop tier requires exact certified owner, current fixture and actual ray",()=>{
 const work=mine.workChamber,row={id:"local",anchorKey:"fixture",interiorId:id,sectionId:work,theme:"mine-worked" as const,model:SHALLOW_WATER_PAIL.model,variant:0,x:SHALLOW_WATER_PAIL.x,z:SHALLOW_WATER_PAIL.z,floorYM:caveFloorAtDepth(SHALLOW_WATER_PAIL.z),yaw:0};
 const level=mineWorkPropLightTier(row,lanterns,g,allTimber);assert(level&&level<=4);
 assert.equal(mineWorkPropLightTier({...row,interiorId:id+"-other"},lanterns,g,allTimber),undefined);
 assert.equal(mineWorkPropLightTier({...row,x:row.x+.5},lanterns,g,allTimber),undefined);
 assert.equal(mineWorkPropLightTier(row,lanterns.filter(l=>l!==workLamp),g,allTimber),undefined);
 assert.equal(mineWorkPropLightTier(row,lanterns,()=>undefined,allTimber),undefined);
 const block={...allTimber[0],x0:1.2,x1:1.9,z0:22,z1:26,y0:-6,y1:0};assert.equal(mineWorkPropLightTier(row,lanterns,g,[...allTimber,block]),undefined);
});

test("only eligible natural mine art consumes four bounded tier values, exterior art ignores it",()=>{
 const row={id:"actual",art:{family:"natural" as const,kind:SHALLOW_WATER_PAIL.model,variant:0},x:0,y:0,z:0,yaw:0};
 for(let i=1;i<=4;i++)assert.equal(themedMineLightTier({...row,mineLightTier:i}),i);
 for(const mineLightTier of [undefined,NaN,0,5,.5])assert.equal(themedMineLightTier({...row,mineLightTier}),0);
 assert.equal(themedMineLightTier({...row,art:{family:"medieval",kind:"barrel",variant:0},mineLightTier:3}),0);
});

test("mine surface tags reuse existing vertex alpha and preserve native contact, RGB and baked energy",()=>{
 const base=allShell.geometry,tags=mineNativeSurfaceKinds(base,allShell.supports,allTimber.length);assert(tags);
 assert(tags.includes(MINE_SURFACE_KIND.earth)&&tags.includes(MINE_SURFACE_KIND.stone)&&tags.includes(MINE_SURFACE_KIND.timber));
 const bake=bakeShallowMineLanterns(base,lanterns,(x,z)=>!!g(x,z),allTimber,allShell.supports);
 assert.deepEqual(bake.positions.slice(0,base.positions.length),base.positions);assert.deepEqual(bake.normals.slice(0,base.normals.length),base.normals);assert.deepEqual(bake.indices.slice(0,base.indices.length),base.indices);assert.equal(bake.uvs,base.uvs);
 for(let i=0;i<tags.length;i++){
  const a=i*4,xyz=i*3,d=unpackMineSurface(bake.colors[a+3]);assert.equal(d.kind,tags[i]);assert.deepEqual(bake.colors.slice(a,a+3),base.colors.slice(a,a+3));
  const pt=[base.positions[xyz],base.positions[xyz+1],base.positions[xyz+2]] as const,n=[base.normals[xyz],base.normals[xyz+1],base.normals[xyz+2]] as const;
  const expected=enclosedBakedSurfaceEnergy(165/255*Math.max(0,...lanterns.map(l=>mineLanternGlow(pt,n,l,(x,z)=>!!g(x,z),allTimber))));assert(Math.abs(d.emission-expected)<=.5/63+1e-9);
 }
 for(let i=base.colors.length+3;i<bake.colors.length;i+=4)assert.equal(unpackMineSurface(bake.colors[i]).kind,MINE_SURFACE_KIND.fixture);
 const phase=mineSurfaceSeedPhase(id);assert.deepEqual(phase,mineSurfaceSeedPhase(id));assert.notDeepEqual(phase,mineSurfaceSeedPhase(id+"-other"));assert(phase.every(Number.isFinite));
 for(const lang of [false,true]){
  const c=mineSurfaceChunks(lang);
  assert(c.main.includes("mineStoneOrigin")&&c.main.includes("mineStonePhase")&&c.main.includes("mineEnergy")&&c.main.includes("smoothstep(.036,.19,fp)")&&c.main.includes(lang?"dpdx":"dFdx"));
  assert(c.emission.includes("mineEnergy*sdMul")); // selfsame reflectance in diffuse and baked emission
  assert(c.main.includes("(1.0-fixture)")&&c.main.includes("sdGrad"));
 }
});
