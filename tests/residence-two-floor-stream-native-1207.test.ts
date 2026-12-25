import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry,Geometry} from "../src/geometry-core.ts";
(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__??="ADVISOR-0126-ALDERWICK";
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M}=await import("../src/planet.ts");
const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
const {stockUpperLeftResidenceWindowPlan}=await import("../src/residence-window-plan.ts");
const {residenceFacadeWallOwnership,residenceInteriorSource}=await import("../src/residence-interior-source.ts");
const {featuresFor,WORLD_SEED,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildResidenceTileShell,stockUpperPrivatePilot}=await import("../src/residence-tile-shell.ts");
const {LazySimulation}=await import("../src/simulation.ts");
const {planGenericHomeDressing}=await import("../src/residence-dressing-generic.ts");
const {residenceDressingRooms,createResidenceDressingStream}=await import("../src/residence-dressing-stream.ts");
const {residenceRoomPendant}=await import("../src/residence-room-light.ts");
const {residenceDoorsOnFloor,residenceDoorFloorYM}=await import("../src/residence-shell.ts");
const {roomDoorCoordinates,selectReachableRoomDoor}=await import("../src/residence-door-frame.ts");
const {startRoomHinge}=await import("../src/residence-door-hinge.ts");
const {verifyStockFloorRoutes,retainedFixtureClearOfDoorSweep}=await import("../src/residence-layout-admission.ts");
const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
const {buildResidenceWalkContact}=await import("../src/residence-walk-contact.ts");
const {inspectionCollision}=await import("../src/inspection-contact.ts");
const {beginInspection,stepInspection}=await import("../src/inspection-locomotion.ts");
const sites=WORLD_SEED==="ADVISOR-0126-KERRAN"?[
 {name:"Oakworth House",x:-33354.78143133692,z:23479.955607010514,role:"farmer"},
 {name:"Wheatworth House",x:-34003.43780418274,z:23544.338232400194,role:"artisan"},
]:[
 {name:"Wheatfield House",x:-48958.65432995122,z:11609.167869826972,role:"noble"},
 {name:"Fordhand House",x:-44894.77740784842,z:15107.964483363063,role:"artisan"},
 {name:"Valefield House",x:-49790.248946045234,z:11607.61735312365,role:"innkeeper"},
];
for(const site of sites)test("stock two-floor independent native furnishings "+site.name,async()=>{
 const tile=inspectionTile(site.x,site.z)!;
 const house=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-site.x,f.z-site.z)<.00001);assert(house);
 type Packet={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};
 let packet:Packet|undefined;
 const before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:Packet){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline CPU");return new Response(await readFile(url));};
 try{
   const {renderTileJob}=await import("../src/tile-render-worker.ts");
   await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 }finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 const result=packet as Packet|undefined,data=result?.data;assert(data&&result?.natural);
 const source=data.residenceInteriorSources?.find(r=>r.interiorId===house.code);assert(source?.ownerId&&source.closedLeafDetailRange&&source.authoredStoreys===2);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId),access=sim.residenceCameraAccess(source.ownerId,source);assert(access.ok&&identity?.role===site.role);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035});assert(p&&p.shell.storeys===2&&!p.shell.roomPlan);
 const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:house.code},input={tile,packet:p,source,access,installed:stamp,opened:stamp,inventory:{stamp,complete:true as const,fixtures:[]}};
 assert.equal(source.hasUpperLeftWindowOpenings,true,"actual native owner has upper-left window receipt");
 assert.equal(residenceFacadeWallOwnership(source),"left");assert.equal(source.hasWindowOpenings,undefined);
 assert.equal(residenceInteriorSource({...house,house:{...house.house!,houseType:"cottage"}},tile.size)?.hasUpperLeftWindowOpenings,undefined);
 const noWindow={...source,hasUpperLeftWindowOpenings:undefined},stock=buildResidenceTileShell(tile,WORLD_SEED,noWindow,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035});assert(stock);
 assert.deepEqual(p.shell,stock.shell,"no slab, stair or cap layout change");
 assert.deepEqual(p.mesh.supports,stock.mesh.supports);
 assert.equal(stock.mesh.geometry.indices.length-p.mesh.geometry.indices.length,36,"only the inner left duplicate wall box omitted");
 const windowPlan=stockUpperLeftResidenceWindowPlan(source.halfWidthM*2,source.halfDepthM*2,source.authoredWallHeightM!,source.openingWidthM,source.openingHeightM);assert(windowPlan);
 const window=windowPlan.windows.find(w=>Math.abs((w.left+w.right)/2-1)<.01)!;assert(window);
 const b=source.halfDepthM-(window.left+window.right)*.5;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 type V=[number,number,number];
 const point=(x:number,z:number,y:number):V=>{const w=p.placement.toWorld(x,z,y-p.floor.floorY),q=frame.sourceToRender(w.x,w.z,w.y);return [q.x,q.y,q.z];};
 const subtract=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 function hitParams(layer:Pick<Geometry,"positions"|"indices">,start:V,end:V){
  // Metres keep the intersection epsilon independent of render unit scale.
  const d=subtract(end,start).map(v=>v*M) as V;const params:number[]=[];
  const v=(i:number)=>[(layer.positions[3*i]-start[0])*M,(layer.positions[3*i+1]-start[1])*M,(layer.positions[3*i+2]-start[2])*M] as V;
  for(let i=0;i<layer.indices.length;i+=3){
    const a=v(layer.indices[i]),B=v(layer.indices[i+1]),C=v(layer.indices[i+2]),e=subtract(B,a),f=subtract(C,a),h=cross(d,f),det=dot(e,h);
    if(Math.abs(det)<1e-9)continue;
    const t=a.map(v=>-v) as V,u=dot(t,h)/det,q=cross(t,e),w=dot(d,q)/det,k=dot(f,q)/det;
    if(u>=-1e-6&&w>=-1e-6&&u+w<=1.000001&&k>1e-6&&k<.999999)params.push(k);
  }return params;
 }
 const hits=(layer:Pick<Geometry,"positions"|"indices">,start:V,end:V)=>hitParams(layer,start,end).length;
 const opaque=[data.structures,data.closeDetail!,data.detail,p.mesh.geometry],glass=data.residenceGlass;assert(glass&&glass.indices.length);
 const viewY=source.centreY+(window.bottom+window.top)*.5,from=point(-3.30,b,viewY),to=point(-4.25,b,viewY);
 assert.deepEqual(opaque.map(g=>hits(g,from,to)),[0,0,0,0],"true exterior sightline through native thick wall, no opaque shell duplicate");
 assert(hits(glass,from,to)>0,"glass physically crosses native sight line");
 const reveal=hitParams(data.structures,point(-3.30,b+.60,viewY),point(-4.25,b+.60,viewY));
 assert(reveal.some(t=>Math.abs(t-(3.7-3.3)/.95)<.004)&&reveal.some(t=>Math.abs(t-(4-3.3)/.95)<.004),"measured .30m native thick masonry at neighboring solid jamb");
 assert(hits(data.structures,point(-3.30,b,source.centreY+1.55),point(-4.25,b,source.centreY+1.55))>0,"lower left remains opaque stock");
 for(const w of windowPlan.windows){
   const z=source.halfDepthM-(w.left+w.right)*.5,y=source.centreY+(w.bottom+w.top)*.5,a=point(-3.30,z,y),end=point(-4.25,z,y);
   assert(opaque.every(g=>hits(g,a,end)===0)&&hits(glass,a,end)>0,"all four exact upper left apertures");
 }
 assert(hits(p.mesh.geometry,point(0,8.70,viewY),point(0,9.25,viewY))>0,"rear b9 cap retained");
 const sunStart=point(-2.80,b,p.floor.floorY+2.84),sunEnd=point(-4.20,b,source.centreY+4.65);
 assert.deepEqual(opaque.map(g=>hits(g,sunStart,sunEnd)),[0,0,0,0],"direct sloping daylight ray from upper floor to true outside");
 assert(hits(glass,sunStart,sunEnd)>0);
 const captured=captureInspectionTileSource(result.natural.surfaceVertices,data)!;assert(captured);
 const nativeIndex=buildInspectionNativeIndex(...captured.layerArgs)!;assert(nativeIndex);
 const [aX,aY,aZ]=point(-3.15,b,p.floor.floorY+2.8),[eX,eY,eZ]=point(-4.25,b,p.floor.floorY+2.8);
 const nativePaneContact=inspectionCollision({supports:nativeIndex.support,solids:nativeIndex.obstacles});
 const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
 assert.equal(nativePaneContact.clear({x:aX*M,y:aY*M,z:aZ*M},{x:eX*M,y:eY*M,z:eZ*M},INSPECTION_BODY),false,"native pane/solid sill cannot be walked through");
 const rooms=residenceDressingRooms(p,house.code),old=planGenericHomeDressing(input);
 assert.deepEqual(old.map(r=>[r.storey,r.recipe.key]),[[0,"travel-trunk"],[1,"washstand"]]);
 const themed={...input,layoutFacts:{identity}},rows=planGenericHomeDressing(themed);
 assert.deepEqual(rows,planGenericHomeDressing({...themed,packet:stock,source:noWindow}),"all historical and themed exact furniture receipts retained");
 for(const r of old)assert.deepEqual(rows.find(q=>q.id===r.id),r);
 assert.deepEqual(planGenericHomeDressing({...themed,layoutFacts:{identity:{...identity!,code:"foreign"}}}),old);
 console.log(JSON.stringify({name:site.name,kinds:rows.map(r=>[r.storey,r.recipe.key,r.centerM]),stockPath:[0,1].map(level=>verifyStockFloorRoutes(p,level,old.filter(r=>r.storey===level)))}));
 for(const level of [0,1])assert(verifyStockFloorRoutes(p,level,rows.filter(r=>r.storey===level)));
 assert(rows.some(r=>r.storey===0&&r.recipe.key==="trestle-table"));
 assert(rows.some(r=>r.storey===0&&r.recipe.key==="carved-chair"));
 assert(rows.some(r=>r.storey===1&&r.recipe.key==="sleeping-pallet"));
 if(site.role==="artisan")assert(rows.some(r=>r.recipe.key==="hearth-tool-basket"));
 if(site.role==="innkeeper"||site.role==="farmer")assert(rows.some(r=>r.recipe.key==="food-hutch"));
 if(site.role==="noble")assert(!rows.some(r=>["hearth-tool-basket","food-hutch"].includes(r.recipe.key)));
 for(const r of rows){
   assert.equal(residenceFootSupport(p.shell,r.centerM[0],r.centerM[2],{minYM:p.shell.floors[r.storey].yM-.001,maxYM:p.shell.floors[r.storey].yM+.001}),p.shell.floors[r.storey].yM);
   const b=r.bounds;assert(b.x1<-.86||b.x0>.86);
   const [l,n,R,f]=p.shell.stairs[0].opening;assert(b.x1<l||b.x0>R||b.z1<n-.82||b.z0>f+.89);
 }
 assert.deepEqual(p.shell.floors.map(f=>f.yM),[0,2.8]);assert.equal(p.shell.stairs[0].steps.length,14);
 for(const room of rooms){
   const keys=new Set([room.key]),receipt=planGenericHomeDressing({...themed,roomKeys:keys});
   assert.deepEqual(receipt,rows.filter(r=>r.storey===room.storey));assert.deepEqual(planGenericHomeDressing({...themed,roomKeys:keys}),receipt);
   assert(residenceRoomPendant(p,tile,room,house.code));
 }
 assert.deepEqual(planGenericHomeDressing({...themed,roomKeys:new Set(["foreign"])}),[]);
 const calls:string[][]=[];
 const stream=createResidenceDressingStream(p,house.code,keys=>{assert(keys);calls.push([...keys]);return planGenericHomeDressing({...themed,roomKeys:keys});},
   r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}),r=>residenceRoomPendant(p,tile,r,house.code));
 assert.equal(stream.update({acrossM:0,inwardM:-1,aboveFloorM:0},0,true).length,0);assert.equal(calls.length,0);
 const contact=buildResidenceWalkContact(p.shell,0,{project:(x,z,y)=>({x,z,y}),local:(x,z)=>({acrossM:x,inwardM:z})},undefined,false,()=>rows.map(({bounds:b})=>({minX:b.x0,maxX:b.x1,minY:b.y0,maxY:b.y1,minZ:b.z0,maxZ:b.z1})));assert(contact);
 const native=inspectionCollision({supports:()=>({heightM:0,slope:0,walkable:true}),solids:contact.solids});
 const world={...native,ground:(x:number,z:number,r:number,reachYM?:number)=>contact.ground(x,z,r,reachYM)?.hit??native.ground(x,z,r)};
 let pose=beginInspection(0,-.7,Math.PI,world);assert(pose);
 const travel=(dir:"forward"|"back"|"left"|"right",until:(q:NonNullable<typeof pose>)=>boolean)=>{
   let i=0;while(pose&&!until(pose)&&i++<300)pose=stepInspection(pose,{forward:false,back:false,left:false,right:false,[dir]:true},1/120,world);
   assert(pose&&until(pose),JSON.stringify(pose));
 };
 travel("forward",q=>q.feet.z>.45);
 stream.update({acrossM:0,inwardM:pose.feet.z,aboveFloorM:pose.feet.y},150,true);
 assert.deepEqual(calls,[[rooms[0].key]]);assert.equal(stream.props.length,rows.filter(r=>r.storey===0).length+1);
 const stairX=(p.shell.stairs[0].opening[0]+p.shell.stairs[0].opening[2])/2;
 travel("left",q=>q.feet.x>=stairX);travel("forward",q=>q.feet.z>4.85&&Math.abs(q.feet.y-2.8)<.01&&q.grounded);
 stream.update({acrossM:pose.feet.x,inwardM:pose.feet.z,aboveFloorM:pose.feet.y},350,true);
 assert.deepEqual(calls,[[rooms[0].key],[rooms[1].key]]);assert.equal(stream.props.length,rows.length+2);
 travel("back",q=>q.feet.z<.55&&q.feet.y<.03&&q.grounded);
 travel("right",q=>q.feet.x<=.02);travel("back",q=>q.feet.z<-.7&&q.grounded);
 assert.equal(stream.evidence().generated.length,2);
 // The bounded admitted owners get one actual upstairs private sleeping
 // room, not an invented six-room house. Ordinary eligible nonpilot owners use separate measured circulation.
 const candidate=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035,layoutFacts:{identity}})!;
 if(site.role==="noble"){assert.equal(candidate.shell.roomPlan?.rooms.length,3);assert.equal(candidate.shell.upperRoomPlan?.rooms.length,3);assert(candidate.replannedDressing);return;}
 if(site.name==="Fordhand House"&&WORLD_SEED==="ADVISOR-0126-ALDERWICK"){
   assert.equal(candidate.shell.roomPlan?.rooms.length,3);assert.equal(candidate.shell.upperRoomPlan?.rooms.length,3);
   assert(candidate.replannedDressing);assert(rows.every(old=>candidate.replannedDressing!.some(q=>q.id===old.id&&q.recipe.variantId===old.recipe.variantId)));
   const oldDoor=candidate.shell.upperRoomPlan!.partitions.find(q=>q.doorKey===source.interiorId+"/FLOOR/1/CONNECTION/0-1");
   assert(oldDoor&&oldDoor.z===-.9&&oldDoor.opening.left===6.15&&oldDoor.opening.right===7.15);
   assert.deepEqual(candidate.shell.stairs,p.shell.stairs);
   return; // the exact Fordhand six-room test proves actual four independent leaves, all stairs and glass rays.
 }
 assert(stockUpperPrivatePilot(WORLD_SEED,source,tile));
 assert(!stockUpperPrivatePilot("foreign-seed",source,tile));
 assert(!stockUpperPrivatePilot(WORLD_SEED,{...source,interiorId:"foreign"},tile));
 assert(!stockUpperPrivatePilot(WORLD_SEED,source,{...tile,key:"foreign"}));
 const rp=candidate.shell.upperRoomPlan;assert(rp&&rp.rooms.length===2&&rp.partitions.length===1);
 const privateRoom=rp.rooms.find(r=>r.purpose==="sleeping")!,door=rp.partitions[0];assert(privateRoom&&door.floor===1&&door.axis==="x");
 assert.deepEqual(candidate.shell.floors,p.shell.floors);assert.deepEqual(candidate.shell.stairs,p.shell.stairs);
 assert.deepEqual(candidate.mesh.supports,p.mesh.supports);
 assert.deepEqual(residenceDoorsOnFloor(candidate.shell,0),[]);assert.deepEqual(residenceDoorsOnFloor(candidate.shell,2.8),[door]);assert.deepEqual(residenceDoorsOnFloor(candidate.shell,1.4),[]);
 assert.equal(residenceDoorFloorYM(candidate.shell,door),2.8);
 const leaf=candidate.mesh.roomLeaves.find(r=>r.doorKey===door.doorKey)!;assert.equal(leaf.end-leaf.start,36);
 const localY=Array.from(candidate.mesh.geometry.indices.slice(leaf.start,leaf.end),i=>candidate.mesh.geometry.positions[i*3+1]*M);
 assert(Math.abs(Math.min(...localY)-candidate.placement.toWorld(0,0,2.8).y)<.003&&Math.abs(Math.max(...localY)-candidate.placement.toWorld(0,0,4.9).y)<.003);
 const newInput={...themed,packet:candidate},newRows=planGenericHomeDressing(newInput);
 assert.deepEqual(newRows.map(r=>({...r,roomKey:rows.find(q=>q.id===r.id)?.roomKey})),rows,"all established stock and themed fixtures exactly retained");
 for(const r of newRows.filter(r=>r.storey===1)){
   assert.equal(r.roomKey,privateRoom.id);assert(r.bounds.x1<=-.96);
   assert(retainedFixtureClearOfDoorSweep(door,r.bounds,2.8),"full continuous upper leaf swing must clear historical furniture");
 }
 const newRooms=residenceDressingRooms(candidate,source.interiorId);assert.deepEqual(newRooms.map(r=>r.storey),[0,1,1]);
 const oldUpperLamp=residenceRoomPendant(p,tile,rooms[1],source.interiorId)!;
 const newUpperLamp=residenceRoomPendant(candidate,tile,newRooms[1],source.interiorId)!;
 assert(newUpperLamp&&oldUpperLamp.id===newUpperLamp.id&&oldUpperLamp.x===newUpperLamp.x&&oldUpperLamp.z===newUpperLamp.z&&oldUpperLamp.y===newUpperLamp.y);
 assert(residenceRoomPendant(candidate,tile,newRooms[2],source.interiorId),"new private room owns a real ceiling light");
 const calls2:string[][]=[];
 const progressive=createResidenceDressingStream(candidate,house.code,keys=>{assert(keys);calls2.push([...keys]);return planGenericHomeDressing({...newInput,roomKeys:keys});},
   r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}),r=>residenceRoomPendant(candidate,tile,r,house.code));
 progressive.update({acrossM:0,inwardM:1,aboveFloorM:0},0,true);
 assert.deepEqual(calls2,[[newRooms[0].key]]);
 assert(progressive.props.every(r=>!r.id.includes("/FLOOR/1/")),"never plan upstairs at actual ground entry");
 progressive.update({acrossM:0,inwardM:5.05,aboveFloorM:2.8},200,true);
 assert.deepEqual(calls2,[[newRooms[0].key],[newRooms[1].key]]);
 assert(!progressive.props.some(r=>r.id.includes("sleeping-pallet")),"landing generation alone must not generate private sleeping props");
 progressive.update({acrossM:0,inwardM:5.05,aboveFloorM:2.8},400,true);
 assert.deepEqual(calls2,[[newRooms[0].key],[newRooms[1].key],[newRooms[2].key]]);
 assert.equal(progressive.props.length,newRows.length+3);
 let angle=0;
 const nativeOrigin=candidate.placement.toWorld(0,0,0),frame2=new LocalRenderFrame(nativeOrigin.x,nativeOrigin.z);
 const project=(x:number,z:number,y:number)=>{const v=candidate.placement.toWorld(x,z,y),q=frame2.sourceToRender(v.x,v.z,v.y);return{x:q.x*M,y:v.y,z:q.z*M};};
 const local=(x:number,z:number)=>candidate.placement.fromWorld({...frame2.renderToSource(x/M,z/M),y:nativeOrigin.y});
 const boxes=newRows.map(({bounds:b})=>{const corners=[project(b.x0,b.z0,b.y0),project(b.x0,b.z1,b.y1),project(b.x1,b.z0,b.y0),project(b.x1,b.z1,b.y1)];
  return{minX:Math.min(...corners.map(v=>v.x)),maxX:Math.max(...corners.map(v=>v.x)),minY:corners[0].y,maxY:corners[1].y,minZ:Math.min(...corners.map(v=>v.z)),maxZ:Math.max(...corners.map(v=>v.z))};});
 const candidateContact=buildResidenceWalkContact(candidate.shell,candidate.floor.floorY,{project,local},()=>angle,"left",()=>boxes)!;assert(candidateContact);
 const collision=inspectionCollision({supports:(x,z)=>candidateContact.ground(x,z,INSPECTION_BODY.radiusM,candidate.floor.floorY+3)?.hit,solids:candidateContact.solids});
 const mid=(door.opening.left+door.opening.right)/2,a=project(0,mid,2.8),B=project(-2.1,mid,2.8);
 const groundA=project(0,mid,0),groundB=project(-1.25,mid,0);
 assert.equal(collision.clear(groundA,groundB,INSPECTION_BODY),true,"upper leaf never blocks ground path");
 assert.equal(collision.clear(a,B,INSPECTION_BODY),false,"actual closed upper leaf prevents entering sleeping room");
 const selected=selectReachableRoomDoor(residenceDoorsOnFloor(candidate.shell,2.8),{acrossM:0,inwardM:mid},{acrossM:-1,inwardM:mid},0,()=>false,q=>collision.clear(a,project(q.x,q.z,2.8),INSPECTION_BODY)===true);
 assert.equal(selected?.doorKey,door.doorKey,"ordinary aimed upper E/tap offer");
 const side=roomDoorCoordinates(door,{acrossM:0,inwardM:mid});angle=startRoomHinge(side.normal,side.plane).target;
 assert.equal(collision.clear(a,B,INSPECTION_BODY),true,"open leaf admits same native route");
 assert.equal(collision.clear(B,a,INSPECTION_BODY),true,"same door return");
 assert.equal(collision.ground(B.x,B.z,INSPECTION_BODY.radiusM)?.heightM,candidate.floor.floorY+2.8);
 // The open leaf may occupy the straight-side aisle. Search a bounded
 // native body-width route around the actual hinge and occupied boxes.
 const cell=.15,queue:Array<{x:number;z:number;path:number[][]}>=[{x:-2.1,z:mid,path:[[-2.1,mid]]}],seen=new Set<string>();
 let reached:number[][]|undefined;
 while(queue.length&&!reached){
   const node=queue.shift()!,key=Math.round(node.x/cell)+"/"+Math.round(node.z/cell);
   if(seen.has(key))continue;seen.add(key);
   if(node.z>=4.35&&node.z<=4.65&&node.x>=-2.7&&node.x<=-1.3){reached=node.path;break;}
   for(const [dx,dz] of [[cell,0],[-cell,0],[0,cell],[0,-cell]]){
     const x=node.x+dx,z=node.z+dz;
     if(x< -3.30||x> -1.30||z<.45||z>8.55||seen.has(Math.round(x/cell)+"/"+Math.round(z/cell)))continue;
     const from=project(node.x,node.z,2.8),to=project(x,z,2.8);
     if(collision.clear(from,to,INSPECTION_BODY)===true&&collision.clear(to,from,INSPECTION_BODY)===true)queue.push({x,z,path:[...node.path,[x,z]]});
   }
 }
 assert(reached,"a real bidirectional swept route exists from upper door to between historic wash and pallet");
 console.log(JSON.stringify({roomOwner:house.code,privateRoute:reached}));

});
