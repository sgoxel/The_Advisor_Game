import assert from "node:assert/strict";
import test from "node:test";
const seed=process.env.AD_WINDOW_VIEW_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {WORLD_SEED,featuresFor,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildTile}=await import("../src/geometry.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {retainResidenceLeaf}=await import("../src/residence-detail-leaf.ts");
const {lonLatToSource,sourceToLonLat}=await import("../src/planet.ts");
const {climateSampleAt}=await import("../src/climate.ts");
const {LazySimulation}=await import("../src/simulation.ts");
const {interiorWindowViewOwner,outwardWindowSpill}=await import("../src/residence-window-view.ts");
const {occupiedWindowGeometry,occupiedWindowTileKey,occupiedWindowCircuitGate,isNightSecond,litBuildingCodes}=await import("../src/night-lighting.ts");
const {FantasyClock,tickAtLocalTime}=await import("../src/clock.ts");

test(seed+" exact native open residence suppresses only aperture faces from interior; restores outward on exit",t=>{
 assert.equal(WORLD_SEED,seed);
 const k=seed==="ADVISOR-0126-KERRAN",site=k?
  {x:-30818.430299504722,z:14953.6824095376,suffix:"/RESIDENCE/1",name:"Millwell House",lon:-42.322866,lat:-20.535678}:
  {x:-48952.17709455094,z:11609.851539971281,suffix:"/RESIDENCE/67",name:"Pineley House",lon:-67.225342,lat:-15.943433};
 const tile=inspectionTile(site.x,site.z)!;
 const feature=featuresFor(tile).find(f=>f.kind==="residence"&&f.code.endsWith(site.suffix)&&Math.hypot(f.x-site.x,f.z-site.z)<.001);
 assert(feature?.ownerId,JSON.stringify(site));assert.equal(feature.name,site.name);
 // Same native tile feature renderer, no unrelated base terrain generation.
 const data=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=data.residenceInteriorSources?.find(s=>s.interiorId===feature.code);
 const building=data.nightGlowByBuilding?.find(b=>b.code===feature.code);
 assert(source?.hasWindowOpenings&&source.closedLeafDetailRange&&building?.interiorGeometry&&data.residenceGlass?.indices.length);
 const leaf=retainResidenceLeaf(data.detail,source.closedLeafDetailRange);assert(leaf);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId!);assert(identity&&sim.residenceCameraAccess(source.ownerId!,source).ok);
 const packet=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035,
  preparePhysicsProps:true,nativeExterior:{tile,sourceId:source.interiorId,serial:7,geometry:leaf},requireNativeExterior:true,
  layoutFacts:{identity,zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone}});
 assert(packet);
 const point=lonLatToSource(site.lon*Math.PI/180,site.lat*Math.PI/180),local=packet.placement.fromWorld({...point,y:packet.floor.floorY+1.68});
 const owner={id:source.interiorId,key:tile.key,serial:7},frame={},opened={...owner,frame};
 const room=packet.shell.floors[0].panels[0],ceiling=packet.shell.ceiling.yM;
 const inside=interiorWindowViewOwner(owner,opened,frame,local,room,ceiling);assert.equal(inside,owner,JSON.stringify({local,room,ceiling}));
 for(const o of [undefined,{...opened,serial:8},{...opened,key:"neighbor"},{...opened,id:owner.id+"/neighbor"},{...opened,frame:{}}]){
  assert.equal(interiorWindowViewOwner(owner,o,frame,local,room,ceiling),undefined);
 }
 const exterior=packet.placement.fromWorld(packet.placement.toWorld(0,-.6,1.68));
 assert.equal(interiorWindowViewOwner(owner,opened,frame,exterior,room,ceiling),undefined);
 assert.equal(interiorWindowViewOwner(owner,opened,frame,{...local,aboveFloorM:ceiling+.5},room,ceiling),undefined);
 const g=building.interiorGeometry,stock=Uint32Array.from(g.indices),glass=Uint32Array.from(data.residenceGlass.indices);
 const outward=outwardWindowSpill(g);assert.notEqual(outward,g,"actual emitted aperture geometry must classify");
 assert.equal(outward.positions,g.positions);assert.equal(outward.normals,g.normals);assert.equal(outward.colors,g.colors);
 assert.equal(outward.indices.length,stock.length*.75);
 const kept=new Set<number>();
 for(let j=0;j<outward.indices.length;j+=3)kept.add(outward.indices[j]);
 let removed=0;
 for(let j=0;j<stock.length;j+=3){
  const v=stock[j]*3,vertical=Math.abs(g.normals[v+1])<1e-6;
  assert.equal(kept.has(stock[j]),!vertical,"preserve every exterior wedge and omit only exact upright fan");
  if(vertical)removed++;
 }
 assert(removed>=4);assert.deepEqual(g.indices,stock);assert.deepEqual(data.residenceGlass.indices,glass);
 // An actual resident in the ownership simulation, not a fabricated occupant.
 const at=(date:string,second:number)=>{
  const clock=new FantasyClock(),day=Math.floor(Date.parse(date)/86400000)-Math.floor(clock.origin/86400000);
  return tickAtLocalTime(day,second,sourceToLonLat(site.x,site.z).lon);
 };
 const second=k?20*3600+4*60:22*3600+54*60;
 const tick=at(k?"0126-12-27T00:00:00Z":"0129-09-16T00:00:00Z",second);
 const occupant=sim.projectedResidentByCode(identity.code,tick);
 const lit=litBuildingCodes(occupant?[occupant]:[],[building],true,()=>occupant);
 assert(lit.has(owner.id),JSON.stringify({occupant:occupant&&{indoors:occupant.indoors,route:occupant.route},tick}));
 assert.equal(occupiedWindowGeometry(building,lit),building.geometry,"ungenerated fallback unchanged");
 assert.equal(occupiedWindowGeometry(building,lit,owner.id),g,"outside retains exact emitted aperture glow");
 assert.equal(occupiedWindowGeometry(building,lit,owner.id,inside.id),outward);
 assert.equal(occupiedWindowGeometry(building,lit,owner.id,"neighbor"),g);
 assert.equal(occupiedWindowGeometry(building,lit,"neighbor",inside.id),building.geometry);
 assert.equal(occupiedWindowGeometry(building,new Set(),owner.id,inside.id),undefined);
 const other={...building,code:owner.id+"/neighbor"},both=new Set([...lit,other.code]);
 assert.equal(occupiedWindowGeometry(other,both,owner.id,inside.id),other.geometry);
 assert.equal(occupiedWindowTileKey([other],both,owner.id,inside.id),occupiedWindowTileKey([other],both,owner.id));
 assert.notEqual(occupiedWindowTileKey([building],lit,owner.id,inside.id),occupiedWindowTileKey([building],lit,owner.id));
 assert.equal(occupiedWindowTileKey([building],lit,owner.id,"neighbor"),occupiedWindowTileKey([building],lit,owner.id));
 assert.equal(occupiedWindowGeometry(building,occupiedWindowCircuitGate(lit,owner.id,false,true),owner.id,inside.id),undefined);
 assert.equal(occupiedWindowGeometry(building,occupiedWindowCircuitGate(lit,owner.id,false,false),owner.id,inside.id),outward,"day circuit gate unchanged; renderer daylight fade remains authoritative");
 assert.equal(isNightSecond(second),!k,"Millwell reported dusk is not yet manual night gate");
 t.diagnostic(JSON.stringify({owner:owner.id,name:identity.name,tile:tile.key,local,room,stockTriangles:stock.length/3,outwardTriangles:outward.indices.length/3,removed,glassTriangles:glass.length/3}));
});
