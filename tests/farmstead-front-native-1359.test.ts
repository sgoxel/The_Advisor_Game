import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
const seed=process.env.AD_FARMSTEAD_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {featuresFor,finalSurfaceAt,WORLD_SEED}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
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
const {inspectionCollision}=await import("../src/inspection-contact.ts");
const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M}=await import("../src/planet.ts");
const {retainResidenceLeaf,prepareExteriorLeaf}=await import("../src/residence-detail-leaf.ts");
const {startRoomHinge,advanceRoomHinge}=await import("../src/residence-door-hinge.ts");
const {LazySimulation}=await import("../src/simulation.ts");
assert.equal(WORLD_SEED,seed);
const sites=seed==="ADVISOR-0126-KERRAN"?
 [{name:"Ashfield Farm",x:-30826.274104152177,z:14959.966386450304,orientation:"front"}]:
 [{name:"Ashley Farm",x:-48940.46192602688,z:11610.878345784166,orientation:"front"},
  {name:"Millwell Farm",x:-56038.3871652798,z:9844.977659402337,orientation:"side"},
  {name:"Oakbrook Steading",x:-50562.97160489453,z:17659.157247654995,orientation:"rear"}];
for(const site of sites.filter(s=>!process.env.AD_FARMSTEAD_ROTATED||s.orientation===process.env.AD_FARMSTEAD_ROTATED)){
const side=site.orientation==="side",rear=site.orientation==="rear";
test("actual worker farmstead "+site.name+" has a lawful owned physical portal and furnished full barn",async t=>{
 const tile=inspectionTile(site.x,site.z)!;
 const f=featuresFor(tile).find(f=>f.kind==="service"&&f.service==="farmstead"&&Math.hypot(f.x-site.x,f.z-site.z)<1e-6);assert(f&&f.ownerId);
 const plan=inspectionEntryPlanAt(f);assert(plan.kind==="door"&&plan.code===f.code&&plan.candidates.length>=1);
 assert.equal(residenceInteriorSource({...f,serviceEntrance:{...f.serviceEntrance!,x:9,z:6.68,wallYaw:Math.PI/2}},2),undefined,"corner door not admitted");
 assert.equal(f.serviceEntrance!.wallYaw,side?-Math.PI/2:rear?Math.PI:0);
 assert.equal(residenceInteriorSource(f,16),undefined,"far tile cannot admit interior");
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self"),fetchBefore=globalThis.fetch;
 let packet:{data?:TileGeometry;natural?:{surfaceVertices:number};error?:string}|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:typeof packet){packet=p;}}});
 globalThis.fetch=async input=>{const u=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(u.protocol!=="file:")throw Error("offline native fixture");return new Response(await readFile(u));};
 try{
   const {renderTileJob}=await import("../src/tile-render-worker.ts");
   await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 }finally{globalThis.fetch=fetchBefore;if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");}
 const data=packet?.data,natural=packet?.natural;assert(data&&natural,packet?.error);
 const src=data.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(src?.farmsteadInteriorPilot&&src.closedLeafDetailRange);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(f.ownerId);assert.equal(identity?.role,"farmer");assert(sim.residenceCameraAccess(f.ownerId,src).ok);
 assert(!sim.residenceCameraAccess(undefined,src).ok);assert(!sim.residenceCameraAccess(f.ownerId.replace(/3$/,"4"),src).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...src,entranceX:src.entranceX+.001}).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...src,sinYaw:src.sinYaw+.01}).ok);
 assert(!sim.residenceCameraAccess(f.ownerId,{...src,halfWidthM:src.halfWidthM+.01}).ok);
 const h=(q:number)=>finalSurfaceAt(src.entranceX-q*src.sinYaw*src.unitsPerMetreX,src.entranceZ-q*src.cosYaw*src.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,seed,src,{outsideY:h(-.2),insideY:h(.2)},{groundFloorRenderLiftM:.035});assert(p);
 assert.equal(p.shell.roomPlan?.rooms.length,1);assert.equal(p.shell.roomPlan?.partitions.length,0);assert.equal(p.shell.stairs.length,0);
 const [l,n,r,z]=p.shell.floors[0].panels[0];assert(Math.abs(r-l-(side?14.4:17.4))<1e-8&&n===0&&z===(side?17.7:14.7));
 assert.equal(p.shell.farmsteadFixtures?.length,5);assert(p.shell.farmsteadFixtures.every(f=>f.box[0]>=l&&f.box[3]<=r&&f.box[2]>1&&f.box[5]<z&&!(f.box[0]<1.5&&f.box[3]>-1.5)));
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
 const facade=buildPropForTest(f,2).structures,c=src.cosYaw,sn=src.sinYaw,dy=src.centreY-p.floor.floorY;
 const actual=faces(facade,([x,y,z])=>[c*x-sn*z-src.entranceAcrossM!,y+dy,src.halfDepthM-sn*x-c*z],WORLD_SURFACE.wood);
 for(const band of coverage)assert(actual.some(q=>Math.abs(q.left-band.left)<1e-4&&Math.abs(q.right-band.right)<1e-4&&Math.abs(q.bottom-band.bottom)<1e-4&&Math.abs(q.top-band.top)<1e-4),JSON.stringify({band,actual}));
 const project=(x:number,z:number,y:number)=>{const q=p.placement.toWorld(x,z,y);return frame.sourceToRender(q.x,q.z,q.y);};
 const local=([x,y,z]:P):P=>{const q=p.placement.fromWorld({...frame.renderToSource(x,z),y:y*M});return [q.acrossM,q.aboveFloorM,q.inwardM];};
 const uncut=buildResidenceShellMesh(p.shell,project,.035,true,undefined,{floor:"flagstone",wall:"timber"});assert(uncut);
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
 const a=at(0,-.85),b=at(0,.85),approach=at(0,-1.15);assert(idx.support(a.x,a.z)?.walkable);
 const base=inspectionCollision({supports:idx.support,solids:idx.obstacles});assert.equal(base.clear(approach,a,INSPECTION_BODY),true);assert.equal(base.clear(a,b,INSPECTION_BODY),false);
 const range=src.closedLeafDetailRange;assert.equal(range[1]-range[0],30);
 assert.deepEqual(layers[1].residenceLeaves?.find(x=>x[2]===src.interiorId),[...range,src.interiorId]);
 const leaf=retainResidenceLeaf(data.detail,range);assert(leaf&&leaf.indices.length===30);
 const pivot=frame.sourceToRender(...(()=>{const q=p.placement.toWorld(-p.placement.closedLeaf.widthM*.5,.34);return [q.x,q.z,q.y] as const})());
 const motion=prepareExteriorLeaf(leaf,pivot,frame.patchTransform(tile));
 const copied=layers[1].indices.slice();for(let i=range[0];i<range[1];i+=3)copied.fill(copied[i],i+1,i+3);
 const openIndex=buildInspectionNativeIndex(ground,top,layers.map((layer,i)=>i===1?{...layer,indices:copied}:layer),scale);assert(openIndex);
 const walk=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:(x,z,y)=>at(x,z,y),local:(x,z)=>p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:0})},undefined,true);assert(walk);
 let state=startRoomHinge(-.85,.34);
 const open=inspectionCollision({supports:(x,z)=>walk.ground(x,z,.25,p.floor.floorY+.1)?.hit??openIndex.support(x,z),
   solids:bounds=>[...openIndex.obstacles(bounds),...walk.solids(bounds),...motion.solidsAt(state.angle,bounds)]});
 assert.equal(open.clear(a,b,INSPECTION_BODY),false,"retained real leaf at zero angle still blocks");
 for(let i=0;i<30;i++)state=advanceRoomHinge(state,1/60,{across:.67,depth:-1.2,dx:0,dz:0,radius:.25},p.placement.closedLeaf.widthM);
 assert.equal(state.angle,86);assert.equal(open.clear(a,b,INSPECTION_BODY),true,"actual hinged open centre");
 assert.equal(open.clear(at(1.15,-.85),at(1.15,.85),INSPECTION_BODY),false,"native exterior wall still solid");
 assert.equal(open.clear(b,at(0,6),INSPECTION_BODY),true,"open barn central route");
 assert.equal(open.clear(at(0,6),b,INSPECTION_BODY),true,"same route return");
 const fixture=p.shell.farmsteadFixtures[0].box;assert.equal(open.clear(at(fixture[0]-.3,fixture[2]+.4),at(fixture[3]+.3,fixture[2]+.4),INSPECTION_BODY),false,"near-only fixture has actual matching collision");
 assert(residenceDoorReach(src,src.entranceX+.85*src.sinYaw*src.unitsPerMetreX,src.entranceZ+.85*src.cosYaw*src.unitsPerMetreZ)!<1);
 t.diagnostic(JSON.stringify({seed,code:f.code,owner:f.ownerId,door:src.entranceAcrossM,tile:tile.key,floor:[l,n,r,z],fixtures:p.shell.farmsteadFixtures.length,triangles:p.mesh.geometry.indices.length/3,leaf:range,hinge:state.angle,priorOverlapM2:overlap(old),remainingOverlapM2:overlap(next),supportReceipts:p.mesh.supports,ceilingReceipts:p.mesh.ceilingUndersides}));
});
}
