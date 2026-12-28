import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
import type {Geometry} from "../src/geometry-core.ts";
import type {CaveDressingCommit} from "../src/cave-dressing-runtime-source.ts";
import type {UndergroundDressingInput} from "../src/underground-themed-dressing.ts";

type Kind="cave"|"mine";
const cases={
  cave:{x:-38502.90381362124,z:11674.334526029348,id:"ADVISOR-0126-KERRAN/COUNTRYSIDE/-151/45/0/ENTRANCE",
    seed:"ADVISOR-0126-KERRAN",section:"HALL",models:["cave-flowstone","cave-scree","cave-scree"]},
  mine:{x:-48508.49072508867,z:11652.718504769502,id:"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-190/45/0/ENTRANCE",
    seed:"ADVISOR-0126-ALDERWICK",section:"WORK",models:["mine-handcart-grade18","mine-tailings","mine-tool-rack-grade18"]},
} as const;
const empty=():Geometry=>({positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});

if(isMainThread){
  for(const kind of ["cave","mine"] as const){
    test("installed "+kind+" packet exposes exact loaded floor and only live section dressing",async t=>{
      // Each actual seed resolves at module startup, as in a game tab.
      const w=new Worker(new URL(import.meta.url),{workerData:kind});
      const result=await new Promise<{kind:Kind;ids:string[]}>((resolve,reject)=>{
        w.once("error",reject);w.once("message",resolve);w.once("exit",code=>{if(code!==0)reject(Error("native test worker exit "+code));});
      });
      assert.equal(result.kind,kind);assert.ok(result.ids.length>0);
      t.diagnostic(JSON.stringify(result));
    });
  }
}else{
  const kind=workerData as Kind,site=cases[kind];
  (globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=site.seed;
  const [
    {buildTile},{rebuildNaturalSurface},{refineTileSurfacePresentation},{appendWildernessGeometry},
    {convertTileGeometryToEnu,LocalRenderFrame},{inspectionTile},{caveMouthFootprint,cavePortalFrame,prepareCaveMouthPacket},
    {planCaveInterior,nearbyCaveSections},{planMineInterior},{buildMineShell,readStockMineTimber},
    {caveNativeDressingKeepouts},{CANONICAL_METRES_PER_SOURCE_UNIT:SCALE},{planUndergroundThemedDressing},
    {MOSS_GRADE_RACK,fitMossGradeRack},{MOSS_CHOCKED_CART,compactMineCartSupports},{themedArtGeometry},{sourceUnitsPerMetreAt},
  ]=await Promise.all([
    import("../src/geometry-core.ts"),import("../src/natural-surface-mesh.ts"),import("../src/surface-refinement.ts"),
    import("../src/wilderness-geometry.ts"),import("../src/render-frame.ts"),import("../src/inspection-view.ts"),
    import("../src/cave-runtime-packet.ts"),import("../src/cave-room-plan.ts"),import("../src/mine-route-plan.ts"),
    import("../src/mine-shell-geometry.ts"),import("../src/cave-dressing-runtime-source.ts"),import("../src/planet.ts"),
    import("../src/underground-themed-dressing.ts"),import("../src/mine-grade-rack.ts"),
    import("../src/mine-chocked-handcart.ts"),import("../src/themed-art-geometry.ts"),import("../src/physical-scale.ts"),
  ]);
  const tile=inspectionTile(site.x,site.z)!;assert.ok(tile);
  const frame=new LocalRenderFrame(site.x,site.z);
  const natural=rebuildNaturalSurface(tile,empty());
  let data=buildTile(tile,{skipBaseTerrain:natural.replaced});
  if(natural.replaced)data.terrain=natural.geometry;
  data=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);
  appendWildernessGeometry(tile,data);
  convertTileGeometryToEnu(tile,data);
  const mouth=(kind==="mine"?data.mineMouthReceipts:data.caveMouthReceipts)?.find(m=>m.interiorId===site.id);
  assert.ok(mouth,"exact finest emitted facade must exist");
  const foot=caveMouthFootprint(mouth), mine=kind==="mine"?planMineInterior(site.seed,foot):undefined;
  const plan=mine?.shell??planCaveInterior(site.seed,foot)!;
  const prepared=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,mouth,plan,frame,kind,
    mine?(_plan,ids)=>buildMineShell(mine,ids):undefined);
  assert.ok(prepared,"actual native packet erected");
  const room=plan.rooms.find(r=>r.id.endsWith("/"+site.section));assert.ok(room);
  const ids=nearbyCaveSections(plan,room.id),section=prepared.section(ids);assert.ok(section);
  assert.equal(section.localGround(room.point[0],room.point[1],mouth.interiorId)?.owner,room.id);
  assert.equal(section.localGround(room.point[0],room.point[1],"other-owner"),undefined);
  assert.equal(prepared.first.localGround(room.point[0],room.point[1],mouth.interiorId),undefined);
  assert.ok(prepared.first.localGround(0,.32,mouth.interiorId));
  const native=section.nativeFixtures;assert.ok(native);
  assert.equal(native.shell,kind==="mine"?"stock-mine":"stock-cave");
  assert.equal(native.stockLights,kind==="cave"?"kerran-baked":"none");
  assert.equal(native.rects.filter(r=>r.kind==="light").length,section.pilotTorches.length);
  assert.equal(prepared.first.nativeFixtures?.timber.length,kind==="mine"?12:0,
    "stock mine preloads both A/B timber stations; caves keep their original entry window");

  const commit:CaveDressingCommit={interiorId:mouth.interiorId,outsideSurfaceKey:tile.key,
    ownerSerial:92,displaySerial:92,collisionSerial:92,nativeSerial:15,
    sectionId:room.id,loadedSectionKey:section.loadedSectionKey,open:true,side:"underground",
    fixtures:{complete:true,nativeSerial:15,rects:[]}};
  const rows=prepared.dressing(site.seed,section,commit);
  assert.deepEqual(rows.map(p=>p.model).sort(),site.models);
  assert.deepEqual(prepared.dressing(site.seed,section,commit),rows);
  const reloaded=prepared.section([...ids].reverse());assert.ok(reloaded);
  assert.deepEqual(prepared.dressing(site.seed,reloaded,{...commit,nativeSerial:16,
    fixtures:{...commit.fixtures,nativeSerial:16}}),rows);
  assert.deepEqual(prepared.dressing(site.seed,prepared.first,commit),[]);
  assert.deepEqual(prepared.dressing(site.seed,{...section},commit),[]);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,side:"surface"}),[]);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,open:false}),[]);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,displaySerial:93}),[]);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,sectionId:"not-active"}),[]);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,fixtures:{...commit.fixtures,nativeSerial:16}}),[]);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,fixtures:{...commit.fixtures,complete:false}}),[]);

  const {MEDIEVAL_WORLD_PROP_RECIPES}=await import("../src/medieval-world-prop-recipes.ts");
  const source={id:kind+"/"+mouth.interiorId,serial:commit.nativeSerial,props:rows.map(r=>({id:r.id,art:{family:"natural" as const,kind:r.model,variant:r.variant},x:r.x,y:r.y+MEDIEVAL_WORLD_PROP_RECIPES[r.model].heightM/2,z:r.z,yaw:r.yaw,mineLightTier:r.mineLightTier}))};
  const idsSelected=new Set(source.props.map(p=>p.id));
  const feet=prepared.movement.project(room.point[0],room.point[1],section.localGround(room.point[0],room.point[1],mouth.interiorId)!.heightM);
  const view=prepared.local(feet);
  const patches=prepared.contactCues(site.seed,section,commit,source,idsSelected,view);
  assert.ok(patches.length>0,"actual native prop contact patch");
  for(const patch of patches){
    assert.equal(patch.indices.length,72);
    assert.ok(idsSelected.has(patch.id));
    assert.equal(patch.vertices[0].alpha,.26);assert.ok(patch.vertices.slice(1,9).every(p=>p.alpha===.20));assert.ok(patch.vertices.slice(9).every(p=>p.alpha===0));
  }
  assert.deepEqual(prepared.contactCues(site.seed,section,commit,source,new Set(),view),[]);
  assert.deepEqual(prepared.contactCues(site.seed,section,commit,source,idsSelected,view,idsSelected),[]);
  assert.deepEqual(prepared.contactCues(site.seed,{...section},commit,source,idsSelected,view),[]);
  assert.deepEqual(prepared.contactCues(site.seed,section,{...commit,open:false},source,idsSelected,view),[]);
  assert.deepEqual(prepared.contactCues(site.seed,section,commit,{...source,serial:999},idsSelected,view),[]);
  assert.deepEqual(prepared.contactCues(site.seed,section,commit,source,idsSelected,{...view,feetHeightM:view.feetHeightM+3}),[]);
  parentPort!.postMessage({kind,ids:patches.map(p=>p.id)});
}
