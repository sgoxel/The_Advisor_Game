import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import type {TileGeometry,Geometry} from "../src/geometry-core.ts";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-ALDERWICK"});
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M}=await import("../src/planet.ts");
const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
const {stockUpperLeftResidenceWindowPlan}=await import("../src/residence-window-plan.ts");
const {residenceFacadeWallOwnership,residenceInteriorSource}=await import("../src/residence-interior-source.ts");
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
