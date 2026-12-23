import assert from "node:assert/strict";
import test from "node:test";
test("Kerran native grounded main route has six live wall torch stations and no collateral fixture",async()=>{
  const seed="ADVISOR-0126-KERRAN",interiorId=seed+"/COUNTRYSIDE/-151/45/0/ENTRANCE";
  globalThis.__ADVISOR_SEED__=seed;
  const imp=n=>import(new URL("../src/"+n,import.meta.url));
  const [{buildCaveShell},{buildTile},{rebuildNaturalSurface},{refineTileSurfacePresentation},{appendWildernessGeometry},
   {convertTileGeometryToEnu,LocalRenderFrame},{inspectionTile},{caveMouthFootprint,cavePortalFrame,prepareCaveMouthPacket},
   {planCaveInterior,nearbyCaveSections},{inspectionCollision},{INSPECTION_BODY}]=await Promise.all([
   "cave-shell-mesh.ts","geometry-core.ts","natural-surface-mesh.ts","surface-refinement.ts","wilderness-geometry.ts",
   "render-frame.ts","inspection-view.ts","cave-runtime-packet.ts","cave-room-plan.ts",
   "inspection-contact.ts","inspection-locomotion.ts"].map(imp));
  const {CANONICAL_METRES_PER_SOURCE_UNIT:SCALE}=await imp("planet.ts");
  const {planUndergroundThemedDressing}=await imp("underground-themed-dressing.ts");
  const p={x:-38502.90381362124,z:11674.334526029348},tile=inspectionTile(p.x,p.z),frame=new LocalRenderFrame(p.x,p.z);
  assert(tile);
  const empty={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
  const native=rebuildNaturalSurface(tile,empty);
  let data=buildTile(tile,{skipBaseTerrain:native.replaced});
  if(native.replaced)data.terrain=native.geometry;
  data=refineTileSurfacePresentation(tile,data,native.replaced,native.waterBoundary4);
  appendWildernessGeometry(tile,data);
  convertTileGeometryToEnu(tile,data);
  const mouth=data.caveMouthReceipts?.find(x=>x.interiorId===interiorId);
  assert(mouth,"actual native cave mouth receipt exists");
  const meshFrame=cavePortalFrame(mouth,new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2));
  assert(meshFrame);
  const plan=planCaveInterior(seed,caveMouthFootprint(mouth));
  assert(plan?.shape==="branched-hall");
  const packet=prepareCaveMouthPacket(tile,data,native.replaced?native.surfaceVertices:0,mouth,plan,frame);
  assert(packet,"real stock terrain cut + cave packet ready");
  const short=id=>id.split("/").at(-1);
  const wanted=["MOUTH","A","B","C","HALL","POCKET-B"];
  const rooms=wanted.map(k=>plan.rooms.find(r=>short(r.id)===k));
  assert(rooms.every(Boolean));assert.equal(rooms[3].role,"junction");
  const seenFixtures=new Map(),built=new Map(),placed=new Map(),crossed=new Set();
  const section=id=>{
   if(!built.has(id)){
    const s=packet.section(nearbyCaveSections(plan,id));assert(s?.nativeFixtures);
    assert.equal(s.nativeFixtures.shell,"stock-cave");
    assert.equal(s.nativeFixtures.stockLights,s.pilotTorches.length?"kerran-baked":"none");
    assert.equal(s.nativeFixtures.rects.filter(r=>r.kind==="light").length,s.pilotTorches.length);
    const commit={interiorId,outsideSurfaceKey:tile.key,ownerSerial:1,displaySerial:1,collisionSerial:1,nativeSerial:1,
      sectionId:id,loadedSectionKey:s.loadedSectionKey,open:true,side:"underground",fixtures:{complete:true,nativeSerial:1,rects:[]}};
    const stock=planUndergroundThemedDressing({seed,kind:"cave",mouth:caveMouthFootprint(mouth),
      native:{kind:"installed-underground-section",interiorId,sectionId:id,outsideSurfaceKey:tile.key,serial:1,ground:s.localGround},
      keepouts:{interiorId,sectionId:id,serial:1,complete:true,rects:s.nativeFixtures.rects.filter(r=>r.kind!=="light")}});
    assert.deepEqual(packet.dressing(seed,s,commit).map(q=>[q.id,q.x,q.z,q.y,q.yaw,q.model,q.variant]),
      stock.map(q=>{
        const p=packet.movement.toSource(q.x,q.z);
        return [q.id,p.x,p.z,mouth.thresholdHeightM+q.floorYM,q.yaw-mouth.yawRad,q.model,q.variant];
      }),"preserve existing dressing ownership, art and pose");
    const raw=buildCaveShell(plan,s.loadedSectionIds);
    assert(raw);
    assert.equal(s.geometry.indices.length-raw.geometry.indices.length,90*s.pilotTorches.length);
    assert.deepEqual(s.geometry.indices.slice(0,raw.geometry.indices.length),raw.geometry.indices);
    for(let i=raw.geometry.positions.length;i<s.geometry.positions.length;i+=3){
     const q=meshFrame.local(s.geometry.positions[i]*SCALE,s.geometry.positions[i+2]*SCALE);
     for(const edge of plan.links){
      const a=plan.rooms.find(r=>r.id===edge.from).point,b=plan.rooms.find(r=>r.id===edge.to).point;
      const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((q.acrossM-a[0])*dx+(q.inwardM-a[1])*dz)/(dx*dx+dz*dz)));
      assert(Math.hypot(q.acrossM-a[0]-t*dx,q.inwardM-a[1]-t*dz)>INSPECTION_BODY.radiusM+.08,"every decorative mesh vertex clears all native routes");
     }
    }
    const used=new Set();
    for(const lamp of s.pilotTorches){
     assert(!used.has(lamp.id));used.add(lamp.id);
     assert.notEqual(short(lamp.owner),"POCKET-A");
     assert.equal(raw.loadedNativeWall(...lamp.cell),lamp.owner);
     const [hx,hy,hz]=lamp.head,[wx,wy,wz]=lamp.wall,[ix,iz]=lamp.inward;
     assert.equal(raw.ground(hx,hz,interiorId)?.owner,lamp.owner);
     assert.equal(raw.ground(wx-.015*ix,wz-.015*iz,interiorId),undefined);
     assert.equal(raw.ground(wx+.015*ix,wz+.015*iz,interiorId)?.owner,lamp.owner);
     assert(hy-raw.ground(hx,hz,interiorId).heightM<1.80);
     const host=packet.movement.project(wx+.006*ix,wz+.006*iz,wy);
     assert(s.contact.solids({minX:host.x-.023,maxX:host.x+.023,minY:host.y-.023,maxY:host.y+.023,
      minZ:host.z-.023,maxZ:host.z+.023},interiorId).length>0,"real rendered host wall also validated as native stock contact");
     if(placed.has(lamp.id))assert.deepEqual(placed.get(lamp.id),lamp);
    }
    for(let k=3;k<raw.geometry.colors.length;k+=4)
     if(s.geometry.colors[k]>0){
      const i=((k-3)/4)*3,[x,_,z]=raw.geometry.positions.slice(i,i+3);
      assert(z>=3.6,"near-side surface is unlit");
      assert.notEqual(short(raw.ground(x+.03,z+.03,interiorId)?.owner??""),"POCKET-A");
     }
    assert(s.geometry.colors.slice(3,raw.geometry.colors.length).some((a,i)=>i%4===0&&a>0),"baked alpha emission on shell");

    const solids=inspectionCollision({supports:()=>undefined,solids:bounds=>s.contact.solids(bounds,interiorId)});
    seenFixtures.set(id,{loaded:s.loadedSectionIds.map(short),stockLights:s.nativeFixtures.stockLights,
     lightRows:s.nativeFixtures.rects.filter(r=>r.kind==="light").length});
    built.set(id,{s,solids});
   }
   return built.get(id);
  };
  let live=rooms[0].id,prior,cumulative=0,totalSamples=0,clearCount=0,worstActive=0;
  const links=[],changes=[];
  for(const [n,start] of rooms.slice(0,-1).entries()){
   const end=rooms[n+1],link=plan.links.find(l=>l.from===start.id&&l.to===end.id);assert(link);
   const steps=Math.ceil(Math.hypot(...end.point.map((v,k)=>v-start.point[k]))/.10);
   let arc=0;const supportOwners=new Set();let samples=0;
   for(let i=0;i<=steps;i++){
    const t=i/steps,[x,z,y]=start.point.map((v,k)=>v+(end.point[k]-v)*t);
    const projected=packet.movement.project(x,z,y);
    const check=section(live);
    const old=check.s.localGround(x,z,interiorId);
    assert(old&&Math.abs(old.heightM-y)<1e-8,"exact old active-section ground at "+[x,z,y]);
    assert(check.s.contact.ground(projected.x,projected.z,interiorId,projected.y+.03)?.walkable);
    const near=plan.rooms.filter(r=>check.s.loadedSectionIds.includes(r.id)).map(r=>({id:r.id,d:Math.hypot(x-r.point[0],z-r.point[1])}))
     .sort((a,b)=>a.d-b.d||String(a.id).localeCompare(b.id));
    const current=near.find(a=>a.id===live);
    if(near[0]?.id!==live&&near[0]?.d+.60<current.d){
     const candidate=section(near[0].id);
     if(candidate.s.contact.ground(projected.x,projected.z,interiorId,projected.y+.03)){
      changes.push({from:short(live),to:short(near[0].id),local:[x,z,y]});
      live=near[0].id;
     }
    }
    const now=section(live),floor=now.s.localGround(x,z,interiorId);
    assert(floor&&Math.abs(floor.heightM-y)<1e-8);
    supportOwners.add(short(floor.owner));samples++;
    if(prior&&i>0){
     assert.equal(check.solids.clear(prior,projected,INSPECTION_BODY),true,"physical shell blocks route");
     clearCount++;
     arc+=Math.hypot(projected.x-prior.x,projected.z-prior.z,projected.y-prior.y);
    }

    const station=cumulative+arc;
    assert(now.s.pilotTorches.length>0);
    worstActive=Math.max(worstActive,Math.min(...now.s.pilotTorches.map(q=>Math.abs(q.stationM-station))));
    for(const lamp of now.s.pilotTorches){
     if(Math.abs(lamp.stationM-station)<.11)crossed.add(lamp.id);
     placed.set(lamp.id,lamp);
    }
    prior=projected;

   }
   cumulative+=arc;totalSamples+=samples;
   links.push({id:short(link.id),from:short(start.id),to:short(end.id),widthM:link.widthM,grade:link.grade,
    fromXZY:start.point,toXZY:end.point,walkableSupportOwners:[...supportOwners],arcM:arc,cumulativeM:cumulative,samples});
  }
  assert.equal(live,rooms.at(-1).id);
  const endpoint=section(live).s.localGround(...rooms.at(-1).point.slice(0,2),interiorId);
  assert(endpoint?.owner===rooms.at(-1).id);

  const fixtures=[...placed.values()].sort((a,b)=>a.stationM-b.stationM);
  const stations=[0,...fixtures.map(f=>f.stationM),cumulative],maxGap=Math.max(...stations.slice(1).map((v,i)=>v-stations[i]));
  assert.equal(fixtures.length,6);assert.equal(crossed.size,6);
  assert(maxGap<10,`native fixture gap ${maxGap}m`);assert(worstActive<=5.5,`loaded fixture distance ${worstActive}m`);
  assert(Math.abs(cumulative-44.764091452382374)<1e-6);
  const other=plan.rooms.find(r=>short(r.id)==="POCKET-A");assert(other);
  assert(!section(other.id).s.pilotTorches.some(q=>q.owner===other.id));
  // Stale section lists / unknown shell factories are not granted pilot art.
  const rejected=prepareCaveMouthPacket(tile,data,native.replaced?native.surfaceVertices:0,mouth,plan,frame,"cave",
   (p,ids)=>buildCaveShell(p,ids));
  assert(rejected);assert.equal(rejected.first.pilotTorches.length,0);
  assert.equal(rejected.first.hasBakedTorchMaterial,false);
  assert.deepEqual(rejected.terrain,packet.terrain);
  assert.deepEqual(rejected.structures,packet.structures);
  assert.equal(packet.section([...packet.initial,packet.initial[0]]).pilotTorches.length,0);
  assert.deepEqual(rejected.first.contact.solids({minX:-100,maxX:100,minZ:-100,maxZ:100,minY:-100,maxY:100},interiorId),
    packet.first.contact.solids({minX:-100,maxX:100,minZ:-100,maxZ:100,minY:-100,maxY:100},interiorId));
  console.log(JSON.stringify({nativeOwner:tile.key,links:links.map(q=>q.id),samples:totalSamples,clearCount,
   routeArc:cumulative,stations,maxGap,worstActive,fixtureTriangles:fixtures.length*30,
   genuinelyMounted:crossed.size,changes,fixtureSnapshots:[...seenFixtures].map(([id,q])=>[short(id),q.lightRows])}));
});
