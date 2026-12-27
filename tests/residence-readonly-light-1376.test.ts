import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {FantasyClock,tickAtLocalTime} from "../src/clock.ts";
import {WORLD_SEED} from "../src/config.ts";
import {featuresFor,finalSurfaceAt,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,lonLatToSource,sourceToLonLat} from "../src/planet.ts";
import {LazySimulation} from "../src/simulation.ts";
import {climateSampleAt} from "../src/climate.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import {createResidenceDressingStream,createResidenceRoomLightSession,residenceDressingRooms,residenceCirculationLightRooms} from "../src/residence-dressing-stream.ts";
import {certifyReadOnlyResidenceLight,readOnlyResidencePower} from "../src/residence-light-appearance.ts";
import {createResidenceRoomLightDeltas} from "../src/residence-room-light-delta.ts";
import {roomBounce,roomBounceContains} from "../src/residence-room-bounce.ts";
import {residenceRoomPendant,selectResidenceLight} from "../src/residence-room-light.ts";
import {residentLightsBuilding,litBuildingCodes,occupiedWindowCircuitGate} from "../src/night-lighting.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
test("reported local source owner, occupant and exact pendant",async t=>{
 const stone=WORLD_SEED==="ADVISOR-0126-ALDERWICK";
 const centre=stone?{x:-48950.52588382628,z:11610.113644480449}:{x:-30821.691708870847,z:14960.368702168036};
 const hud=stone?lonLatToSource(-67.223360*Math.PI/180,-15.944363*Math.PI/180):undefined;
 const suffix=stone?"/RESIDENCE/50":"/RESIDENCE/56";
 const tile=inspectionTile(centre.x,centre.z)!,f=featuresFor(tile).find(f=>f.kind==="residence"&&f.code.endsWith(suffix));
 assert(f&&f.ownerId);
 type Reply={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 let r:Reply|undefined;const desc=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:Reply){r=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline");return new Response(await readFile(url));};
 const native=new Map<string,NonNullable<ReturnType<typeof buildInspectionNativeIndex>>>();
 async function load(q:Tile){
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  r=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());
  const reply=r as Reply|undefined;assert(reply?.data&&reply.natural,reply?.error);
  const c=captureInspectionTileSource(reply.natural.surfaceVertices,reply.data);assert(c);
  const index=buildInspectionNativeIndex(...c.layerArgs);assert(index);native.set(q.key,index);return reply.data;
 }
 let data:TileGeometry,home:NonNullable<TileGeometry["residenceInteriorSources"]>[number],
 building:NonNullable<TileGeometry["nightGlowByBuilding"]>[number];
 let outsideY:number|undefined,insideY:number|undefined;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 try{
  data=await load(tile);
  const a=data.residenceInteriorSources?.find(r=>r.interiorId===f.code),b=data.nightGlowByBuilding?.find(r=>r.code===f.code);
  assert(a?.closedLeafDetailRange&&a.ownerId&&b?.interiorGeometry);home=a;building=b;
  const probes=[-.2,.2].map(d=>({x:home.entranceX-d*home.sinYaw*home.unitsPerMetreX,z:home.entranceZ-d*home.cosYaw*home.unitsPerMetreZ}));
  for(const p of probes){const t=inspectionTile(p.x,p.z);assert(t);if(!native.has(t.key))await load(t);}
  const world=createInspectionNativeWorld({frame,index:q=>native.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
    isDryWalkable(q){const h=finalSurfaceAt(q.x,q.z);return h.walkable&&h.water.kind==="none"&&h.deckHeight===null;}});
  [outsideY,insideY]=probes.map(x=>{const p=frame.sourceToRender(x.x,x.z);return world.portalSurfacePoint(p.x*M,p.z*M)?.heightM;});
 }finally{globalThis.fetch=fetchBefore;if(desc)Object.defineProperty(globalThis,"self",desc);else Reflect.deleteProperty(globalThis,"self");}
 assert(outsideY!==undefined&&insideY!==undefined,JSON.stringify({native:[...native.keys()],outsideY,insideY,owner:f.code}));
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(home.ownerId);assert(identity&&sim.residenceCameraAccess(home.ownerId,home).ok);
 const leaf=retainResidenceLeaf(data.detail,home.closedLeafDetailRange);assert(leaf);
 const p=buildResidenceTileShell(tile,WORLD_SEED,home,{outsideY,insideY},{groundFloorRenderLiftM:.035,preparePhysicsProps:true,
 nativeExterior:{tile,sourceId:f.code,serial:1,geometry:leaf},requireNativeExterior:true,
 layoutFacts:{identity,zone:climateSampleAt(sourceToLonLat(home.centreX,home.centreZ),home.centreY).zone}});assert(p);
 const local=hud?p.placement.fromWorld({...hud,y:36.5}):undefined;
 const rooms=[...residenceDressingRooms(p,f.code),...residenceCirculationLightRooms(p,f.code)];
 const lamps=rooms.map(room=>({room,lamp:residenceRoomPendant(p,tile,room,f.code)}));
 const active=local?lamps.find(({room:{rect}})=>local.acrossM>=rect[0]&&local.acrossM<=rect[2]&&local.inwardM>=rect[1]&&local.inwardM<=rect[3]):lamps.find(x=>x.lamp);
 assert(active?.lamp,JSON.stringify({local,rooms,lamps}));
 const clock=new FantasyClock(),day=Math.floor(Date.parse("0129-11-01T00:00:00Z")/86400000)-Math.floor(clock.origin/86400000),
 lon=sourceToLonLat(centre.x,centre.z).lon,second=4*3600+53*60,tick=tickAtLocalTime(day,second,lon);
 const occupant=sim.projectedResidentForHomeLight(home.ownerId,tick);
 const occupied=litBuildingCodes(occupant?[occupant]:[],[building],true,()=>occupant);
 assert(occupied.has(f.code),"real night resident occupies own home");
 const stamp={tileKey:tile.key,serial:7,seed:WORLD_SEED,interiorId:f.code};
 const ownerProof=sim.residenceCameraAccess(home.ownerId,home);
 assert(!sim.residenceCameraAccess("unrelated-camera-actor",home).ok);
 const appearance=certifyReadOnlyResidenceLight(home,stamp,stamp,true,false,ownerProof);assert(appearance);
 assert.equal(certifyReadOnlyResidenceLight(home,stamp,{...stamp,serial:8},true,false,ownerProof),undefined);
 assert.equal(certifyReadOnlyResidenceLight(home,stamp,stamp,false,false,ownerProof),undefined);
 assert.equal(certifyReadOnlyResidenceLight(home,stamp,stamp,true,true,ownerProof),undefined);
 assert.equal(certifyReadOnlyResidenceLight(home,stamp,stamp,true,false,{ok:false}),undefined);
 assert.equal(certifyReadOnlyResidenceLight({...home,ownerId:home.ownerId+"-other"},stamp,stamp,true,false,ownerProof),undefined);
 assert(readOnlyResidencePower(appearance,true,occupied,true,()=>{throw Error("duplicate facade route reconstruction");}));
 assert(!readOnlyResidencePower(appearance,true,new Set(),true,()=>{throw Error("occupancy absence must be reused");}));
 assert(!readOnlyResidencePower(appearance,false,occupied,true,()=>{throw Error("day must not reproject");}));
 assert(!readOnlyResidencePower(appearance,true,new Set(),false,()=>undefined));
 let actualAway:ReturnType<typeof sim.projectedResidentForHomeLight>;
 for(const hour of [9,12,15,18]){const a=sim.projectedResidentForHomeLight(home.ownerId,tickAtLocalTime(day,hour*3600,lon));if(a&&!residentLightsBuilding(a,building)){actualAway=a;break;}}
 if(actualAway){assert(!readOnlyResidencePower(appearance,true,new Set(),false,()=>actualAway));}

 assert(readOnlyResidencePower(appearance,true,new Set(),false,()=>occupant));
 const current=local??{acrossM:(active.room.rect[0]+active.room.rect[2])/2,inwardM:(active.room.rect[1]+active.room.rect[3])/2,aboveFloorM:active.room.floorYM};
 const key=active.room.key;
 const make=(readOnly:boolean,session?:ReturnType<ReturnType<typeof createResidenceRoomLightSession>["bind"]>)=>
   createResidenceDressingStream(p,f.code,()=>[],()=>{throw Error("no unauthorized furnishings");},room=>residenceRoomPendant(p,tile,room,f.code),false,true,session,readOnly?()=>appearance.powered:undefined);
 // Old debug branch has no fixture at all despite actual occupied facade.
 const old=createResidenceDressingStream(p,f.code,()=>[],()=>{throw Error("no unauthorized furnishings");},undefined,false,true);
 for(let k=0;k<6;k++)old.update(current,250*k,true,true);
 assert(!old.props.some(p=>p.residenceLight));
 assert(occupiedWindowCircuitGate(occupied,f.code,null,true).has(f.code));
 const normal=make(false),session=createResidenceRoomLightSession();
 const readonly=make(true,session.bind(f.code,()=>false));
 for(let k=0;k<8;k++){normal.update(current,250*k,true,true);readonly.update(current,250*k,true,true);}
 assert.equal(readonly.activeRoom(current,true),key);
 assert.equal(selectResidenceLight(readonly.update(current,2000,true,true),key,new Set(readonly.props.map(p=>p.id))),undefined);
 appearance.powered=readOnlyResidencePower(appearance,true,occupied,true,()=>undefined);
 const rows=readonly.update(current,2250,true,true),lamp=selectResidenceLight(rows,key,new Set(rows.map(p=>p.id)));
 assert.equal(lamp?.id,active.lamp.id);
 assert.deepEqual(rows,normal.update(current,2250,true,true),"ordinary fixture geometry/positions unchanged");
 const fill=roomBounce({plan:p.shell,placement:p.placement},f.code,lamp,frame);assert(fill);
 const where=p.placement.toWorld(current.acrossM,current.inwardM,active.room.floorYM),q=frame.sourceToRender(where.x,where.z,where.y);
 assert(roomBounceContains(fill,[q.x,q.y,q.z]));
 assert.equal(selectResidenceLight(rows,key,new Set()),undefined,"unadmitted fixture never emits");
 assert.equal(readonly.setRoomLight(key,false),false,"debug appearance never grants switch mutation");
 appearance.powered=false;
 assert.equal(selectResidenceLight(readonly.update(current,2500,true,true),key,new Set(rows.map(p=>p.id))),undefined);
 assert(!readonly.hasEnabledLight());
 appearance.powered=true;
 assert.equal(selectResidenceLight(readonly.update(current,2750,true,false),key,new Set(rows.map(p=>p.id))),undefined,"day appearance has no new glow");
 const db=new Map<string,string>(),storage={getItem:(k:string)=>db.get(k)??null,setItem:(k:string,v:string)=>{db.set(k,v);},removeItem:(k:string)=>{db.delete(k);}};
 const delta=createResidenceRoomLightDeltas(storage,{campaign:"source-proof-campaign",seed:WORLD_SEED,owner:f.code});
 const keys=normal.lightSwitches().map(s=>s.roomKey);delta.initialOff(keys);
 assert.equal(normal.setRoomLight(key,false),true);assert.equal(delta.set(key,true,false,true),"saved");
 const saved=[...db];const restored=make(true,session.bind(f.code,()=>false,ks=>delta.initialOff(ks)));
 for(let k=0;k<8;k++)restored.update(current,250*k,true,true);
 const off=restored.update(current,2250,true,true);assert.equal(selectResidenceLight(off,key,new Set(off.map(p=>p.id))),undefined);
 assert.equal(restored.setRoomLight(key,true),false);assert.deepEqual([...db],saved);
 assert(restored.lightSwitches().some(s=>s.roomKey!==key&&s.enabled),"manual OFF does not erase sibling choices");

 t.diagnostic(JSON.stringify({actualAway:actualAway&&{indoors:actualAway.indoors,route:actualAway.route},name:f.name,owner:home.interiorId,actor:identity.name,tile:tile.key,local,room:active.room,lamp:active.lamp.id,clock:clock.labelForLocalTick(tick,lon),tick,occupant:occupant&&{indoors:occupant.indoors,route:occupant.route},lit:!!occupant&&residentLightsBuilding(occupant,building)}));
});
