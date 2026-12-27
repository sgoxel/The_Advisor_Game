import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
const seed=process.env.ADVISOR_BUTCHER_TEST_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {featuresFor,finalSurfaceAt,WORLD_SEED,tileForPosition}=await import("../src/world.ts");
const {inspectionTile,inspectionHalo}=await import("../src/inspection-view.ts");
const {inspectionEntryPlanAt}=await import("../src/inspection-entry-target.ts");
const {residenceInteriorSource,residenceDoorReach}=await import("../src/residence-interior-source.ts");
const {residenceFrontFacadeCoverage,uncoveredResidenceFrontSkin}=await import("../src/residence-facade-skin.ts");
const {buildResidenceShellMesh}=await import("../src/residence-shell-mesh.ts");
const {buildPropForTest}=await import("../src/geometry.ts");
const {WORLD_SURFACE}=await import("../src/world-metal.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {buildResidenceWalkContact}=await import("../src/residence-walk-contact.ts");
const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
const {createInspectionNativeWorld}=await import("../src/inspection-native-world.ts");
const {inspectDoorMode}=await import("../src/debug-mode.ts");
const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M}=await import("../src/planet.ts");
const {retainResidenceLeaf,prepareExteriorLeaf}=await import("../src/residence-detail-leaf.ts");
const {startRoomHinge,advanceRoomHinge}=await import("../src/residence-door-hinge.ts");
const {LazySimulation}=await import("../src/simulation.ts");
assert.equal(WORLD_SEED,seed);
// Explicit fixture-only two-SEED coverage. The second owner is discovered
// from genuine generated settlement packets, not a constructed mock or a
// production whitelist. Bound the search to the first eight villages.
const sites=seed==="ADVISOR-0126-ALDERWICK"?[
 {name:"Dalebrook's Butchery",x:-48952.01990015058,z:11615.7586685538,door:.2075977349052657}
]:await (async()=>{
 const {villages}=await import("../src/geography.ts");
 for(const v of villages.slice(0,8)){
  const f=featuresFor(tileForPosition(v.x,v.z,14)).find(f=>f.kind==="service"&&f.service==="butcher"&&
    f.code.endsWith(v.code+"/PLOT/BUTCHER")&&residenceInteriorSource(f,2)?.butcherInteriorPilot);
  if(f)return [{name:f.name??f.code,x:f.x,z:f.z,door:f.serviceEntrance!.x}];
 }
 assert.fail("no genuine eligible Kerran native butcher owner in bounded eight-village scout");
})();
for(const site of sites){
test("actual worker butcher "+site.name+" has lawful physical portal and furnished full butchery",async t=>{
 const tile=inspectionTile(site.x,site.z)!;
 const f=featuresFor(tile).find(f=>f.kind==="service"&&f.service==="butcher"&&Math.hypot(f.x-site.x,f.z-site.z)<1e-6);assert(f&&f.ownerId);
 const plan=inspectionEntryPlanAt(f);assert(plan.kind==="door"&&plan.code===f.code&&plan.candidates.length>=1);
 assert.equal(residenceInteriorSource({...f,serviceEntrance:{...f.serviceEntrance!,x:5,z:0,wallYaw:Math.PI/2}},2),undefined,"unproved side door not admitted");
 assert.equal(f.serviceEntrance!.wallYaw,0);assert.equal(f.serviceEntrance!.x,site.door);
 assert.equal(residenceInteriorSource(f,16),undefined,"far tile cannot admit interior");
 assert.equal(residenceInteriorSource({...f,ownerId:"foreign/RESIDENT/4"},2),undefined);
 assert.equal(residenceInteriorSource({...f,serviceEntrance:{...f.serviceEntrance!,x:1.1}},2),undefined);
 assert.equal(residenceInteriorSource({...f,code:f.code+"/stale"},2),undefined);
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 let packet:{data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:typeof packet){packet=p;}}});
 globalThis.fetch=async input=>{const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(u.protocol!=="file:")throw Error("offline native fixture");return new Response(await readFile(u));};
 try{
   const {renderTileJob}=await import("../src/tile-render-worker.ts");
   await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 }finally{globalThis.fetch=fetchBefore;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");}
 const data=packet?.data,natural=packet?.natural;assert(data&&natural,packet?.error);
 const src=data.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(src?.butcherInteriorPilot&&src.closedLeafDetailRange);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(f.ownerId);assert.equal(identity?.role,"butcher");assert(sim.residenceCameraAccess(f.ownerId,src).ok);
 assert(!sim.residenceCameraAccess(undefined,src).ok);assert.equal(inspectDoorMode(false,false,true),"denied");assert.equal(inspectDoorMode(false,true,true),"debug");assert(!sim.residenceCameraAccess(f.ownerId.replace(/\/RESIDENT\/\d+$/,"/RESIDENT/999999"),src).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...src,entranceX:src.entranceX+.001}).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...src,sinYaw:src.sinYaw+.01}).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...src,halfWidthM:src.halfWidthM+.01}).ok);
 const h=(q:number)=>finalSurfaceAt(src.entranceX-q*src.sinYaw*src.unitsPerMetreX,src.entranceZ-q*src.cosYaw*src.unitsPerMetreZ).surfaceHeight;
 const nativeLeaf=retainResidenceLeaf(data.detail,src.closedLeafDetailRange);assert(nativeLeaf&&nativeLeaf.indices.length===30);
 const seam={outsideY:h(-.2),insideY:h(.2)};
 const exterior={tile,sourceId:src.interiorId,serial:1,geometry:nativeLeaf};
 const options={groundFloorRenderLiftM:.035,preparePhysicsProps:true,nativeExterior:exterior,requireNativeExterior:true};
 const p=buildResidenceTileShell(tile,seed,src,seam,options);assert(p);
 const repeat=buildResidenceTileShell(tile,seed,src,seam,options);assert(repeat);
 assert.deepEqual(repeat.shell,p.shell);assert.deepEqual(repeat.mesh,p.mesh);
 for(const changed of [{...src,centreY:src.centreY+.1},{...src,authoredWallHeightM:4.1},{...src,openingWidthM:1.5},{...src,unitsPerMetreX:src.unitsPerMetreX*1.01}])
   assert.equal(buildResidenceTileShell(tile,seed,changed,seam,options),undefined,"reject altered canonical owner envelope");
 for(const stale of [{...exterior,serial:0},{...exterior,sourceId:src.interiorId+"/stale"},
    {...exterior,tile:{...tile,key:tile.key+"/stale"}},{...exterior,geometry:{...nativeLeaf,indices:nativeLeaf.indices.slice(0,-3)}}])
   assert.equal(buildResidenceTileShell(tile,seed,src,seam,{...options,nativeExterior:stale}),undefined,"reject stale or malformed native leaf authority");

 assert.equal(p.shell.roomPlan?.rooms.length,1);assert.equal(p.shell.roomPlan?.partitions.length,0);assert.equal(p.shell.stairs.length,0);
 const [l,n,r,z]=p.shell.floors[0].panels[0];assert(Math.abs(r-l-9.4)<1e-8&&n===0&&z===10.7);assert(Math.abs(p.shell.clearHeightM-3.78)<1e-8);
 assert.equal(p.shell.butcherFixtures?.length,3);assert.deepEqual(p.shell.butcherFixtures.map(f=>f.kind),["counter","block","rack"]);assert.equal(p.shell.farmsteadFixtures,undefined);assert(p.shell.butcherFixtures.every(f=>f.box[0]>=l&&f.box[3]<=r&&f.box[2]>1&&f.box[5]<z&&!(f.box[0]<1.5&&f.box[3]>-1.5)));
 const receipt=captureInspectionTileSource(natural.surfaceVertices,data);assert(receipt);
 const [ground,top,layers,scale]=receipt.layerArgs,idx=buildInspectionNativeIndex(ground,top,layers,scale);assert(idx);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 // Reconcile the actual native offset front planes, not a centered surrogate.
 const coverage=residenceFrontFacadeCoverage(src,p.floor.floorY);assert(coverage?.length===3);
 assert.equal(residenceFrontFacadeCoverage({...src,entranceAcrossM:src.entranceAcrossM!+.01},p.floor.floorY),undefined);
 type P=readonly[number,number,number];
 type Rect={left:number;right:number;bottom:number;top:number};
 const round=(n:number)=>Math.round(n*10**5)/10**5;
 const faces=(g:Geometry,fn:(v:P)=>P,tag?:number):Rect[]=>{
   const rows:Rect[]=[];
   for(let i=0;i+5<g.indices.length;i+=6){
     const ids=[...g.indices.slice(i,i+6)];
     if(tag!==undefined&&!ids.every(k=>g.colors[k*4+3]===tag))continue;
     const q=ids.map(k=>fn([g.positions[3*k],g.positions[3*k+1],g.positions[3*k+2]]));
     if(q.every(v=>Math.abs(v[2])<1e-4))rows.push({left:round(Math.min(...q.map(v=>v[0]))),right:round(Math.max(...q.map(v=>v[0]))),bottom:round(Math.min(...q.map(v=>v[1]))),top:round(Math.max(...q.map(v=>v[1])))});
   }
   return rows.filter(q=>q.right-q.left>1e-5&&q.top-q.bottom>1e-5);
 };
 const nativeProp=buildPropForTest(f,2),farProp=buildPropForTest(f,16),facade=nativeProp.structures,c=src.cosYaw,sn=src.sinYaw,dy=src.centreY-p.floor.floorY;
 // Stock roof and cloth awning retain their unchanged geometry. The far
 // proxy remains opaque and has no interior receipt.
 assert.equal(farProp.structures.indices.length,60);
 const indexedBytes=(g:Geometry,start:number,end:number)=>[...g.indices.slice(start,end)].flatMap(k=>[...g.positions.slice(k*3,k*3+3),...g.colors.slice(k*4,k*4+4)]);
 assert.deepEqual(indexedBytes(nativeProp.structures,nativeProp.structures.indices.length-36,nativeProp.structures.indices.length-6),indexedBytes(farProp.structures,30,60));
 assert.deepEqual(indexedBytes(nativeProp.detail,0,30),indexedBytes(farProp.detail,0,30));
 const actual=faces(facade,([x,y,z])=>[c*x-sn*z-src.entranceAcrossM!,y+dy,src.halfDepthM-sn*x-c*z],WORLD_SURFACE.plaster);
 for(const band of coverage)assert(actual.some(q=>Math.abs(q.left-band.left)<1e-4&&Math.abs(q.right-band.right)<1e-4&&Math.abs(q.bottom-band.bottom)<1e-4&&Math.abs(q.top-band.top)<1e-4),JSON.stringify({band,actual}));
 const project=(x:number,z:number,y:number)=>{const q=p.placement.toWorld(x,z,y);return frame.sourceToRender(q.x,q.z,q.y);};
 const local=([x,y,z]:P):P=>{const q=p.placement.fromWorld({...frame.renderToSource(x,z),y:y*M});return [q.acrossM,q.aboveFloorM,q.inwardM];};
 const uncut=buildResidenceShellMesh(p.shell,project,.035,true,undefined,{floor:"flagstone",wall:"limewash"});assert(uncut);
 const old=faces(uncut.geometry,local),next=faces(p.mesh.geometry,local);
 const area=(q:Rect)=>(q.right-q.left)*(q.top-q.bottom);
 const intersect=(a:Rect,b:Rect)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top,b.top)-Math.max(a.bottom,b.bottom));
 const overlap=(rows:readonly Rect[])=>rows.reduce((sum,row)=>sum+coverage.reduce((a,b)=>a+intersect(row,b),0),0);
 assert(overlap(old)>2);assert(overlap(next)<1e-4,JSON.stringify({next,coverage,overlap:overlap(next)}));
 const bounds=[{left:l,right:r,bottom:-p.shell.slabThicknessM,top:.035},{left:l,right:r,bottom:p.shell.ceiling.yM,top:p.shell.ceiling.yM+p.shell.slabThicknessM}];
 const exposed=bounds.flatMap(q=>uncoveredResidenceFrontSkin(q,coverage));
 assert(Math.abs(exposed.reduce((a,b)=>a+area(b),0)-next.reduce((a,b)=>a+area(b),0))<1e-3);
 assert(exposed.some(q=>q.left<=-.65+1e-7&&q.right>=.65-1e-7&&q.top>=.035-1e-7),"actual threshold exposed skin retained");
 type Mesh=typeof uncut;
 const vertices=(mesh:Mesh,ranges:readonly (readonly[number,number])[])=>ranges.flatMap(([a,b])=>[...mesh.geometry.indices.slice(a,b)].flatMap(k=>[...mesh.geometry.positions.slice(k*3,k*3+3)]));
 assert.deepEqual(vertices(uncut,uncut.supports),vertices(p.mesh,p.mesh.supports));
 assert.deepEqual(vertices(uncut,uncut.ceilingUndersides),vertices(p.mesh,p.mesh.ceilingUndersides));
 assert.equal(p.mesh.supports.length,1);assert.equal(p.mesh.ceilingUndersides.length,1);

 const at=(across:number,inward:number,y=0)=>{const p0=p.placement.toWorld(across,inward,y),q=frame.sourceToRender(p0.x,p0.z,p0.y);return{x:q.x*M,z:q.z*M,y:q.y*M};};
 const a=at(0,-.85),b=at(0,.85),approach=at(0,-1.15);
 // Actual butcher doorway is near a fine tile seam. Its owner packet
 // supplies the door but the adjacent native packet supplies its footsteps.
 // Reuse the production 9-neighbour adapter rather than assuming owner tile support.
 const actualTiles=new Map([[tile.key,tile]]);
 const stations=[[-.8,-1.5],[.8,-1.5],[0,-.85],[0,0],[0,1],[0,4],[0,8],[l+.5,4.8],[r-.5,4.8],[r-.5,7.5]];
 for(const [x,z] of stations){const pt=p.placement.toWorld(x,z),centre=inspectionTile(pt.x,pt.z);assert(centre);const ring=inspectionHalo(centre);assert(ring);for(const t0 of ring)actualTiles.set(t0.key,t0);}
 const indices=new Map([[tile.key,idx]]);
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:typeof packet){packet=q;}}});
 globalThis.fetch=async input=>{const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(u.protocol!=="file:")throw Error("offline native fixture");return new Response(await readFile(u));};
 try{
   const {renderTileJob}=await import("../src/tile-render-worker.ts");
   for(const t0 of actualTiles.values())if(t0.key!==tile.key){
     packet=undefined;await renderTileJob({tile:t0,kind:"detail",includeResidenceInteriorSources:true},performance.now());
     const other=packet as {data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}|undefined;
     assert(other?.data&&other.natural,other?.error);const captured=captureInspectionTileSource(other.natural.surfaceVertices,other.data);assert(captured);
     const q=buildInspectionNativeIndex(...captured.layerArgs);assert(q);indices.set(t0.key,q);
   }
 }finally{globalThis.fetch=fetchBefore;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");}
 const nativeInput={frame,index:(t0:typeof tile)=>indices.get(t0.key),tileAtSource:(q:{x:number;z:number})=>inspectionTile(q.x,q.z),neighbourhood:inspectionHalo,isDryWalkable:(q:{x:number;z:number})=>finalSurfaceAt(q.x,q.z).walkable&&finalSurfaceAt(q.x,q.z).water.kind==="none"};
 const base=createInspectionNativeWorld(nativeInput);assert(base.ground(a.x,a.z,INSPECTION_BODY.radiusM)?.walkable);
 assert.equal(base.clear(approach,a,INSPECTION_BODY),true);assert.equal(base.clear(a,b,INSPECTION_BODY),false);
 const range=src.closedLeafDetailRange;assert.equal(range[1]-range[0],30);
 assert.deepEqual(layers[1].residenceLeaves?.find(x=>x[2]===src.interiorId),[...range,src.interiorId]);
 const leaf=nativeLeaf;assert(leaf.indices.length===30);
 const pivot=frame.sourceToRender(...(()=>{const q=p.placement.toWorld(-p.placement.closedLeaf.widthM*.5,.34);return [q.x,q.z,q.y] as const})());
 const motion=prepareExteriorLeaf(leaf,pivot,frame.patchTransform(tile));
 const walk=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:(x,z,y)=>at(x,z,y),local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:0})},undefined,true);assert(walk);
 let state=startRoomHinge(-.85,.34);
 const open=createInspectionNativeWorld({...nativeInput,
   openResidenceLeaf:(t0,id)=>t0.key===tile.key&&id===src.interiorId,activeResidenceLeaf:bounds=>motion.solidsAt(state.angle,bounds),activeResidence:()=>walk});
 assert.equal(open.clear(a,b,INSPECTION_BODY),false,"retained real leaf at zero angle still blocks");
 for(let i=0;i<30;i++)state=advanceRoomHinge(state,1/60,{across:.67,depth:-1.2,dx:0,dz:0,radius:.25},p.placement.closedLeaf.widthM);
 assert.equal(state.angle,86);assert.equal(open.clear(a,b,INSPECTION_BODY),true,"actual hinged open centre");
 assert.equal(open.clear(at(1.15,-.85),at(1.15,.85),INSPECTION_BODY),false,"native exterior wall still solid");
 assert.equal(open.clear(b,at(0,6),INSPECTION_BODY),true,"open butchery central route");
 assert.equal(open.clear(at(0,6),at(0,8),INSPECTION_BODY),true,"deeper central route");
 assert.equal(open.clear(at(0,8),at(0,6),INSPECTION_BODY),true,"deep return");
 assert.equal(open.clear(at(0,6),b,INSPECTION_BODY),true,"same route return");
 for(const item of p.shell.butcherFixtures){
  const fixture=item.box,mid=(fixture[2]+fixture[5])*.5,edge=fixture[0]<0?fixture[3]:fixture[0],sign=fixture[0]<0?1:-1;
  assert.equal(open.clear(at(0,mid),at(edge+sign*.45,mid),INSPECTION_BODY),true,"reachable fixture lane "+item.kind);
  assert.equal(open.clear(at(edge+sign*.45,mid),at((fixture[0]+fixture[3])*.5,mid),INSPECTION_BODY),false,"near-only "+item.kind+" has actual matching collision");
 }
 assert.equal(open.clear(b,a,INSPECTION_BODY),true,"return through same physical door");
 for(const q of [a,b,at(0,6),at(0,8)])assert(open.ground(q.x,q.z,INSPECTION_BODY.radiusM,p.floor.floorY+.1)?.walkable,"actual support along route");
 assert(residenceDoorReach(src,src.entranceX+.85*src.sinYaw*src.unitsPerMetreX,src.entranceZ+.85*src.cosYaw*src.unitsPerMetreZ)!<1);
 t.diagnostic(JSON.stringify({seed,code:f.code,owner:f.ownerId,door:src.entranceAcrossM,tile:tile.key,floor:[l,n,r,z],fixtures:p.shell.butcherFixtures.length,nativeRingTiles:indices.size,actualExteriorSerial:exterior.serial,staleExteriorRejects:4,triangles:p.mesh.geometry.indices.length/3,leaf:range,hinge:state.angle,priorOverlapM2:overlap(old),remainingOverlapM2:overlap(next),supportReceipts:p.mesh.supports,ceilingReceipts:p.mesh.ceilingUndersides}));
});
}

if(seed==="ADVISOR-0126-ALDERWICK")test("actual rear-door butcher The Briar Shambles remains opaque and unadmitted",()=>{
 const tile=inspectionTile(-47528.90369249175,10107.813851611312)!;
 const f=featuresFor(tile).find(f=>f.service==="butcher"&&f.code.endsWith("/CITY/2/VILLAGE/0/PLOT/BUTCHER"));assert(f&&f.serviceEntrance?.wallYaw===Math.PI);
 assert.equal(residenceInteriorSource(f,2),undefined);assert.equal(inspectionEntryPlanAt(f).kind,"unavailable");
 assert.equal(buildPropForTest(f,2).structures.indices.length,60);
 assert.equal(buildPropForTest(f,16).structures.indices.length,60);
});
