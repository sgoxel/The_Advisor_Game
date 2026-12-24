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
      const result=await new Promise<{kind:Kind;models:string[];rails:number;timber:number}>((resolve,reject)=>{
        w.once("error",reject);
        w.once("message",resolve);
        w.once("exit",code=>{if(code!==0)reject(Error("native test worker exit "+code));});
      });
      assert.equal(result.kind,kind);assert.deepEqual(result.models,cases[kind].models);
      if(kind==="mine"){assert.ok(result.rails>=2);assert.equal(result.timber,6);}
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

  const tileFrame=cavePortalFrame(mouth,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2));assert.ok(tileFrame);
  const keepouts=caveNativeDressingKeepouts(kind,data,tileFrame.local,{halfWidth:Math.min(mouth.widthM*.5-.10,1.55),depth:3.6});
  assert.ok(keepouts);assert.equal(keepouts[0].kind,"portal");
  const rails=keepouts.filter(p=>p.kind==="rail");
  if(kind==="mine"){assert.equal(rails.length,data.inspectionRailTreads?.length);assert.ok(rails.every(p=>p.z1<0));}
  assert.equal(caveNativeDressingKeepouts("sunken-stair",data,tileFrame.local,{halfWidth:1.5,depth:3.6}),undefined);
  assert.equal(caveNativeDressingKeepouts(kind,{...data,inspectionRailTreads:[[1,5]]},tileFrame.local,{halfWidth:1.5,depth:3.6}),undefined);
  const input:UndergroundDressingInput={seed:site.seed,kind,mouth:foot,
    native:{kind:"installed-underground-section",interiorId:mouth.interiorId,sectionId:room.id,
      outsideSurfaceKey:tile.key,serial:15,ground:section.localGround},
    keepouts:{interiorId:mouth.interiorId,sectionId:room.id,serial:15,complete:true,rects:native.rects}};
  const raw=planUndergroundThemedDressing(input);
  if(mine){
    const rack=raw.find(p=>p.model===MOSS_GRADE_RACK.model);assert.ok(rack);
    let contacts=0;
    const fit=fitMossGradeRack(room.id,(x,z)=>{contacts++;return section.localGround(x,z,mouth.interiorId);});
    assert.ok(fit);assert.equal(contacts,25);assert.ok(Math.abs(fit.grade-.18)<1e-8);
    assert.equal(rack.x,MOSS_GRADE_RACK.x);assert.equal(rack.z,MOSS_GRADE_RACK.z);
    assert.equal(rack.floorYM,fit.floorYM);assert.equal(rack.yaw,0);
    const radius=Math.hypot(MOSS_GRADE_RACK.widthM/2+.08,MOSS_GRADE_RACK.depthM/2+.08);
    const rim=Math.hypot(rack.x-room.point[0],rack.z-room.point[1]);
    // WORK's incoming straight haul link ends at the chamber centre.
    assert.ok(rim-radius-2.85/2>=.55);
    assert.ok(room.radiusM-.12-rim-radius>=.12);
    assert.ok(native.rects.every(q=>rack.x+radius<=q.x0-.65||rack.x-radius>=q.x1+.65||
      rack.z+radius<=q.z0-.65||rack.z-radius>=q.z1+.65));
    const ordinary=prepared.dressing(site.seed,section,{...commit,fixtures:{...commit.fixtures,rects:[
      {kind:"light",x0:rack.x-.02,z0:rack.z-.02,x1:rack.x+.02,z1:rack.z+.02},
    ]}});
    assert.ok(!ordinary.some(p=>p.model===MOSS_GRADE_RACK.model));
    assert.deepEqual(ordinary.map(r=>r.model),["mine-tailings","mine-tailings","mine-tailings"]);
    assert.deepEqual(ordinary[0],rows[0],"the original /1 pile remains");
    const cart=raw.find(p=>p.model===MOSS_CHOCKED_CART.model);
    assert.ok(cart&&cart.yaw===0);
    assert.ok(raw.some(p=>p.anchorKey===room.id+"/dressing-rim-v1/1")&&
      !raw.some(p=>p.anchorKey===room.id+"/dressing-rim-v1/7"),"only the secondary pile was replaced");
    assert.equal(raw.length,3,"the existing zone cap includes the new prop");
    assert.equal(cart.x,room.point[0]+.60*room.radiusM);
    assert.equal(cart.z,room.point[1]+.50*room.radiusM);
    const {wheels,chocks}=compactMineCartSupports(),r=MOSS_CHOCKED_CART;
    const cr=Math.hypot(r.widthM*.5+.08,r.depthM*.5+.08),d=Math.hypot(cart.x,cart.z-room.point[1]);
    assert.ok(d-cr>2.85/2+.65&&d+cr<room.radiusM-.12,"both unmodified native aisle/rim envelopes hold");
    const worldCart=rows.find(p=>p.id===cart.id);assert.ok(worldCart);
    assert.equal(worldCart.yaw,-mouth.yawRad,"the installed instance retains yaw-only rotation");
    // Reproduce the actual shared instance transform independently of the
    // portal's toSource helper, including its local-ENU yaw correction.
    const point=frame.sourceToRender(worldCart.x,worldCart.z,worldCart.y+r.heightM*.5),u=sourceUnitsPerMetreAt(worldCart.z),
      ahead=frame.sourceToRender(worldCart.x+Math.sin(worldCart.yaw)*u.x,worldCart.z+Math.cos(worldCart.yaw)*u.z,worldCart.y);
    const yaw=Math.atan2(ahead.x-point.x,ahead.z-point.z),c=Math.cos(yaw),s=Math.sin(yaw);
    // Verify both art palettes at the actual runtime anchor and both axes of
    // all four wheel treads, as well as all bottom corners of both chocks.
    for(const variant of [0,1]){
      const g=themedArtGeometry({family:"natural",kind:r.model,variant})!;
      assert.ok(g.triangles<=350);
      for(let i=0;i<g.positions.length;i+=3){
        const [x,y,z]=g.positions.slice(i,i+3),floor=section.localGround(cart.x+x*r.widthM,cart.z+z*r.depthM,mouth.interiorId);
        assert.ok(floor?.owner===room.id&&cart.floorYM+(y+.5)*r.heightM>=floor.heightM-.000001,
          "no cart or chock vertex penetrates the actual floor");
      }
      for(const [x,y,z] of [...wheels,...chocks]){
        assert.ok(g.positions.some((v,i)=>i%3===0&&Math.abs(v*r.widthM-x)<1e-8&&
          Math.abs((g.positions[i+1]+.5)*r.heightM-(y+r.grade*r.depthM*.5))<1e-8&&Math.abs(g.positions[i+2]*r.depthM-z)<1e-8),
          "the measured support belongs to an actual emitted vertex");
        const expected=worldCart.y+r.grade*r.depthM*.5+y,
          floor=section.contact.ground(point.x*SCALE+x*c+z*s,point.z*SCALE-x*s+z*c,mouth.interiorId,expected+.04);
        assert.ok(floor&&Math.abs(floor.heightM-expected)<.0001,"native floor touches the yaw-only instance wheel/chock");
      }
    }
    // Adjacent real grade still carries the stock rack and two original piles
    // when the new cart's space/support becomes unavailable.
    const lightAtCart={kind:"light" as const,x0:cart.x-.015,x1:cart.x+.015,z0:cart.z-.015,z1:cart.z+.015};
    const stockOnly=prepared.dressing(site.seed,section,{...commit,fixtures:{...commit.fixtures,rects:[lightAtCart]}});
    assert.deepEqual(stockOnly.map(p=>p.model),["mine-tailings","mine-tailings",MOSS_GRADE_RACK.model]);
    assert.equal(stockOnly[0].id,rows[0].id);assert.equal(stockOnly[2].id,rows[2].id);
    assert.equal(stockOnly[1].id,ordinary[1].id);
    const [wx,,wz]=wheels[0];
    const supportLost={...input,native:{...input.native,ground(x:number,z:number,id:string){
      return Math.hypot(x-cart.x-wx,z-cart.z-wz)<.001?undefined:section.localGround(x,z,id);
    }}};
    assert.deepEqual(planUndergroundThemedDressing(supportLost).map(p=>p.id),stockOnly.map(p=>p.id));
    assert.ok(!planUndergroundThemedDressing({...input,seed:"ADVISOR-0126-KERRAN"}).some(p=>p.model===r.model));
    // A nearby section from the very same installed native packet cannot
    // acquire the cart, even with the same serial and correct owner.
    const prior=mine.tunnelSections[2],priorSection=prepared.section(nearbyCaveSections(plan,prior));assert.ok(priorSection);
    assert.deepEqual(prepared.dressing(site.seed,priorSection,{...commit,sectionId:prior,loadedSectionKey:priorSection.loadedSectionKey}),[]);
    const stock=buildMineShell(mine,ids)!;
    assert.deepEqual(native.timber,readStockMineTimber(stock));
    assert.equal(readStockMineTimber({...stock}),undefined);
    assert.equal(native.timber.length,stock.braces.length*3);
    assert.ok(native.timber.every(box=>ids.includes(box.sectionId)));
    // The exact final six-quad beam vertices, not reconstructed plan dimensions.
    const vertices=stock.geometry.positions,beamFloats=24*3,start=vertices.length-native.timber.length*beamFloats;
    for(const [i,box] of native.timber.entries()){
      const beam=vertices.slice(start+i*beamFloats,start+(i+1)*beamFloats);
      for(const [axis,lo,hi] of [[0,box.x0,box.x1],[1,box.y0,box.y1],[2,box.z0,box.z1]]){
        const coords=beam.filter((_,j)=>j%3===axis);assert.equal(Math.min(...coords),lo);assert.equal(Math.max(...coords),hi);
      }
    }
    const clone=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,mouth,plan,frame,kind,
      (_plan,loaded)=>{const built=buildMineShell(mine,loaded);return built?{...built}:undefined;});
    assert.ok(clone);const custom=clone.section(ids);assert.ok(custom);
    assert.equal(custom.nativeFixtures,undefined);assert.deepEqual(clone.dressing(site.seed,custom,commit),[]);
    // A real installed frame in the previously clear rim invalidates its
    // old placement even though the seed's canonical mine plan is unchanged.
    const p=raw[0];assert.ok(p&&Math.abs(p.x)>.2);
    const bracedMine={...mine,braces:[...mine.braces,{...mine.braces[0],id:"installed-work-brace",
      section:room.id,z:p.z,clearHalfWidthM:Math.abs(p.x)-.095}]};
    const revised=prepareCaveMouthPacket(tile,data,natural.replaced?natural.surfaceVertices:0,mouth,plan,frame,kind,
      (_plan,loaded)=>buildMineShell(bracedMine,loaded));
    assert.ok(revised);const revisedSection=revised.section(ids);assert.ok(revisedSection);
    assert.equal(revisedSection.nativeFixtures?.timber.length,native.timber.length+3);
    assert.ok(!revised.dressing(site.seed,revisedSection,commit).some(q=>q.id===p.id));
  }else assert.equal(native.timber.length,0);
  for(const p of rows){
    const q=raw.find(source=>source.id===p.id);assert.ok(q);
    assert.deepEqual({x:p.x,z:p.z},prepared.movement.toSource(q.x,q.z));
    assert.equal(p.y,mouth.thresholdHeightM+q.floorYM);assert.equal(p.yaw,q.yaw-mouth.yawRad);
    // The rack's art datum is its measured *downhill* edge, not its x/z
    // centre. Ordinary floor-mounted models still use the centre point.
    const depth=q.model===MOSS_GRADE_RACK.model?MOSS_GRADE_RACK.depthM:
      q.model===MOSS_CHOCKED_CART.model?MOSS_CHOCKED_CART.depthM:0;
    const datum=depth?prepared.movement.toSource(q.x,q.z+depth/2):p;
    const e=frame.sourceToRender(datum.x,datum.z);
    const actual=section.contact.ground(e.x*SCALE,e.z*SCALE,mouth.interiorId,p.y+.02);
    // The canonical x/z round trip goes through a nonlinear ENU projection,
    // so compare the authoritative floor with an explicit sub-mm tolerance.
    assert.ok(actual&&Math.abs(actual.heightM-p.y)<.0001);
  }
  const [x,z]=room.point,before=section.localGround(x,z,mouth.interiorId);
  assert.deepEqual(prepared.dressing(site.seed,section,{...commit,fixtures:{...commit.fixtures,rects:[
    {kind:"light",x0:x-room.radiusM,z0:z-room.radiusM,x1:x+room.radiusM,z1:z+room.radiusM},
  ]}}),[]);
  assert.deepEqual(section.localGround(x,z,mouth.interiorId),before);
  parentPort!.postMessage({kind,models:rows.map(p=>p.model).sort(),rails:rails.length,timber:native.timber.length});
}
