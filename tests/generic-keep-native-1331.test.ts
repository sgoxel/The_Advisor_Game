import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {readFile} from "node:fs/promises";
const cases=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Gar Keep",x:-44907.05476478573,z:15098.24239143859},
 {seed:"ADVISOR-0126-KERRAN",name:"Alderwick Tower",x:-30821.994365089144,z:14947.845005389965},
] as const;
if(isMainThread){
 for(const sample of cases)test(`actual ${sample.seed} ${sample.name}: generic native keep portal and all three floors`,async t=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:sample});const receipt=await new Promise((resolve,reject)=>{worker.once("message",resolve);worker.once("error",reject);worker.once("exit",code=>{if(code!==0)reject(Error("worker "+code));});});t.diagnostic(JSON.stringify(receipt));
 });
}else{
 const sample=workerData as typeof cases[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=sample.seed;
 const [{featuresFor,finalSurfaceAt,WORLD_SEED},{inspectionTile,inspectionHalo},{inspectionEntryPlanAt,beginDoorInspection},
  {planNativeKeepInterior,genericKeepDoorProjection,KEEP_PILOT},{certifiedChateauOwner},{buildResidenceTileShell,planResidencePrewarmShell},{buildResidenceWalkContact},
  {captureInspectionTileSource},{buildInspectionNativeIndex},{createInspectionNativeWorld},{inspectDoorMode},{LazySimulation},
  {INSPECTION_BODY,stepInspection},{LocalRenderFrame},{CANONICAL_METRES_PER_SOURCE_UNIT:M},{createKeepFloorDressing},{retainResidenceLeaf,prepareExteriorLeaf,residenceLeafDrawSwap},{sourceUnitsPerMetreAt,metresToSource},{buildResidenceEntryPlan},{startRoomHinge,advanceRoomHinge}]=await Promise.all([
   import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/inspection-entry-target.ts"),import("../src/keep-native-plan.ts"),import("../src/chateau-native-plan.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-walk-contact.ts"),import("../src/inspection-detail-cache.ts"),import("../src/inspection-native-index.ts"),import("../src/inspection-native-world.ts"),import("../src/debug-mode.ts"),import("../src/simulation.ts"),import("../src/inspection-locomotion.ts"),import("../src/render-frame.ts"),import("../src/planet.ts"),import("../src/keep-floor-dressing.ts"),import("../src/residence-detail-leaf.ts"),import("../src/physical-scale.ts"),import("../src/residence-entry-plan.ts"),import("../src/residence-door-hinge.ts")]);
 assert.equal(WORLD_SEED,sample.seed);const tile=inspectionTile(sample.x,sample.z)!,feature=featuresFor(tile).find(f=>f.kind==="keep"&&f.name===sample.name);assert(feature);
 assert(feature.code!==KEEP_PILOT.id&&!certifiedChateauOwner(feature.code));
 const generic=genericKeepDoorProjection(WORLD_SEED,feature);assert(generic);assert(!genericKeepDoorProjection(WORLD_SEED,{...feature,entranceX:feature.x,entranceZ:feature.z}));assert(!genericKeepDoorProjection(WORLD_SEED,{...feature,ownerId:feature.code+"/RESIDENT/0"}));assert(!genericKeepDoorProjection("OTHER-SEED",feature));
 const keep=planNativeKeepInterior(WORLD_SEED,tile,feature);assert(keep?.projected);assert.deepEqual(keep.projected,generic);
 const plan=inspectionEntryPlanAt({x:feature.x,z:feature.z});assert(plan.kind==="door"&&plan.code===feature.code);assert.deepEqual(plan.door,{x:generic.x,z:generic.z});
 const doorX=generic.across,tiles=new Map<string,typeof tile>();
 for(const p of [...plan.candidates,{x:feature.x,z:feature.z},...[-6.9,0,6.9].flatMap(x=>[.2,6,12].map(z=>keep.toWorld(x,z,0)))])for(const q of inspectionHalo(inspectionTile(p.x,p.z)!)!)tiles.set(q.key,q);
 type TileGeometry=import("../src/geometry-core.ts").TileGeometry;type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};type Native=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let data:P|undefined,owner:TileGeometry|undefined;const indices=new Map<string,Native>(),before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){data=p;}}});
 globalThis.fetch=async input=>{const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(u.protocol!=="file:")throw Error("CPU test offline");return new Response(await readFile(u));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [id,q] of tiles){data=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=data as P|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(c);const i=buildInspectionNativeIndex(...c.layerArgs);assert(i);indices.set(id,i);if(id===tile.key)owner=p.data;}}finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(owner);const source=owner.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.keepInteriorPilot&&source.closedLeafDetailRange&&source.hasWindowOpenings);assert.equal(source.entranceAcrossM,doorX);assert.equal(source.entranceX,generic.x);assert.equal(source.entranceZ,generic.z);assert.equal(source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0],30);const leaf=retainResidenceLeaf(owner.detail,source.closedLeafDetailRange);assert(leaf);
 const leaves=owner.residenceInteriorSources!.flatMap(s=>s.closedLeafDetailRange?[[...s.closedLeafDetailRange,s.interiorId] as const]:[]).sort((a,b)=>a[0]-b[0]);
 const swap=residenceLeafDrawSwap(owner.detail.indices,leaves,source);assert(swap&&swap.leaf.length===30);
 const [begin,end]=source.closedLeafDetailRange;
 assert.deepEqual(swap.leaf,owner.detail.indices.slice(begin,end));
 assert.deepEqual(swap.remainder,new Uint32Array([...owner.detail.indices.slice(0,begin),...owner.detail.indices.slice(end)]));
 if(sample.seed==="ADVISOR-0126-ALDERWICK"){
   assert.equal(owner.detail.indices.length,30);assert.equal(leaves.length,1);assert.equal(swap.mode,"hide-exclusive-keep-detail");
   assert(!residenceLeafDrawSwap(owner.detail.indices,leaves,{...source,keepInteriorPilot:undefined}));
   assert(!residenceLeafDrawSwap(owner.detail.indices,leaves,{...source,entranceAcrossM:undefined}));
   assert(!residenceLeafDrawSwap(owner.detail.indices,leaves,{...source,closedLeafDetailRange:[3,30]}));
   assert(!residenceLeafDrawSwap(owner.detail.indices,leaves,{...source,ownerId:source.interiorId+"/RESIDENT/0"}));
   assert(!residenceLeafDrawSwap(owner.detail.indices,[[0,30,"foreign"]],source));
   assert(!residenceLeafDrawSwap(owner.detail.indices,[[0,30,source.interiorId],[0,30,"other"]],source));
 }else{assert.equal(owner.detail.indices.length,270);assert.equal(swap.remainder.length,240);assert.equal(swap.mode,"replace-index-range");}
 const access=new LazySimulation().residenceCameraAccess(undefined,source);assert(!access.ok);assert.equal(inspectDoorMode(access.ok,false,true),"denied");assert.equal(inspectDoorMode(access.ok,true,true),"debug");
 const all=[...tiles.values()].flatMap(q=>featuresFor(q));
 // Actual path owned by the same plot, with projected front endpoint, not a
 // new decorative rectangle ending inside masonry. If no legal approach was
 // emitted, the genuine dry native route from the normal stance still decides.
 const pathRecord=all.find(q=>q.kind==="path"&&q.code.endsWith(feature.code.slice(feature.code.indexOf("/"+WORLD_SEED+"/v4/"))));
 if(pathRecord){assert(pathRecord.serviceEntrancePath&&pathRecord.widthM===1.2&&pathRecord.length&&pathRecord.yawRad!==undefined);const u=sourceUnitsPerMetreAt(feature.z),dx=(pathRecord.x-generic.x)/u.x,dz=(pathRecord.z-generic.z)/u.z;assert(Math.abs(Math.hypot(dx,dz)-pathRecord.length/metresToSource(1)/2)<.02);}
 const frame=new LocalRenderFrame(plan.door.x,plan.door.z),project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let angle=0;let opened=false,active:ReturnType<typeof buildResidenceWalkContact>,exterior:ReturnType<typeof prepareExteriorLeaf>;
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===source.interiorId,activeResidenceLeaf:b=>opened&&exterior?exterior.solidsAt(angle,b):[],activeResidence:()=>active});
 const first=beginDoorInspection(plan,frame,world);assert(first?.grounded);let pose=first;
 const seam=(b:number)=>{const p=project(keep.toWorld(doorX,b,0));return world.portalSurfacePoint(p.x,p.z)?.heightM;};const outsideY=seam(-.2),insideY=seam(.2);assert(outsideY!==undefined&&insideY!==undefined);
 const nativeExterior={tile,serial:1,sourceId:source.interiorId,geometry:leaf};
 assert(!buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY}));assert(!buildResidenceTileShell(tile,WORLD_SEED,{...source,entranceAcrossM:doorX+.1},{outsideY,insideY},{nativeExterior}));
 const descriptor=buildResidenceEntryPlan(WORLD_SEED,source);assert(descriptor);
 const warm=planResidencePrewarmShell(tile,WORLD_SEED,source,descriptor);assert(warm?.storeys===3&&warm.stairs.length===2,"ordinary prewarm must admit the same native keep before final installation");
 assert(!planResidencePrewarmShell(tile,WORLD_SEED,{...source,entranceAcrossM:doorX+.1},descriptor));
 assert(!planResidencePrewarmShell(tile,WORLD_SEED,{...source,closedLeafDetailRange:undefined},descriptor));
 assert(!planResidencePrewarmShell(tile,WORLD_SEED,{...source,closedLeafDetailRange:[-1,29]},descriptor));
 assert(!planResidencePrewarmShell(tile,"OTHER-SEED",source,descriptor));
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{groundFloorRenderLiftM:.035,nativeExterior,requireNativeExterior:true});assert(p?.shell.storeys===3);
 assert.deepEqual(warm,p.shell,"prewarm and actual native shell must be identical");
 const tf=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),pivot=p.placement.toWorld(-p.placement.closedLeaf.widthM/2,.34,0);exterior=prepareExteriorLeaf(leaf,tf.sourceToRender(pivot.x,pivot.z,pivot.y),frame.patchTransform(tile));assert(exterior);
 const point=(a:number,b:number,y=0)=>project(p.placement.toWorld(a,b,y)),local=()=>p.placement.fromWorld({...frame.renderToSource(pose.feet.x/M,pose.feet.z/M),y:pose.feet.y});
 const move=(a:number,b:number,max=900)=>{const end=point(a,b),distance=()=>Math.hypot(pose.feet.x-end.x,pose.feet.z-end.z);for(let k=0;k<max&&distance()>.075;k++){pose=stepInspection({...pose,yaw:Math.atan2(end.x-pose.feet.x,pose.feet.z-end.z)},{forward:true,back:false,left:false,right:false},1/60,world);assert(pose.feet.y>=p.floor.floorY-.05);}for(let k=0;k<60&&!pose.grounded;k++)pose=stepInspection(pose,{forward:false,back:false,left:false,right:false},1/60,world);return distance();};
 assert(move(0,1.2,150)>.7);assert(move(0,-.52,150)<.095);opened=true;active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local(x,z){return p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:0});}},undefined,true);assert(active);
 const initial=local(),depth=.34,left=-p.placement.closedLeaf.widthM/2,width=p.placement.closedLeaf.widthM;
 let hinge=startRoomHinge(initial.inwardM,depth);
 for(let i=0;i<35;i++){const pos=local();hinge=advanceRoomHinge(hinge,1/30,{across:pos.acrossM-left,depth:pos.inwardM-depth,dx:0,dz:0,radius:INSPECTION_BODY.radiusM*Math.SQRT2},width);angle=hinge.angle;}
 assert.equal(angle,86,"actual authored leaf must animate open, not a synthetic fixed-angle substitute");
 const at=(a:number,b:number,h:number)=>{const gap=move(a,b);assert(gap<.095,JSON.stringify({target:[a,b,h],gap,actual:local()}));assert(pose.grounded&&Math.abs(local().aboveFloorM-h)<.08,JSON.stringify({target:[a,b,h],actual:local()}));};
 at(0,1.6,0);const centre=-doorX,aisle=3.72;at(centre,aisle,0);
 // The true cross-aisle lies beyond the front turret (3.2 + standing body
 // radius); approach the stair from its bottom landing, not its side face.
 const landing=(x:number,y:number,rise:number)=>{const gap=move(x,aisle),h=local().aboveFloorM;assert(gap<.095&&pose.grounded&&(Math.abs(h-y)<.08||Math.abs(h-y-rise)<.08),JSON.stringify({target:[x,aisle,y],gap,actual:local()}));};
 for(const stair of p.shell.stairs){const x=(stair.opening[0]+stair.opening[2])/2,y=p.shell.floors[stair.fromLevel].yM,next=p.shell.floors[stair.toLevel].yM;landing(x,y,stair.riseM);at(x,stair.endZM+.6,next);at(centre,stair.endZM+.6,next);if(stair.toLevel+1<p.shell.storeys)at(centre,aisle,next);}
 for(const stair of [...p.shell.stairs].reverse()){const x=(stair.opening[0]+stair.opening[2])/2,y=p.shell.floors[stair.fromLevel].yM,next=p.shell.floors[stair.toLevel].yM;at(x,stair.endZM+.6,next);landing(x,y,stair.riseM);at(centre,aisle,y);if(stair.fromLevel>0)at(centre,stair.endZM+.6,y);}
 at(0,1.6,0);at(0,-1.2,0);opened=false;angle=0;active=undefined;assert(move(0,1.2,150)>.7);
 let approved=false;const stream=createKeepFloorDressing(p,tile,source,()=>approved);assert(stream);assert.equal(stream.update({acrossM:0,inwardM:2,aboveFloorM:0},0,true).length,0);approved=true;
 const {roomBounce}=await import("../src/residence-room-bounce.ts");
 const counts=[];let bounceFixtures=0;for(const floor of p.shell.floors){const rows=stream.update({acrossM:0,inwardM:2,aboveFloorM:floor.yM},400+floor.level*300,true),key=stream.activeRoom({acrossM:0,inwardM:2,aboveFloorM:floor.yM});assert(key);const own=rows.filter(r=>r.id.startsWith(key)),lamps=own.filter(r=>r.residenceLight);assert.equal(lamps.length,4);counts.push(own.length);
  for(const fixture of lamps){const lamp={...fixture,residenceLight:{...fixture.residenceLight!,enabled:true}};const draw={plan:p.shell,placement:p.placement},f=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
   const bounce=roomBounce(draw,feature.code,lamp,f,{packet:p,source});assert(bounce&&bounce.gain[0]>.2&&bounce.gain[0]<=.88);bounceFixtures++;
   assert(!roomBounce(draw,feature.code,lamp,f));assert(!roomBounce(draw,feature.code,lamp,f,{packet:p,source:{...source,interiorId:"other"}}));
   assert(!roomBounce(draw,feature.code,{...lamp,residenceLight:{...lamp.residenceLight,enabled:false}},f,{packet:p,source}));
  }
 }assert.equal(bounceFixtures,12);
 parentPort!.postMessage({sample,owner:feature.code,tile:tile.key,projected:generic,path:pathRecord?.code??null,tiles:indices.size,storeys:p.shell.storeys,lights:12,counts,return:local(),mode:"native Debug-only lock preserved"});
}
