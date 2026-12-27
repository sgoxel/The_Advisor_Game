import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {featuresFor,WORLD_SEED,finalSurfaceAt,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt,beginDoorInspection} from "../src/inspection-entry-target.ts";
import {buildResidenceTileShell,residenceRuntimeLayoutFactsNeeded} from "../src/residence-tile-shell.ts";
import {retainResidenceLeaf,prepareExteriorLeaf} from "../src/residence-detail-leaf.ts";
import {roomDoorCoordinates,roomDoorPoint,selectReachableRoomDoor} from "../src/residence-door-frame.ts";
import {startRoomHinge} from "../src/residence-door-hinge.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {LazySimulation} from "../src/simulation.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,sourceToLonLat} from "../src/planet.ts";
import {climateSampleAt} from "../src/climate.ts";
import {planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {eligibleSeededResidenceLayout,eligibleResidenceLayoutRecovery,seededResidenceLayoutPilot} from "../src/residence-seeded-layout.ts";
import {verifyRetainedResidenceRoutes,retainedFixtureClearOfDoorSweep} from "../src/residence-layout-admission.ts";
import {createResidenceDressingStream} from "../src/residence-dressing-stream.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {planDoorLightSwitches,groupDoorSwitchMounts,certifyDoorSwitchStance,aimedDoorLightSwitch,makeDoorSwitchGeometry,doorSwitchColours} from "../src/residence-door-switch.ts";
import {residenceRoomPendant} from "../src/residence-room-light.ts";
const seed=process.env.AD_RESIDENCE_ROLLOUT_SEED??"ADVISOR-0126-ALDERWICK",coupled=process.env.AD_RESIDENCE_COUPLED_MATRIX!=="0";
const witnesses=seed==="ADVISOR-0126-KERRAN"?[
 {name:"Valebrook House",x:-33350.126167331844,z:23487.16161740301,style:"compact",role:"innkeeper",urban:false,width:6,depth:9},
 {name:"Greywright House",x:-32922.57825707561,z:9328.210338870394,style:"I",role:"innkeeper",urban:false,width:6,depth:8},
 {name:"Hearthbrook House",x:-34005.5577726107,z:23545.95230006151,style:"recovery",role:"laborer",urban:true,width:8,depth:10},
 {name:"Emberley House",x:-34004.59819751023,z:23544.392733343757,style:"recovery",role:"artisan",urban:true,width:6,depth:10},
] as const:[
 {name:"Oakfield House",x:-48958.6611101429,z:11606.306284732935,style:"I",role:"innkeeper",urban:false,width:6,depth:8},
 {name:"Oakbrook House",x:-48953.731254113474,z:11612.756341165346,style:"compact",role:"farmer",urban:false,width:6,depth:8},
 {name:"Ford House",x:-49783.90425578469,z:11605.587426904644,style:"L",role:"blacksmith",urban:true,width:6,depth:8},
 {name:"Crow House",x:-49733.87885707934,z:11624.773582072554,style:"L",role:"trader",urban:true,width:6,depth:9},
 {name:"Fordwell House",x:-48949.90761180876,z:11605.20775352747,style:"compact",role:"trader",urban:false,width:6,depth:9},
 {name:"Valefield House",x:-48955.439993962194,z:11609.413102320143,style:"recovery",role:"guard",urban:false,width:7,depth:8},
 {name:"Grey House",x:-49784.312603325896,z:11604.919025890375,style:"recovery",role:"farmer",urban:true,width:7,depth:10},
 {name:"Oakworth House",x:-49783.55540933565,z:11606.372607468795,style:"recovery",role:"trader",urban:true,width:6,depth:10},
 {name:"Reed House",x:-49792.20259215208,z:11607.95296943061,style:"recovery",role:"laborer",urban:true,width:7,depth:10},
 {name:"Valeworth House",x:-49785.02487046325,z:11607.386088119343,style:"recovery",role:"artisan",urban:true,width:7,depth:10},
 {name:"Briar House",x:-49732.823543551815,z:11623.783986647855,style:"recovery",role:"artisan",urban:true,width:8,depth:10},
 {name:"Pineley House",x:-49782.66950014865,z:11602.093740343644,style:"general",role:"elder",urban:true,width:8,depth:8},
 {name:"Hearthworth House",x:-49783.55608482831,z:11603.061748242615,style:"general",role:"laborer",urban:true,width:8,depth:9},
 {name:"Briarhand House",x:-49783.9087903246,z:11602.153982268674,style:"general",role:"laborer",urban:true,width:7,depth:9},
] as const;
assert.equal(WORLD_SEED,seed);
const matrix=seed==="ADVISOR-0126-ALDERWICK"?[...witnesses,{name:"Dalebrook House",x:-48967.28959292569,z:11609.904088132409,style:"general",role:"butcher",urban:false,width:7,depth:9},{name:"Stoneford House",x:-49790.00365652982,z:11592.512786648907,style:"general",role:"guard-officer",urban:true,width:7,depth:8}]:witnesses;
const selected=coupled?matrix:witnesses;
if(coupled&&seed==="ADVISOR-0126-ALDERWICK")assert.equal(new Set(selected.map(r=>`${r.urban}/${r.width}/${r.depth}`)).size,13,"all four cottage and nine townhouse combinations");
for(const site of selected)test("generic real native "+site.style+" "+site.name,async t=>{
 const {x,z}=site,tile=inspectionTile(x,z)!,f=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-x,f.z-z)<.00001);assert(f);
 const plan=inspectionEntryPlanAt({x,z});assert(plan.kind==="door"&&plan.code===f.code);
 const observations=new Map<string,Tile>();
 for(const point of [...plan.candidates,{x,z}])for(const q of inspectionHalo(inspectionTile(point.x,point.z)!)!)observations.set(q.key,q);
 type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let ownerGeometry:TileGeometry|undefined;let packet:Packet|undefined,source:NonNullable<TileGeometry["residenceInteriorSources"]>[number]|undefined;
 const before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self"),indices=new Map<string,Index>();
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){packet=q;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("CPU test offline");return new Response(await readFile(url));};
 try{
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const load=async(key:string,q:Tile)=>{
    if(indices.has(key))return;
    packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());
    const p=packet as Packet|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data)!;assert(c);
    const idx=buildInspectionNativeIndex(...c.layerArgs);assert(idx);indices.set(key,idx);
    if(key===tile.key){ownerGeometry=p.data;source=p.data.residenceInteriorSources?.find(r=>r.interiorId===f.code);}
  };
  for(const [key,q] of observations)await load(key,q);
  assert(source);
  const q=source;
  for(const a of [-q.halfWidthM,0,q.halfWidthM])for(const b of [0,q.halfDepthM,2*q.halfDepthM]){
    const x=q.entranceX+(a*q.cosYaw-b*q.sinYaw)*q.unitsPerMetreX,z=q.entranceZ+(-a*q.sinYaw-b*q.cosYaw)*q.unitsPerMetreZ;
    for(const t of inspectionHalo(inspectionTile(x,z)!)!)await load(t.key,t);
  }
 }finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(source?.ownerId&&(eligibleSeededResidenceLayout(seed,source,tile)||eligibleResidenceLayoutRecovery(seed,source,tile))&&!seededResidenceLayoutPilot(seed,source,tile.key));
 const home=source,sim=new LazySimulation(),identity=sim.residentIdentityByCode(home.ownerId!)!,access=sim.residenceCameraAccess(home.ownerId,home);
 assert(access.ok&&identity.role===site.role);assert.equal(home.layoutHints?.urban,site.urban);
 assert.equal(home.halfWidthM*2,site.width);assert.equal(home.halfDepthM*2,site.depth);
 assert(residenceRuntimeLayoutFactsNeeded(seed,home,tile),"runtime requests facts for actual ordinary one-floor profile");const layoutFacts=residenceRuntimeLayoutFactsNeeded(seed,home,tile)?{identity:sim.residenceCameraAccess(home.ownerId,home).ok?identity:undefined,zone:climateSampleAt(sourceToLonLat(home.centreX,home.centreZ),home.centreY).zone}:undefined;assert(layoutFacts?.identity);
 if(site.name==="Valebrook House")assert.equal(layoutFacts.zone,"Temperate");
 const frame=new LocalRenderFrame(coupled?site.x:plan.door.x,coupled?site.z:plan.door.z);
 const project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let exterior:ReturnType<typeof prepareExteriorLeaf>|undefined;let opened=false,active:ReturnType<typeof buildResidenceWalkContact>;const angles=new Map<string,number>();
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,
  isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===home.interiorId,activeResidenceLeaf:b=>opened&&exterior?exterior.solidsAt(86,b):[],activeResidence:()=>active});
 const start=beginDoorInspection(plan,frame,world);assert(start?.grounded);
 const facade=(a:number)=>project({x:home.entranceX-a*home.sinYaw*home.unitsPerMetreX,z:home.entranceZ-a*home.cosYaw*home.unitsPerMetreZ,y:start.feet.y});
 const a=facade(-.2),b=facade(.2),outsideY=world.portalSurfacePoint(a.x,a.z)?.heightM,insideY=world.portalSurfacePoint(b.x,b.z)?.heightM;assert(outsideY!==undefined&&insideY!==undefined);
  assert(ownerGeometry&&home.closedLeafDetailRange);const leaf=retainResidenceLeaf(ownerGeometry.detail,home.closedLeafDetailRange)!;assert(leaf);
 const nativeExterior={tile,serial:7,sourceId:home.interiorId,geometry:leaf};
 const seam={outsideY,insideY},options={groundFloorRenderLiftM:.035,layoutFacts,...(coupled?{nativeExterior,requireNativeExterior:true}:{})};
 const stock=buildResidenceTileShell(tile,seed,home,seam,{groundFloorRenderLiftM:.035})!,p=buildResidenceTileShell(tile,seed,home,seam,options)!;assert(stock&&p);
 const stamp={tileKey:tile.key,serial:7,seed,interiorId:home.interiorId},input={tile,source:home,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true as const,fixtures:[]}};
 const old=planGenericHomeDressing({...input,packet:stock}),props=planGenericHomeDressing({...input,packet:p});
 if(coupled){const prior=buildResidenceTileShell(tile,seed,home,seam,{groundFloorRenderLiftM:.035,layoutFacts})!,priorProps=planGenericHomeDressing({...input,packet:prior});
   if(verifyRetainedResidenceRoutes(prior,priorProps,nativeExterior)){assert.deepEqual(p.shell,prior.shell,"keep the already safe layout");assert.deepEqual(props,priorProps);}
 }
 const foreign=buildResidenceTileShell(tile,seed,home,seam,{...options,layoutFacts:{...layoutFacts,identity:{...identity,code:"foreign"}}})!;
 assert(!foreign.retainedDressing);assert.deepEqual(foreign.shell,stock.shell,"foreign owner cannot activate migration");
 const rp=p.shell.roomPlan;assert(rp&&rp.layout==="circulation-rects");
 assert.deepEqual(buildResidenceTileShell(tile,seed,home,seam,options)!.shell,p.shell);
 if(coupled||site.style==="recovery"||site.style==="general"){
   assert(!coupled&&site.style==="recovery"?p.replannedDressing&&!p.retainedDressing:p.replannedDressing||p.retainedDressing,JSON.stringify({name:site.name,old:old.map(r=>r.recipe.key),style:rp.style}));
   if(site.name==="Valefield House")assert(old.length===4&&old.some(r=>r.recipe.key==="kitchen-rack"));
   assert(old.every(prior=>props.some(r=>r.id===prior.id&&r.recipe.variantId===prior.recipe.variantId)));
   assert(rp.partitions.every(d=>d.rooms[0]===rp.rooms[0].id));if(!coupled&&site.name==="Reed House")assert.equal(rp.style,"H");
   assert(p.shell.floors[0].panels[0][3]/(site.depth-.3)>=.90);
 }else{
   assert.equal(rp.style,site.style);assert.equal(p.retainedDressing?.length,3);assert.equal(old.length,3);
   for(const prior of old){const next=props.find(r=>r.id===prior.id)!;assert(next);assert.deepEqual(next.recipe,prior.recipe);assert.deepEqual(next.centerM,prior.centerM);assert.deepEqual(next.bounds,prior.bounds);assert.deepEqual(next.worldCenter,prior.worldCenter);assert.deepEqual(next.worldFront,prior.worldFront);assert.equal(next.yawRad,prior.yawRad);assert(rp.partitions.every(d=>retainedFixtureClearOfDoorSweep(d,next.bounds)));}
 }
 assert(rp.rooms.every(r=>props.some(q=>q.roomKey===r.id)));assert(verifyRetainedResidenceRoutes(p,props,coupled?nativeExterior:undefined));
 const portal=rp.partitions[0],doorPoint=roomDoorPoint(portal,(portal.opening.left+portal.opening.right)/2,0);
 assert(!retainedFixtureClearOfDoorSweep(portal,{x0:doorPoint.x-.12,x1:doorPoint.x+.12,z0:doorPoint.z-.12,z1:doorPoint.z+.12,y0:0,y1:.5}));
 for(const k of ["floors","ceiling","walls","opening","stairs"] as const)assert.deepEqual(p.shell[k],stock.shell[k]);
 // Independently generated room receipts exactly match the full roster.
 const calls:string[][]=[],stream=createResidenceDressingStream(p,home.interiorId,roomKeys=>{
   assert(roomKeys?.size===1);calls.push([...roomKeys]);
   const rows=planGenericHomeDressing({...input,packet:p,roomKeys});
   assert.deepEqual(rows,props.filter(r=>roomKeys.has(r.roomKey)));return rows;
 },r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}));
 assert.equal(stream.update({acrossM:0,inwardM:-1,aboveFloorM:0},0,true).length,0);assert.equal(calls.length,0);
 stream.update({acrossM:0,inwardM:1,aboveFloorM:0},200,true);assert.equal(calls.length,1);
 for(const [i,r] of rp.rooms.entries())for(let j=0;j<3;j++)stream.update({acrossM:(r.lateral![0]+r.lateral![1])/2,inwardM:(r.near+r.far)/2,aboveFloorM:0},500+i*500+j*140,true);
 assert.deepEqual([...stream.props.map(r=>r.id)].sort(),[...props.map(r=>r.id)].sort());assert.equal(calls.length,3);
 const point=(x:number,z:number,y=0)=>project(p.placement.toWorld(x,z,y));
 const boxes=props.map(({bounds:b})=>{const q=[point(b.x0,b.z0,b.y0),point(b.x0,b.z1,b.y1),point(b.x1,b.z0,b.y0),point(b.x1,b.z1,b.y1)];return {minX:Math.min(...q.map(p=>p.x)),maxX:Math.max(...q.map(p=>p.x)),minY:q[0].y,maxY:q[1].y,minZ:Math.min(...q.map(p=>p.z)),maxZ:Math.max(...q.map(p=>p.z))};});
 const walk=(start:InspectionPose,target:{x:number;z:number})=>{let pose=start;const gap=()=>Math.hypot(pose.feet.x-target.x,pose.feet.z-target.z);for(let i=0;i<290&&gap()>.09;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(target.x-x,z-target.z)},{forward:true,back:false,left:false,right:false},1/30,world);assert(pose.grounded);}return {pose,gap:gap()};};
 const at=(pose:InspectionPose,x:number,z:number)=>{const r=walk(pose,point(x,z));assert(r.gap<.09,JSON.stringify({site,x,z,gap:r.gap}));return r.pose;};
 assert(walk(start,point(0,1.2)).gap>.7,"closed native exterior");
 if(coupled){const tf=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),q=p.placement.toWorld(-p.placement.closedLeaf.widthM/2,.34,0);exterior=prepareExteriorLeaf(leaf,tf.sourceToRender(q.x,q.z,q.y),frame.patchTransform(tile));}
 opened=true;active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:p.floor.floorY})},key=>angles.get(key)??0,true,()=>boxes);assert(active);
 // Exact native door-switch proof on two independently generated SEED owners.
 if(site.name==="Oakfield House"||site.name==="Valebrook House"){
  const fixture=(r:Parameters<typeof residenceRoomPendant>[2])=>residenceRoomPendant(p,tile,r,home.interiorId);
  const lamps=(r:Parameters<typeof fixture>[0])=>fixture(r)?.residenceLight?.roomKey===r.key;
  const switches=planDoorLightSwitches(p,home.interiorId,lamps);
  assert.deepEqual(planDoorLightSwitches(p,home.interiorId,lamps),switches);
  assert.equal(planDoorLightSwitches(p,home.interiorId,()=>false).length,0);
  assert.equal(planDoorLightSwitches({...p,mesh:{...p.mesh,roomLeaves:[]}},home.interiorId,lamps).length,0);
  const targets=rp.partitions.map(d=>d.rooms[1]);assert(targets.every(k=>switches.some(s=>s.roomKey===k)),JSON.stringify({targets,switches}));
  assert(new Set(switches.map(s=>s.roomKey)).size>=2);

  const circuitStream=createResidenceDressingStream(p,home.interiorId,()=>[],()=>{throw Error("no fake furniture");},fixture,true);
  const certified:typeof switches[number][]=[];
  for(const mounts of groupDoorSwitchMounts(switches)){
   for(const s of mounts){
    const reachable=certifyDoorSwitchStance(s,f=>{
      const actual=point(f.acrossM,f.inwardM,f.aboveFloorM),ground=world.ground(actual.x,actual.z,INSPECTION_BODY.radiusM,p.floor.floorY+.1);
      if(!ground)return undefined;if(!ground.walkable||Math.abs(ground.heightM-actual.y)>.03)return false;actual.y=ground.heightM;
      const body=world.clear(actual,actual,INSPECTION_BODY);if(body!==true)return body;
      const e={...f,aboveFloorM:f.aboveFloorM+1.68},eye=point(e.acrossM,e.inwardM,e.aboveFloorM-.025);
      return aimedDoorLightSwitch([s],f,e,s.centre,t=>world.clear(eye,point(t.acrossM,t.inwardM,t.aboveFloorM-.025),{...INSPECTION_BODY,radiusM:.025,heightM:.05})===true)!==undefined;
    });
    if(!reachable.value)continue;
    certified.push(reachable.value);
    const f=reachable.value.approach,e={...f,aboveFloorM:f.aboveFloorM+1.68},look={...s.centre};
    const eye=point(e.acrossM,e.inwardM,e.aboveFloorM-.025);
    const clear=(t:typeof e)=>world.clear(eye,point(t.acrossM,t.inwardM,t.aboveFloorM-.025),{...INSPECTION_BODY,radiusM:.025,heightM:.05})===true;
    // Its actual solid native jamb blocks a ray across the backing wall.
    const backing=roomDoorPoint(s.portal,s.along,-s.side*.14),front=roomDoorPoint(s.portal,s.along,s.side*.14);
    assert.equal(world.clear(point(front.x,front.z,s.centre.aboveFloorM),point(backing.x,backing.z,s.centre.aboveFloorM),{...INSPECTION_BODY,radiusM:.015,heightM:.03}),false,"actual backing wall");
    assert.equal(aimedDoorLightSwitch([reachable.value],f,e,look,clear)?.id,s.id,JSON.stringify({s,site}));
    assert(!aimedDoorLightSwitch([reachable.value],f,e,look,()=>false));
    assert(!aimedDoorLightSwitch([reachable.value],{...f,aboveFloorM:2.8},e,look,clear));
    assert(!aimedDoorLightSwitch([reachable.value],f,e,{...look,aboveFloorM:look.aboveFloorM+.7},clear));break;
   }
  }
  assert(targets.every(k=>certified.some(s=>s.roomKey===k)),JSON.stringify({targets,certified}));
  assert(rp.partitions.every(d=>certified.some(s=>s.doorKey===d.doorKey)),JSON.stringify({partitions:rp.partitions,certified}));
  const model=makeDoorSwitchGeometry(certified,(x,z,y)=>point(x,z,y));assert.equal(model.geometry.indices.length,certified.length*72);
  const off=doorSwitchColours(model,()=>false),on=doorSwitchColours(model,()=>true);assert.notDeepEqual(off,on);
  const [first,second]=targets;assert(first&&second&&first!==second);
  for(const [i,r] of rp.rooms.entries())for(let j=0;j<3;j++)
    circuitStream.update({acrossM:(r.lateral![0]+r.lateral![1])/2,inwardM:(r.near+r.far)/2,aboveFloorM:0},500+i*500+j*140,true,true);
  const actualLamp=(key:string)=>circuitStream.props.find(q=>q.residenceLight?.roomKey===key)?.residenceLight?.enabled;
  assert.equal(actualLamp(first),true);assert.equal(actualLamp(second),true);
  assert.equal(circuitStream.lightSwitches().find(q=>q.roomKey===second)?.enabled,true);
  assert(circuitStream.setRoomLight(first,false));assert.equal(circuitStream.lightSwitches().find(q=>q.roomKey===first)?.enabled,false);assert.equal(actualLamp(first),false);assert.equal(actualLamp(second),true);
  assert.equal(circuitStream.lightSwitches().find(q=>q.roomKey===second)?.enabled,true);
  assert(!circuitStream.setRoomLight(home.interiorId+"/foreign",false));
  assert(circuitStream.setRoomLight(second,false));assert(circuitStream.setRoomLight(first,true));
  assert.equal(circuitStream.lightSwitches().find(q=>q.roomKey===second)?.enabled,false);assert.equal(actualLamp(first),true);assert.equal(actualLamp(second),false);
  t.diagnostic(JSON.stringify({doorSwitches:certified.map(s=>({id:s.id,roomKey:s.roomKey,side:s.side,centre:s.centre,approach:s.approach})),triangles:model.geometry.indices.length/3}));
 }
 let lobby=at(start,0,1.2);
 if(rp.style==="H"){const rear=rp.circulation!.at(-1)!,z=(rear[1]+rear[3])/2;let pose=at(lobby,0,z);pose=at(pose,rear[0]+.65,z);pose=at(pose,rear[2]-.65,z);pose=at(pose,0,z);lobby=at(pose,0,1.2);}const hall=rp.style==="L"?rp.circulation!.at(-1)!:null,centre=hall?(hall[0]+hall[2])/2:0,lobbyEnd=rp.rooms[0].far;
 for(const door of rp.partitions){
  const mid=(door.opening.left+door.opening.right)/2;
  const privateRoom=rp.rooms.find(r=>r.id===door.rooms[1])!,inside=(q:{x:number;z:number})=>q.x>=privateRoom.lateral![0]&&q.x<=privateRoom.lateral![1]&&q.z>=privateRoom.near&&q.z<=privateRoom.far;
  const sign=inside(roomDoorPoint(door,mid,-.65))?1:-1;
  const common=roomDoorPoint(door,mid,sign*.65),target=roomDoorPoint(door,mid,-sign*1.35);
  let before=lobby;
  if(hall){before=at(before,0,lobbyEnd-.65);before=at(before,centre,lobbyEnd-.65);}
  if(door.axis==="x")before=at(before,centre,mid);
  else {before=at(before,0,door.z-.90);before=at(before,mid,door.z-.90);}
  if(coupled){const l=p.placement.fromWorld({...frame.renderToSource(before.feet.x/M,before.feet.z/M),y:before.feet.y}),face=roomDoorPoint(door,mid,0),dx=face.x-l.acrossM,dz=face.z-l.inwardM,len=Math.hypot(dx,dz);assert.equal(selectReachableRoomDoor(rp.partitions,l,{acrossM:l.acrossM+dx/len,inwardM:l.inwardM+dz/len},0,()=>false,q=>world.clear(before.feet,point(q.x,q.z),INSPECTION_BODY)===true)?.doorKey,door.doorKey);}
  before=at(before,common.x,common.z);
  assert(walk(before,point(target.x,target.z)).gap>.8,"unopened private door blocks");
  const coords=roomDoorCoordinates(door,{acrossM:common.x,inwardM:common.z});
  angles.set(door.doorKey,startRoomHinge(coords.normal,coords.plane).target);
  const entered=at(before,target.x,target.z),back=at(entered,common.x,common.z);angles.clear();
  let retreat=back;
  if(door.axis==="x")retreat=at(retreat,centre,mid);
  else {retreat=at(retreat,mid,door.z-.90);retreat=at(retreat,0,door.z-.90);}
  if(hall){retreat=at(retreat,centre,lobbyEnd-.65);retreat=at(retreat,0,lobbyEnd-.65);}
  retreat=at(retreat,0,1.2);assert(walk(retreat,start.feet).gap<.09);
 }
 t.diagnostic(JSON.stringify({site,zone:layoutFacts.zone,source:home.interiorId,owner:home.ownerId,tile:tile.key,door:plan.door,stance:plan.candidates[0],footY:insideY,actualStyle:rp.style,circulation:rp.circulation,rooms:rp.rooms,partitions:rp.partitions,retained:old.map(r=>({id:r.id,kind:r.recipe.key,center:r.centerM})),fixtures:props.map(r=>({room:r.roomKey,kind:r.recipe.key,center:r.centerM}))}));
});
