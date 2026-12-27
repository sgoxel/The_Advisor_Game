import test from "node:test";
import assert from "node:assert/strict";
import {WORLD_SEED,finalSurfaceAt} from "../src/world.ts";
import {villages} from "../src/geography.ts";
import {LazySimulation} from "../src/simulation.ts";
import {FantasyClock,tickAtLocalTime,timeZoneOffsetHours} from "../src/clock.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,sourceToLonLat} from "../src/planet.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {LocalRenderFrame,convertTileGeometryToEnu} from "../src/render-frame.ts";
import {buildTile} from "../src/geometry.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
import {refineTileSurfacePresentation} from "../src/surface-refinement.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {directResidentPhysicalTarget,directResidentReply} from "../src/resident-direct-talk.ts";
import {Conversation,type AdvisorFacts} from "../src/advisor-dialogue.ts";

test("actual nearby native resident supports direct read-only conversation; reject stale, outside, wall, distant or absent target",()=>{
 const alder=WORLD_SEED==="ADVISOR-0126-ALDERWICK";assert(alder||WORLD_SEED==="ADVISOR-0126-KERRAN");
 const place=villages[0],code=place.code+"/RESIDENT/1",screen={x:-67.221189/360*262144,z:15.944213/360*262144};
 const d=new Date(0);d.setUTCFullYear(129,10,1);d.setUTCHours(9,11,0,0);
 const tick=alder?(d.getTime()-new FantasyClock().origin)/1000-timeZoneOffsetHours(sourceToLonLat(screen.x,screen.z).lon)*3600:
  tickAtLocalTime(2,12*3600,place.canonicalPosition.lon);
 const sim=new LazySimulation();sim.tick=tick;const resident=sim.projectedResidentByCode(code);assert(resident?.grounded&&!resident.indoors);
 if(alder){assert.equal(resident.name,"Edaston Moss");assert(Math.abs(resident.x+48949.06789251967)<1e-9&&Math.abs(resident.z-11610.278793849777)<1e-9);}
 const frame=new LocalRenderFrame(resident.x,resident.z),center=inspectionTile(resident.x,resident.z)!,halo=inspectionHalo(center)!;
 assert.equal(halo.length,9);
 const indices=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>();
 for(const tile of halo){
  const empty={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
  const natural=rebuildNaturalSurface(tile,empty),data=buildTile(tile,{skipBaseTerrain:natural.replaced,includeResidenceInteriorSources:true});
  if(natural.replaced)data.terrain=natural.geometry;
  const refined=refineTileSurfacePresentation(tile,data,natural.replaced,natural.waterBoundary4);convertTileGeometryToEnu(tile,refined);
  const captured=captureInspectionTileSource(natural.surfaceVertices,refined,tile.key);assert(captured);
  const idx=buildInspectionNativeIndex(...captured.layerArgs);assert(idx);indices.set(tile.key,idx);
 }
 const world=createInspectionNativeWorld({frame,index:t=>indices.get(t.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
   isDryWalkable:p=>{const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;}});
 const actorRender=frame.sourceToRender(resident.x,resident.z),authority={x:actorRender.x*M,z:actorRender.z*M,y:finalSurfaceAt(resident.x,resident.z).surfaceHeight};
 const actorSupport=world.ground(authority.x,authority.z,.035);assert(actorSupport?.walkable&&Math.abs(actorSupport.heightM-authority.y)<.15);
 const ray=(a:typeof authority,b:typeof authority)=>world.clear({...a,y:a.y+1.25},{...b,y:b.y+1.25},{radiusM:.035,heightM:.08})===true;
 const cameraCandidates=alder?[frame.sourceToRender(screen.x,screen.z)].map(q=>({x:q.x*M,z:q.z*M})):
  [[1.6,0],[-1.6,0],[0,1.6],[0,-1.6]].map(([x,z])=>({x:authority.x+x,z:authority.z+z}));
 let camera:typeof authority|undefined;
 for(const p of cameraCandidates){const g=world.ground(p.x,p.z,.26);if(g?.walkable){const q={...p,y:g.heightM};if(ray(q,authority)){camera=q;break;}}}
 assert(camera,"actual native camera stance and chest sight ray");
 const input={current:resident,code,rendered:authority,authority,camera,drawable:true,grounded:true,faced:true,nativeClear:ray(camera,authority),structuralClear:true};
 assert(directResidentPhysicalTarget(input));assert.equal(directResidentPhysicalTarget({...input,current:undefined}),false);
 assert.equal(directResidentPhysicalTarget({...input,code:code+"/wrong"}),false);
 assert.equal(directResidentPhysicalTarget({...input,selfCode:code}),false);
 assert.equal(directResidentPhysicalTarget({...input,drawable:false}),false);
 assert.equal(directResidentPhysicalTarget({...input,faced:false}),false);
 assert.equal(directResidentPhysicalTarget({...input,structuralClear:false}),false);
 assert.equal(directResidentPhysicalTarget({...input,rendered:{...authority,x:authority.x+.8}}),false,"current drawn identity cannot use a stale position");
 assert.equal(directResidentPhysicalTarget({...input,camera:{...camera,x:authority.x+5.01}}),false);
 assert.equal(directResidentPhysicalTarget({...input,camera:{...camera,y:authority.y+1.3}}),false);
 // Exact native ring ownership unavailable must not be treated as clear.
 const missing=indices.get(center.key)!;indices.delete(center.key);const absent=ray(camera,authority);assert.equal(absent,false);indices.set(center.key,missing);
 assert.equal(directResidentPhysicalTarget({...input,nativeClear:absent}),false);
 // Search an actual opaque native obstacle in this existing ring, using the
 // genuine swept contact index, not fabricated wall geometry.
 let blocked=false;
 for(const axis of [[1,0],[-1,0],[0,1],[0,-1]])for(const distance of [3,6,9,12]){
   const q={x:authority.x+axis[0]*distance,z:authority.z+axis[1]*distance,y:authority.y};
   const middle=frame.renderToSource((q.x+authority.x)/(2*M),(q.z+authority.z)/(2*M));
   if(inspectionTile(middle.x,middle.z)?.key!==center.key)continue; // same fully installed nine-owner ring
   const g=world.ground(q.x,q.z,.035);
   if(g?.walkable&&ray(q,authority)===false){blocked=true;break;}
 }
 assert(blocked,"real native wall or obstruction in same fixture ring");assert.equal(directResidentPhysicalTarget({...input,nativeClear:!blocked}),false);
 const facts:AdvisorFacts={name:resident.name,role:String(resident.role),settlement:place.name,homeName:"my house",workName:"my workplace",task:"",
   activity:String(resident.activity),indoors:false,mood:resident.mood.label,clockLabel:"09:11",daylightPhase:"day",travelling:false,knownPlaces:[{id:place.id,name:place.name}],knownPeople:[]};
 const dialog=new Conversation(),answer=directResidentReply(dialog,"What are you doing?",facts,1);
 assert(answer.text.length>0&&answer.state!=="proposed");
 const advice=directResidentReply(dialog,"Go home after work.",facts,2);assert(advice.state!=="proposed");
 assert.equal(sim.tick,tick);assert.deepEqual(sim.projectedResidentByCode(code),resident,"direct read-only dialogue never changes current world facts");
 console.log(JSON.stringify({seed:WORLD_SEED,code,name:resident.name,tick,camera,authority,distance:Math.hypot(camera.x-authority.x,camera.z-authority.z),nativeClear:true,actualObstruction:blocked}));
});
