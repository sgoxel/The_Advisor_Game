import assert from "node:assert/strict";
import test from "node:test";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {readFile} from "node:fs/promises";
const cases=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"The Hungry Pony",x:-49741.55308581757,z:11597.482725063695,negative:{x:-48955.12582917374,z:11614.671634287151}},
 {seed:"ADVISOR-0126-KERRAN",name:"The Silver Barrel",x:-37448.67169055249,z:20919.804050838473,negative:{x:-30519.308664286702,z:15376.296735969087}},
] as const;
if(isMainThread){
 for(const sample of cases)test("actual native city inn "+sample.seed+" "+sample.name+" has lawful two-floor route",async t=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:sample});
  const receipt=await new Promise((resolve,reject)=>{worker.once("message",resolve);worker.once("error",reject);worker.once("exit",code=>{if(code!==0)reject(Error("worker "+code));});});t.diagnostic(JSON.stringify(receipt));
 });
}else{
 const sample=workerData as typeof cases[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=sample.seed;
 const [{featuresFor,finalSurfaceAt,WORLD_SEED},{inspectionTile,inspectionHalo},{inspectionEntryPlanAt,beginDoorInspection},
  {residenceInteriorSource,residenceDoorReach},{buildResidenceTileShell,planResidencePrewarmShell},{buildResidenceWalkContact},
  {captureInspectionTileSource},{buildInspectionNativeIndex},{createInspectionNativeWorld},{inspectDoorMode},{LazySimulation},
  {INSPECTION_BODY,stepInspection},{LocalRenderFrame},{CANONICAL_METRES_PER_SOURCE_UNIT:M},{buildResidenceEntryPlan},
  {retainResidenceLeaf,prepareExteriorLeaf,splitResidenceDetailLeaf},{startRoomHinge,advanceRoomHinge},{sourceUnitsPerMetreAt},{buildPropForTest}]=await Promise.all([
   import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/inspection-entry-target.ts"),import("../src/residence-interior-source.ts"),
   import("../src/residence-tile-shell.ts"),import("../src/residence-walk-contact.ts"),import("../src/inspection-detail-cache.ts"),import("../src/inspection-native-index.ts"),
   import("../src/inspection-native-world.ts"),import("../src/debug-mode.ts"),import("../src/simulation.ts"),import("../src/inspection-locomotion.ts"),
   import("../src/render-frame.ts"),import("../src/planet.ts"),import("../src/residence-entry-plan.ts"),import("../src/residence-detail-leaf.ts"),import("../src/residence-door-hinge.ts"),import("../src/physical-scale.ts"),import("../src/geometry.ts")]);
 assert.equal(WORLD_SEED,sample.seed);
 const tile=inspectionTile(sample.x,sample.z)!,f=featuresFor(tile).find(f=>f.kind==="service"&&f.service==="inn"&&f.name===sample.name);assert(f?.ownerId&&f.serviceEntrance);
 const deniedTile=inspectionTile(sample.negative.x,sample.negative.z)!,denied=featuresFor(deniedTile).find(q=>q.kind==="service"&&q.service==="inn");assert(denied?.serviceEntrance&&Math.abs(denied.serviceEntrance.wallYaw)>1);
 assert.equal(residenceInteriorSource(denied,2),undefined);assert.equal(inspectionEntryPlanAt(denied).kind,"unavailable");
 const sourcePlan=residenceInteriorSource(f,tile.size);assert(sourcePlan?.innInteriorPilot);
 assert.equal(residenceInteriorSource({...f,serviceEntrance:{...f.serviceEntrance,x:1.8}},2),undefined);
 assert.equal(residenceInteriorSource(f,16),undefined);assert.equal(residenceInteriorSource({...f,ownerId:undefined},2),undefined);
 const plan=inspectionEntryPlanAt(f);assert(plan.kind==="door"&&plan.code===f.code);assert.deepEqual(plan.door,{x:f.entranceX,z:f.entranceZ});
 const u=sourceUnitsPerMetreAt(f.z),c=Math.cos(f.yawRad!),s=Math.sin(f.yawRad!),at=(a:number,b:number)=>({x:plan.door.x+(a*c-b*s)*u.x,z:plan.door.z+(-a*s-b*c)*u.z});
 const tiles=new Map<string,typeof tile>();for(const q of [...plan.candidates,f,at(0,-4),at(0,0),at(0,6),at(7.5,.6),at(7.5,5),at(0,10),at(0,17)])for(const t of inspectionHalo(inspectionTile(q.x,q.z)!)!)tiles.set(t.key,t);
 type TileGeometry=import("../src/geometry-core.ts").TileGeometry;type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};type Native=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let data:P|undefined,owner:TileGeometry|undefined;const indices=new Map<string,Native>(),oldFetch=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){data=p;}}});globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [id,q] of tiles){data=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=data as P|undefined;assert(p?.data&&p.natural,p?.error);const captured=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(captured);const index=buildInspectionNativeIndex(...captured.layerArgs);assert(index);indices.set(id,index);if(id===tile.key)owner=p.data;}}
 finally{globalThis.fetch=oldFetch;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(owner);const source=owner.residenceInteriorSources?.find(q=>q.interiorId===f.code);assert(source?.innInteriorPilot&&source.closedLeafDetailRange);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(f.ownerId);assert.equal(identity?.role,"innkeeper");assert.equal(identity?.workplace,f.ownerId.replace("/RESIDENT/0","/SERVICE/INN"));
 assert(sim.residenceCameraAccess(f.ownerId,source).ok);assert(!sim.residenceCameraAccess(undefined,source).ok);assert(!sim.residenceCameraAccess(f.ownerId.replace("/RESIDENT/0","/RESIDENT/1"),source).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...source,entranceX:source.entranceX+.01}).ok);assert(!sim.residenceCameraAccess(f.ownerId,{...source,innInteriorPilot:undefined}).ok);
 assert.equal(inspectDoorMode(false,false,true),"denied");assert.equal(inspectDoorMode(false,true,true),"debug");
 const leaf=retainResidenceLeaf(owner.detail,source.closedLeafDetailRange);assert(leaf&&leaf.indices.length===30);
 const leaves=owner.residenceInteriorSources!.flatMap(s=>s.closedLeafDetailRange?[[...s.closedLeafDetailRange,s.interiorId] as const]:[]).sort((a,b)=>a[0]-b[0]);
 const split=splitResidenceDetailLeaf(owner.detail.indices,leaves,source.interiorId);assert(split?.leaf.length===30&&split.remainder.length>0,"the unchanged stock sign remains in the detail mesh");
 const frame=new LocalRenderFrame(plan.door.x,plan.door.z),project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let open=false,angle=0,active:ReturnType<typeof buildResidenceWalkContact>,motion:ReturnType<typeof prepareExteriorLeaf>;
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>open&&q.key===tile.key&&id===source.interiorId,activeResidenceLeaf:b=>open&&motion?motion.solidsAt(angle,b):[],activeResidence:()=>active});
 const floor=(b:number)=>{const q=project({...at(0,b),y:0});return world.portalSurfacePoint(q.x,q.z)?.heightM;};const outsideY=floor(-.2),insideY=floor(.2);assert(outsideY!==undefined&&insideY!==undefined);
 const descriptor=buildResidenceEntryPlan(WORLD_SEED,source);assert(descriptor);
 const warm=planResidencePrewarmShell(tile,WORLD_SEED,source,descriptor);assert(warm?.storeys===2&&warm.stairs.length===1);assert(!planResidencePrewarmShell(tile,WORLD_SEED,{...source,entranceAcrossM:source.entranceAcrossM!+.01},descriptor));
 const exterior={tile,sourceId:source.interiorId,serial:1,geometry:leaf};
 const seam={outsideY,insideY};assert(!buildResidenceTileShell(tile,WORLD_SEED,source,seam));assert(!buildResidenceTileShell(tile,WORLD_SEED,source,seam,{nativeExterior:{...exterior,serial:0}}));
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,seam,{groundFloorRenderLiftM:.035,nativeExterior:exterior,requireNativeExterior:true});assert(p?.shell.storeys===2);assert.deepEqual(warm,p.shell);
 const {planInnCommonDecor}=await import("../src/inn-common-decor.ts"),{residenceActualPlane}=await import("../src/residence-room-light.ts"),{selectThemedRenderProps,THEMED_PROP_BUDGETS}=await import("../src/themed-render-budget.ts");
 const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:f.code},grant=sim.residenceCameraAccess(f.ownerId,source);
 assert(grant.ok&&"service" in grant&&grant.service==="inn");
 const decor=planInnCommonDecor(tile,p,source,stamp,stamp,grant);assert(decor);assert.equal(decor.decor.length,3);assert.equal(decor.visual.serial,1);
 assert.deepEqual(decor,planInnCommonDecor(tile,p,source,stamp,stamp,grant),"native slot recipes and world locations deterministic");
 assert(!planInnCommonDecor(tile,p,source,stamp,{...stamp,serial:2},grant));assert(!planInnCommonDecor(tile,p,source,stamp,{...stamp,seed:"foreign"},grant));
 assert(!planInnCommonDecor(tile,p,source,stamp,{...stamp,interiorId:f.code+"/wrong"},grant));assert(!planInnCommonDecor(tile,p,source,stamp,stamp,{...grant,actor:f.ownerId+"/wrong"}));
 assert(!planInnCommonDecor(tile,p,{...source,innInteriorPilot:undefined},stamp,stamp,grant));
 assert(!planInnCommonDecor(tile,p,{...source,entranceX:source.entranceX+.01},stamp,stamp,grant));
 assert(!planInnCommonDecor(tile,p,{...source,closedLeafDetailRange:undefined},stamp,stamp,grant));
 assert(!planInnCommonDecor(tile,p,source,stamp,stamp,{...grant,portal:grant.portal+"/wrong"}));
 const decorFrame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const separated=(a:{x0:number;x1:number;z0:number;z1:number},b:typeof a,gap=0)=>a.x1+gap<=b.x0||a.x0-gap>=b.x1||a.z1+gap<=b.z0||a.z0-gap>=b.z1;
 for(const row of decor.decor){
  assert(row.bounds.x1<-1.2&&row.bounds.z0>2);assert(row.recipe.physics==="static-dressing");
  assert(decor.exclusions.every(e=>separated(row.bounds,e.bounds)),"front, corridor, stair and perimeter stay clear");
  assert(decor.decor.every(q=>q===row||separated(row.bounds,q.bounds,.06)),"no overlapping furniture");
  for(const x of [row.bounds.x0,(row.bounds.x0+row.bounds.x1)/2,row.bounds.x1])for(const z of [row.bounds.z0,(row.bounds.z0+row.bounds.z1)/2,row.bounds.z1])assert(residenceActualPlane(p,decorFrame,x,z,0,true),"all nine actual supported footprint samples");
  assert.equal(row.prop.y,p.floor.floorY+row.centerM[1]+decor.lift);
 }
 const selected=selectThemedRenderProps(decor.decor.map(row=>({id:row.id,group:row.recipe.variantId,distanceM:8,triangles:row.recipe.maxTriangles})),"low");
 assert.equal(selected.selected.length,3);assert.equal(selected.limits,THEMED_PROP_BUDGETS.low);assert(selected.submittedTriangles<=720);assert(selected.groups<=3);
 assert(!decor.visual.residenceLightRoom&&decor.visual.props.every(v=>!v.residenceLight),"no light or residence/guest state");
 const [l,n,r,end]=p.shell.floors[0].panels[0];assert(Math.abs(r-l-16.4)<1e-8&&n===0&&end===18.7&&p.shell.roomPlan?.rooms[0].purpose==="shared-living");
 const {planInnCommonPresentation}=await import("../src/inn-common-pendants.ts"),{selectResidenceLight,residenceRoomPendant}=await import("../src/residence-room-light.ts");
 const presentation=planInnCommonPresentation(tile,p,source,stamp,stamp,grant);assert(presentation);assert.equal(presentation.mounts.length,4);
 assert(!("setRoomLight" in presentation)&&!("lightSwitches" in presentation),"no residential controls or state");
 assert(!planInnCommonPresentation(tile,p,source,stamp,{...stamp,serial:2},grant));assert(!planInnCommonPresentation(tile,p,source,stamp,stamp,{...grant,actor:grant.actor+"/wrong"}));
 const current={installed:stamp,opened:stamp,authorized:true},roof=p.shell.floors[1].yM-p.shell.slabThicknessM;
 const table=decor.decor.find(v=>v.recipe.key==="trestle-table");assert(table&&table.yawRad===0);
 const mountPoints=presentation.mounts.map((m,i)=>{
   const [a,b,c,e]=m.rect,at=p.placement.fromWorld(m.lamp),x=at.acrossM,z=at.inwardM;
   const [wantX,wantZ]=i===2?[table.centerM[0],table.centerM[2]]:[(a+c)/2,(b+e)/2];
   assert(Math.abs(x-wantX)<.001&&Math.abs(z-wantZ)<.001&&Math.abs(at.aboveFloorM+.16-roof)<.001);
   const light=m.lamp.residenceLight!;assert.equal(light.rangeM,3);
   const clear=Math.min(x-a,c-x,z-b,e-z)-.12;
   assert(light.rangeM*Math.sin(light.outerConeDeg*Math.PI/180)<=clear+1e-8,"bounded horizontal reach even below floor");
   const previous=residenceRoomPendant(p,tile,{key:m.key,storey:0,rect:m.rect,floorYM:0},source.interiorId)!;
   assert.equal(light.intensity,previous.residenceLight!.intensity);assert.deepEqual(light.color,previous.residenceLight!.color);
   const [sl,sn,sr,sf]=p.shell.stairs[0].opening;assert(x+.14<sl||x-.14>sr||z+.14<sn||z-.14>sf);
   for(const dx of [-.14,0,.14])for(const dz of [-.14,0,.14]){assert(residenceActualPlane(p,decorFrame,x+dx,z+dz,0,true));assert(residenceActualPlane(p,decorFrame,x+dx,z+dz,roof,false));}
   return {acrossM:x,inwardM:z,aboveFloorM:0,grounded:true};
 });
 const [sl,sn,sr,sf]=p.shell.stairs[0].opening;assert(!residenceActualPlane(p,decorFrame,(sl+sr)/2,(sn+sf)/2,roof,false));
 const spacing=[[0,1],[0,2],[1,3],[2,3]].map(([i,j])=>Math.hypot(mountPoints[i].acrossM-mountPoints[j].acrossM,mountPoints[i].inwardM-mountPoints[j].inwardM));assert(spacing.every(d=>d<10));
 const firstVisual=presentation.sourceAt(mountPoints[0],current);assert(firstVisual&&firstVisual.props.length===7);
 const allActive=new Set(firstVisual.props.map(v=>v.id));
 for(const [i,q] of mountPoints.entries()){
   const selected=presentation.sourceAt(q,current),m=presentation.mounts[i];assert(selected?.residenceLightRoom===m.key);
   assert.equal(selected.props,firstVisual.props,"same existing shared source, no regeneration on quadrant change");
   assert.equal(selectResidenceLight(selected.props,selected.residenceLightRoom,allActive)?.id,m.lamp.id);
   assert(!selectResidenceLight(selected.props,selected.residenceLightRoom,new Set()));
   assert(!selectResidenceLight(selected.props,"wrong-region",allActive));
   assert(!selectResidenceLight(selected.props.map(v=>v.id===m.lamp.id?{...v,residenceLight:{...v.residenceLight!,enabled:false}}:v),selected.residenceLightRoom,allActive));
 }
 for(const bad of [{...current,authorized:false},{...current,opened:{...stamp,serial:2}},{...current,installed:{...stamp,seed:"wrong"}},{...current,opened:{...stamp,interiorId:f.code+"/wrong"}}])assert(!presentation.sourceAt(mountPoints[0],bad));
 for(const bad of [{...mountPoints[0],grounded:false},{...mountPoints[0],aboveFloorM:p.shell.floors[1].yM},{...mountPoints[0],inwardM:0},{...mountPoints[0],acrossM:r+.1},{...mountPoints[0],inwardM:NaN}])assert(!presentation.sourceAt(bad,current));
 const {themedArtGeometry,themedArtId}=await import("../src/themed-art-geometry.ts");
 // Match the actual renderer: emitter at model Y-.12, shared ENU metric,
 // pinned linear falloff and inner cone .82 of outer. Probe the real upward
 // table plank triangle vertices/centroids, not the gap at its centre.
 const factor=(lamp:typeof presentation.mounts[number]["lamp"],x:number,z:number,y:number)=>{
   const world=p.placement.toWorld(x,z,y),q=decorFrame.sourceToRender(world.x,world.z,world.y),o=decorFrame.sourceToRender(lamp.x,lamp.z,lamp.y-.12),light=lamp.residenceLight!;
   const dx=(q.x-o.x)*M,dy=(o.y-q.y)*M,dz=(q.z-o.z)*M,d=Math.hypot(dx,dy,dz),angle=Math.atan2(Math.hypot(dx,dz),dy)*180/Math.PI;
   const radial=Math.max(0,1-d/light.rangeM),outer=Math.cos(light.outerConeDeg*Math.PI/180),inner=Math.cos(light.outerConeDeg*.82*Math.PI/180),u=Math.max(0,Math.min(1,(Math.cos(angle*Math.PI/180)-outer)/(inner-outer)));
   return {radial,spot:u*u*(3-2*u),angle,d};
 };
 const floorFactors=mountPoints.map((q,i)=>factor(presentation.mounts[i].lamp,q.acrossM,q.inwardM,decor.lift));
 assert(floorFactors.every(v=>v.radial>.26&&v.spot>.999),"native directly-under-lamp visible floor receives nontrivial radial light");
 const tableArt=themedArtGeometry(table.prop.art);assert(tableArt);
 const tableLamp=presentation.mounts[2].lamp,oldLamp=residenceRoomPendant(p,tile,{key:presentation.mounts[2].key,storey:0,rect:presentation.mounts[2].rect,floorYM:0},source.interiorId)!;
 const tabletopFactors:ReturnType<typeof factor>[]=[];
 for(let i=0;i<tableArt.positions.length;i+=9){
   if(![0,3,6].every(j=>Math.abs(tableArt.positions[i+j+1]-.5)<1e-8&&tableArt.normals[i+j+1]>.99))continue;
   const points=[0,3,6].map(j=>[tableArt.positions[i+j],tableArt.positions[i+j+1],tableArt.positions[i+j+2]]);
   points.push([0,1,2].map(k=>points.reduce((v,q)=>v+q[k],0)/3));
   for(const q of points){
     const x=table.centerM[0]+q[0]*tableArt.sizeM[0],y=table.centerM[1]+q[1]*tableArt.sizeM[1]+decor.lift,z=table.centerM[2]+q[2]*tableArt.sizeM[2];
     const previous=factor(oldLamp,x,z,y),next=factor(tableLamp,x,z,y);assert.equal(previous.radial,0,"prior native tabletop beyond old radius");assert(next.radial>.45&&next.spot>.999,"actual top plank lies within useful native spot");tabletopFactors.push(next);
   }
 }
 assert.equal(tabletopFactors.length,32,"all eight actual upward plank triangles and centroids");

 const actualArt=firstVisual.props.map(v=>{const art=themedArtGeometry(v.art);assert(art);return {id:v.id,group:themedArtId(v.art),distanceM:8,triangles:art.triangles};});
 const combined=selectThemedRenderProps(actualArt,"low");assert.equal(combined.selected.length,7);assert.equal(combined.limits,THEMED_PROP_BUDGETS.low);assert(combined.submittedTriangles<=1152);assert(combined.groups<=5);

 const tf=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),pivot=p.placement.toWorld(-p.placement.closedLeaf.widthM/2,.34,0);motion=prepareExteriorLeaf(leaf,tf.sourceToRender(pivot.x,pivot.z,pivot.y),frame.patchTransform(tile));
 const point=(a:number,b:number,y=0)=>project(p.placement.toWorld(a,b,y));const first=beginDoorInspection(plan,frame,world);assert(first?.grounded);let pose=first;
 const local=()=>p.placement.fromWorld({...frame.renderToSource(pose.feet.x/M,pose.feet.z/M),y:pose.feet.y});
 const move=(a:number,b:number,max=900)=>{const target=point(a,b),dist=()=>Math.hypot(pose.feet.x-target.x,pose.feet.z-target.z);for(let k=0;k<max&&dist()>.075;k++){pose=stepInspection({...pose,yaw:Math.atan2(target.x-pose.feet.x,pose.feet.z-target.z)},{forward:true,back:false,left:false,right:false},1/60,world);assert(pose.feet.y>=p.floor.floorY-.05);}for(let k=0;k<60&&!pose.grounded;k++)pose=stepInspection(pose,{forward:false,back:false,left:false,right:false},1/60,world);return dist();};
 assert(move(0,1.3,150)>.7);assert(move(0,-.52,150)<.095);
 const start=local();assert(residenceDoorReach(source,...(()=>{const q=frame.renderToSource(pose.feet.x/M,pose.feet.z/M);return[q.x,q.z] as const;})())!==undefined);
 open=true;active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local(x,z){return p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:0});}},undefined,true);assert(active);
 let hinge=startRoomHinge(start.inwardM,.34);for(let i=0;i<35;i++){const q=local();hinge=advanceRoomHinge(hinge,1/30,{across:q.acrossM+p.placement.closedLeaf.widthM/2,depth:q.inwardM-.34,dx:0,dz:0,radius:INSPECTION_BODY.radiusM*Math.SQRT2},p.placement.closedLeaf.widthM);angle=hinge.angle;}assert.equal(angle,86);
 const walk=(a:number,b:number,y:number)=>{const gap=move(a,b);assert(gap<.095&&pose.grounded&&Math.abs(local().aboveFloorM-y)<.08,JSON.stringify({a,b,y,gap,actual:local()}));};
 walk(0,1.6,0);walk(0,8,0);
 // Normal native locomotion to a clear point in all four visual regions.
 for(const [i,[x,z]] of [[-2.5,4.675],[2.5,4.675],[-2.5,14.025],[2.5,14.025]].entries()){
  walk(x,z,0);const actual=presentation.sourceAt({...local(),grounded:pose.grounded},current);assert.equal(actual?.residenceLightRoom,presentation.mounts[i].key);
 }
 walk(0,.60,0);
 const stair=p.shell.stairs[0],a=(stair.opening[0]+stair.opening[2])/2,top=p.shell.floors[1].yM;
 const landing=()=>{const gap=move(a,.60);assert(gap<.095&&pose.grounded&&(Math.abs(local().aboveFloorM)<.08||Math.abs(local().aboveFloorM-stair.riseM)<.08),JSON.stringify({gap,actual:local()}));};
 landing();walk(a,stair.endZM+.6,top);walk(0,stair.endZM+.6,top);walk(0,8,top);assert(!presentation.sourceAt({...local(),grounded:pose.grounded},current));walk(0,stair.endZM+.6,top);walk(a,stair.endZM+.6,top);landing();walk(0,.60,0);walk(0,1.6,0);walk(0,-1.2,0);
 open=false;angle=0;active=undefined;assert(move(0,1.3,150)>.7);assert(!presentation.sourceAt({...local(),grounded:pose.grounded},{...current,authorized:false}));
 // Same stock roof/chimney/sign/terrace survives the exact front opening.
 const native=buildPropForTest(f,2),far=buildPropForTest(f,16),stock=buildPropForTest(denied,2),oldClose=buildPropForTest({...f,ownerId:undefined},2);
 const bytes=(g:import("../src/geometry-core.ts").Geometry,start:number,end:number)=>[...g.indices.slice(start,end)].flatMap(k=>[...g.positions.slice(k*3,k*3+3),...g.colors.slice(k*4,k*4+4)]);
 assert.deepEqual(bytes(native.structures,native.structures.indices.length-66,native.structures.indices.length-6),bytes(far.structures,30,90),"roof and chimney untouched before native sill");
 assert.deepEqual(native.closeDetail,oldClose.closeDetail,"entire stock terrace unchanged");assert.deepEqual(bytes(native.detail,0,60),bytes(oldClose.detail,0,60),"stock hanging sign unchanged");assert(stock.structures.indices.length>=90&&stock.detail.indices.length>0);
 parentPort!.postMessage({sample,owner:f.code,role:identity?.role,tile:tile.key,tiles:indices.size,opening:f.serviceEntrance,leaf:leaf.indices.length,remainder:split.remainder.length,storeys:p.shell.storeys,pendants:{centers:mountPoints,spacing,roof,range:presentation.mounts[0].lamp.residenceLight?.rangeM,actualCombinedTriangles:combined.submittedTriangles,groups:combined.groups},decor:{rows:decor.decor.map(v=>({id:v.id,art:v.recipe.key,bounds:v.bounds})),lift:decor.lift,mobileTriangles:selected.submittedTriangles,groups:selected.groups},returned:local(),illumination:{floorMinRadial:Math.min(...floorFactors.map(v=>v.radial)),tabletopMinRadial:Math.min(...tabletopFactors.map(v=>v.radial)),tabletopMinSpot:Math.min(...tabletopFactors.map(v=>v.spot)),samples:tabletopFactors.length,cone:tableLamp.residenceLight?.outerConeDeg}});
}
