import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {readFileSync} from "node:fs";
import {enclosedAmbient,enclosedSunIntensity,enclosedPendantTone,enclosedBakedSurfaceEnergy,ROOM_BOUNCE_EDGE,ROOM_BOUNCE_NEAR} from "../src/enclosed-light-tone.ts";
const fixtures=[
 {seed:"ADVISOR-0126-ALDERWICK",site:[832,32,1],home:[-48950.52588382628,11610.113644480449],homeSuffix:"/RESIDENCE/50",castle:[-46849.97681009974,14122.004262357414],castleName:"Lakewell Hall"},
 {seed:"ADVISOR-0126-KERRAN",site:[895,55,2],home:[-30821.691708870847,14960.368702168036],homeSuffix:"/RESIDENCE/56",castle:[-41095.43418933238,15684.01326951478],castleName:"Ald Keep"},
] as const;
type Fixture=typeof fixtures[number];
if(isMainThread){
 test("source energy and scene policy are bounded, zero-preserving and exterior identical",()=>{
  for(const ambient of [[.4,.46,.41],[.24,.28,.4]] as const)for(const exposure of [.48,1]){
   assert.deepEqual(enclosedAmbient(false,ambient,exposure),ambient.map(v=>v*exposure));assert.deepEqual(enclosedAmbient(true,ambient,exposure),[.13,.14,.17]);
   assert.equal(enclosedSunIntensity(false,.9),.9);assert.equal(enclosedSunIntensity(true,.9),0);
  }
  assert(enclosedBakedSurfaceEnergy(.7)>.8);assert.equal(enclosedBakedSurfaceEnergy(0),0);assert.equal(enclosedBakedSurfaceEnergy(NaN),0);assert.equal(enclosedBakedSurfaceEnergy(1),1);
  for(let i=0;i<100;i++)assert(enclosedBakedSurfaceEnergy(i/100)<=enclosedBakedSurfaceEnergy((i+1)/100));
  assert(Math.abs(enclosedPendantTone(2.6,50).intensity-2.99)<1e-9);assert.equal(enclosedPendantTone(2.6,50).innerConeDeg,36);
  assert(ROOM_BOUNCE_EDGE+ROOM_BOUNCE_NEAR===1);
  const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8"),scene=readFileSync(new URL("../src/themed-world-scene.ts",import.meta.url),"utf8");
  assert(main.includes("deepEnclosed=Boolean(fpsFocus&&deepSurfacePaused)"));assert(main.includes("sun.light!.intensity=enclosedSunIntensity(deepEnclosed,sun.light!.intensity)"));
  assert(main.includes("app.scene.ambientLight.set(...enclosedAmbient(deepEnclosed,light.ambient,exposure.floor))"));
  assert(scene.includes("selectResidenceLight(house.props,house.residenceLightRoom,active"));assert(scene.includes('type:"spot",castShadows:false'));assert(scene.includes("pendantLight.light!.outerConeAngle=l.outerConeDeg"));
  assert(scene.includes("l.intensity*FUNGAL_OMNI_GAIN:l.intensity*CAVE_ROUTE_OMNI_GAIN"));
 });
 for(const fixture of fixtures)test("actual native "+fixture.seed+" room fixtures and dungeon contrast without extra lights",async t=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:fixture});
  const report=await new Promise((resolve,reject)=>{worker.once("message",resolve);worker.once("error",reject);worker.once("exit",code=>{if(code!==0)reject(Error("worker "+code))})});
  t.diagnostic(JSON.stringify(report));
 });
}else{
 const fixture=workerData as Fixture;(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=fixture.seed;
 const {WORLD_SEED,featuresFor,finalSurfaceAt}=await import("../src/world.ts");
 const {wildernessCell}=await import("../src/wilderness.ts");
 const {sunkenStairApproach}=await import("../src/sunken-stair-approach.ts");
 const {planSunkenStairInterior,buildSunkenStairShell}=await import("../src/sunken-stair-plan.ts");
 const {planDungeonLighting,bakeDungeonLighting,installedDungeonLamp,MAX_ACTIVE_DUNGEON_LIGHTS}=await import("../src/dungeon-lighting.ts");
 const {packedMineSurface,unpackMineSurface}=await import("../src/mine-surface-encoding.ts");
 const {undergroundEntranceEnd,pauseSurfacePresentation}=await import("../src/underground-surface-presentation.ts");
 const {inspectionTile}=await import("../src/inspection-view.ts");const {buildTile}=await import("../src/geometry.ts");
 const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");const {residenceDressingRooms,residenceCirculationLightRooms}=await import("../src/residence-dressing-stream.ts");
 const {residenceRoomPendant,selectResidenceLight}=await import("../src/residence-room-light.ts");
 const {createKeepFloorDressing}=await import("../src/keep-floor-dressing.ts");
 const {LazySimulation}=await import("../src/simulation.ts");const {climateSampleAt}=await import("../src/climate.ts");const {sourceToLonLat}=await import("../src/planet.ts");
 const {LocalRenderFrame}=await import("../src/render-frame.ts");const {retainResidenceLeaf}=await import("../src/residence-detail-leaf.ts");
 assert.equal(WORLD_SEED,fixture.seed);
 const site=wildernessCell(fixture.site[0],fixture.site[1]).find(s=>s.code.endsWith("/"+fixture.site[2]));assert(site);
 const ap=sunkenStairApproach(site);assert(ap);const plan=planSunkenStairInterior(fixture.seed,ap);assert(plan);
 const full=buildSunkenStairShell(plan,plan.rooms.map(r=>r.id));assert(full);
 const lights=planDungeonLighting(plan,full);assert(lights,site.name+" native lamp coverage");
 const hall=plan.rooms.find(r=>r.role==="hall");assert(hall);
 const end=undergroundEntranceEnd(plan);assert(end&&hall.point[1]>end+.65&&full.ground(hall.point[0],hall.point[1],plan.interiorId));
 assert(pauseSurfacePresentation(true,hall.point[1],end,false));assert(!pauseSurfacePresentation(true,end-.01,end,true));
 const visible=lights.lamps.filter(l=>installedDungeonLamp(full,l));assert(visible.length&&visible.length<=36);
 // Full plan may exceed the active pool; compare the actual hall roster instead.
 const {nearbyCaveSections}=await import("../src/cave-room-plan.ts");const ids=nearbyCaveSections(plan,hall.id);
 const section=buildSunkenStairShell(plan,ids);assert(section);const admitted=lights.lamps.filter(l=>installedDungeonLamp(section,l));assert(admitted.length&&admitted.length<=MAX_ACTIVE_DUNGEON_LIGHTS);
 const raw=section.geometry,baked=bakeDungeonLighting(raw,admitted,section);
 assert.deepEqual(baked.positions.slice(0,raw.positions.length),raw.positions);assert.deepEqual(baked.normals.slice(0,raw.normals.length),raw.normals);assert.deepEqual(baked.indices.slice(0,raw.indices.length),raw.indices);
 assert.deepEqual(bakeDungeonLighting(raw,[],section),raw);
 let zero=0,positive=0,increased=0,priorMax=0,newMax=0;
 for(let i=0;i<raw.positions.length;i+=3){
  const [x,y,z]=raw.positions.slice(i,i+3),[nx,ny,nz]=raw.normals.slice(i,i+3);let glow=0;
  for(const l of admitted){const dx=l.head[0]-x,dy=l.head[1]-y,dz=l.head[2]-z,d=Math.hypot(dx,dy,dz);
   if(d<.01||d>=6.3||z<.05)continue;
   const a=[x+nx*.045+dx*.006,y+ny*.045+dy*.006,z+nz*.045+dz*.006],len=Math.hypot(l.head[0]-a[0],l.head[1]-a[1],l.head[2]-a[2]);let yes=true;
   for(let q=.10;q<len-.08;q+=.30){const t=q/len,xx=a[0]+(l.head[0]-a[0])*t,yy=a[1]+(l.head[1]-a[1])*t,zz=a[2]+(l.head[2]-a[2])*t,g=section.ground(xx,zz,plan.interiorId);
    if(!g||yy<g.heightM+.02||section.dungeonFixtures?.some(f=>Math.abs(xx-f.x)<f.width/2&&Math.abs(zz-f.z)<f.depth/2&&yy>f.y+.015&&yy<f.y+f.height)){yes=false;break}}
   if(!yes)continue;
   const f=1-d/6.3,lambert=Math.max(0,(nx*dx+ny*dy+nz*dz)/d);glow=Math.max(glow,Math.pow(f,1.38)*(.22+.78*lambert));
  }
  const k=i/3*4,code=unpackMineSurface(raw.colors[k+3]),prior=packedMineSurface(code.kind,Math.max(code.emission,glow*.84)),expected=packedMineSurface(code.kind,Math.max(code.emission,enclosedBakedSurfaceEnergy(glow*.84)));
  assert.equal(baked.colors[k+3],expected);assert.deepEqual(baked.colors.slice(k,k+3),raw.colors.slice(k,k+3));
  const old=unpackMineSurface(prior).emission,next=unpackMineSurface(expected).emission;
  assert(next>=old);if(next>old)increased++;if(old===0){assert.equal(next,0);zero++;}else positive++;
  priorMax=Math.max(priorMax,old);newMax=Math.max(newMax,next);
 }
 assert(positive>0&&zero>0&&increased>0);
 const ownerRows=[];
 for(const role of ["home","castle"] as const){
  const loc=fixture[role],tile=inspectionTile(loc[0],loc[1]);assert(tile);
  const f=featuresFor(tile).find(f=>role==="home"?f.kind==="residence"&&f.code.endsWith(fixture.homeSuffix):f.name===fixture.castleName);assert(f,role);
  const data=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),src=data.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(src?.closedLeafDetailRange);
  const seam=(d:number)=>finalSurfaceAt(src.entranceX-d*src.sinYaw*src.unitsPerMetreX,src.entranceZ-d*src.cosYaw*src.unitsPerMetreZ).surfaceHeight;
  const leaf=retainResidenceLeaf(data.detail,src.closedLeafDetailRange);assert(leaf);
  const identity=role==="home"&&src.ownerId?new LazySimulation().residentIdentityByCode(src.ownerId):undefined;
  const packet=buildResidenceTileShell(tile,fixture.seed,src,{outsideY:seam(-.2),insideY:seam(.2)},{groundFloorRenderLiftM:.035,nativeExterior:{tile,sourceId:f.code,serial:1,geometry:leaf},requireNativeExterior:true,...(identity?{layoutFacts:{identity,zone:climateSampleAt(sourceToLonLat(src.centreX,src.centreZ),src.centreY).zone}}:{})});assert(packet,role);
  const rooms=[...residenceDressingRooms(packet,f.code),...residenceCirculationLightRooms(packet,f.code)];
  let rows=rooms.flatMap(r=>{const p=residenceRoomPendant(packet,tile,r,f.code);return p?[p]:[]});
  if(role==="castle"){const stream=createKeepFloorDressing(packet,tile,src,()=>true);assert(stream);let t=0;for(const room of rooms){const [l,n,r,b]=room.rect;stream.update({acrossM:(l+r)/2,inwardM:(n+b)/2,aboveFloorM:room.floorYM},t+=250,true)}rows=stream.props.filter(p=>p.residenceLight)}
  assert(rows.length>0,role);
  const lamp=rows[0],info=lamp.residenceLight;assert(info);const active=new Set([lamp.id]);
  assert.equal(selectResidenceLight(rows,info.roomKey,active),lamp);assert.equal(selectResidenceLight(rows,info.roomKey,new Set()),undefined);
  assert.equal(selectResidenceLight([{...lamp,residenceLight:{...info,enabled:false}}],info.roomKey,active),undefined);
  const tone=enclosedPendantTone(info.intensity,info.outerConeDeg);assert(tone.intensity>info.intensity&&tone.innerConeDeg<info.outerConeDeg);
  assert(info.rangeM>0&&info.color[0]>info.color[1]&&info.color[1]>info.color[2]);
  ownerRows.push({role,owner:f.code,fixture:lamp.id,selectedRows:rows.length,range:info.rangeM,outer:info.outerConeDeg,original:info.intensity,direct:tone.intensity});
 }
 parentPort!.postMessage({site:site.name,seed:fixture.seed,actualLamps:admitted.length,positive,zero,increased,priorMax,newMax,ownerRows});
}
