import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry} from "../src/geometry-core.ts";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-ALDERWICK"});
const {featuresFor,WORLD_SEED,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {LazySimulation}=await import("../src/simulation.ts");
const {planGenericHomeDressing}=await import("../src/residence-dressing-generic.ts");
const {residenceDressingRooms,createResidenceDressingStream}=await import("../src/residence-dressing-stream.ts");
const {residenceRoomPendant}=await import("../src/residence-room-light.ts");
const {verifyStockFloorRoutes}=await import("../src/residence-layout-admission.ts");
const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
const {buildResidenceWalkContact}=await import("../src/residence-walk-contact.ts");
const {inspectionCollision}=await import("../src/inspection-contact.ts");
const {beginInspection,stepInspection}=await import("../src/inspection-locomotion.ts");
const sites=[
 {name:"Wheatfield House",x:-48958.65432995122,z:11609.167869826972,role:"noble"},
 {name:"Fordhand House",x:-44894.77740784842,z:15107.964483363063,role:"artisan"},
 {name:"Valefield House",x:-49790.248946045234,z:11607.61735312365,role:"innkeeper"},
];
for(const site of sites)test("stock two-floor independent native furnishings "+site.name,async()=>{
 const tile=inspectionTile(site.x,site.z)!;
 const house=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===site.name&&Math.hypot(f.x-site.x,f.z-site.z)<.00001);assert(house);
 type Packet={data?:TileGeometry;error?:string};
 let packet:Packet|undefined;
 const before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:Packet){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw Error("offline CPU");return new Response(await readFile(url));};
 try{
   const {renderTileJob}=await import("../src/tile-render-worker.ts");
   await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 }finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 const data=(packet as Packet|undefined)?.data;assert(data);
 const source=data.residenceInteriorSources?.find(r=>r.interiorId===house.code);assert(source?.ownerId&&source.closedLeafDetailRange&&source.authoredStoreys===2);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId),access=sim.residenceCameraAccess(source.ownerId,source);assert(access.ok&&identity?.role===site.role);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035});assert(p&&p.shell.storeys===2&&!p.shell.roomPlan);
 const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:house.code},input={tile,packet:p,source,access,installed:stamp,opened:stamp,inventory:{stamp,complete:true as const,fixtures:[]}};
 const rooms=residenceDressingRooms(p,house.code),old=planGenericHomeDressing(input);
 assert.deepEqual(old.map(r=>[r.storey,r.recipe.key]),[[0,"travel-trunk"],[1,"washstand"]]);
 const themed={...input,layoutFacts:{identity}},rows=planGenericHomeDressing(themed);
 for(const r of old)assert.deepEqual(rows.find(q=>q.id===r.id),r);
 assert.deepEqual(planGenericHomeDressing({...themed,layoutFacts:{identity:{...identity!,code:"foreign"}}}),old);
 console.log(JSON.stringify({name:site.name,kinds:rows.map(r=>[r.storey,r.recipe.key,r.centerM]),stockPath:[0,1].map(level=>verifyStockFloorRoutes(p,level,old.filter(r=>r.storey===level)))}));
 for(const level of [0,1])assert(verifyStockFloorRoutes(p,level,rows.filter(r=>r.storey===level)));
 assert(rows.some(r=>r.storey===0&&r.recipe.key==="trestle-table"));
 assert(rows.some(r=>r.storey===0&&r.recipe.key==="carved-chair"));
 assert(rows.some(r=>r.storey===1&&r.recipe.key==="sleeping-pallet"));
 if(site.role==="artisan")assert(rows.some(r=>r.recipe.key==="hearth-tool-basket"));
 if(site.role==="innkeeper")assert(rows.some(r=>r.recipe.key==="food-hutch"));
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
});
