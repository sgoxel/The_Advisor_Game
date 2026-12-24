import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {featuresFor,finalSurfaceAt,WORLD_SEED,type Tile} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt,beginDoorInspection} from "../src/inspection-entry-target.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectDoorMode} from "../src/debug-mode.ts";
import {LazySimulation} from "../src/simulation.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {KEEP_PILOT,planNativeKeepInterior} from "../src/keep-native-plan.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";

test("actual fine Reedwell keeper portal is locked normally and Debug-only native staircase can be entered and exited",async t=>{
 const tile=inspectionTile(-48956.78519395507,11609.20859091165)!,feature=featuresFor(tile).find(f=>f.code===KEEP_PILOT.id)!;assert(feature);
 const keep=planNativeKeepInterior(WORLD_SEED,tile,feature)!;assert(keep);
 const plan=inspectionEntryPlanAt({x:feature.x,z:feature.z});assert(plan.kind==="door"&&plan.code===feature.code);
 const tiles=new Map<string,Tile>();for(const pt of [...plan.candidates,{x:feature.x,z:feature.z},...[-6.9,0,6.9].flatMap(x=>[.2,6,12].map(z=>keep.toWorld(x,z,0)))])for(const q of inspectionHalo(inspectionTile(pt.x,pt.z)!)!)tiles.set(q.key,q);
 type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};type Native=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let packet:P|undefined,owner:TileGeometry|undefined;const indices=new Map<string,Native>(),before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw new Error("CPU test offline");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [id,q] of tiles){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as P|undefined;assert(p?.data&&p.natural,p?.error);const c=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(c);const i=buildInspectionNativeIndex(...c.layerArgs);assert(i);indices.set(id,i);if(id===tile.key)owner=p.data;}}finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(owner);const source=owner.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.keepInteriorPilot&&source.closedLeafDetailRange&&source.hasWindowOpenings);assert.equal(source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0],30);assert(retainResidenceLeaf(owner.detail,source.closedLeafDetailRange));
 const access=new LazySimulation().residenceCameraAccess(undefined,source);assert(!access.ok);assert.equal(inspectDoorMode(access.ok,false,true),"denied");assert.equal(inspectDoorMode(access.ok,true,true),"debug");
 const frame=new LocalRenderFrame(plan.door.x,plan.door.z),project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let opened=false,active:ReturnType<typeof buildResidenceWalkContact>;
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===source.interiorId,activeResidence:()=>active});
 const first=beginDoorInspection(plan,frame,world);assert(first?.grounded);let pose:InspectionPose=first;
 const seam=(a:number)=>{const p=project(keep.toWorld(0,a,0));return world.portalSurfacePoint(p.x,p.z)?.heightM;};const outsideY=seam(-.2),insideY=seam(.2);assert(outsideY!==undefined&&insideY!==undefined);
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{groundFloorRenderLiftM:.035});assert(p&&p.shell.storeys===3);
 const point=(a:number,b:number,y=0)=>project(p.placement.toWorld(a,b,y)),local=()=>p.placement.fromWorld({...frame.renderToSource(pose.feet.x/M,pose.feet.z/M),y:pose.feet.y});
 const move=(a:number,b:number,max=900)=>{const end=point(a,b),distance=()=>Math.hypot(pose.feet.x-end.x,pose.feet.z-end.z);for(let i=0;i<max&&distance()>.075;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(end.x-x,z-end.z)},{forward:true,back:false,left:false,right:false},1/60,world);assert(pose.feet.y>=p.floor.floorY-.05,JSON.stringify({target:[a,b],actual:local()}));}for(let i=0;i<60&&!pose.grounded;i++)pose=stepInspection(pose,{forward:false,back:false,left:false,right:false},1/60,world);return distance();};
 assert(move(0,1.2,150)>.7,"closed actual native leaf blocks traversal");opened=true;
 active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local(x,z){return p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:0});}},undefined,true);assert(active);
 const at=(a:number,b:number,h:number)=>{const gap=move(a,b);assert(gap<.095,JSON.stringify({target:[a,b,h],gap,actual:local()}));assert(pose.grounded&&Math.abs(local().aboveFloorM-h)<.08,JSON.stringify({target:[a,b,h],actual:local()}));};
 at(0,1.6,0);
 assert.equal(world.clear(point(2.5,.8,1.3),point(2.5,-.4,1.3),{...INSPECTION_BODY,radiusM:.06,heightM:.1}),false,"native transparent pane physically closes the real aperture");
 assert.equal(world.clear(point(3.8,.8,1.3),point(3.8,-.4,1.3),{...INSPECTION_BODY,radiusM:.06,heightM:.1}),false,"adjacent thick masonry remains solid");
 at(0,3.49,0);
 for(const stair of p.shell.stairs){const x=(stair.opening[0]+stair.opening[2])/2,y=p.shell.floors[stair.fromLevel].yM,next=p.shell.floors[stair.toLevel].yM;at(x,3.49,y+stair.riseM);at(x,stair.endZM+.6,next);at(0,stair.endZM+.6,next);if(stair.toLevel+1<p.shell.storeys)at(0,3.49,next);}
 for(const stair of [...p.shell.stairs].reverse()){const x=(stair.opening[0]+stair.opening[2])/2,y=p.shell.floors[stair.fromLevel].yM,next=p.shell.floors[stair.toLevel].yM;at(x,stair.endZM+.6,next);at(x,3.49,y+stair.riseM);at(0,3.49,y);if(stair.fromLevel>0)at(0,stair.endZM+.6,y);}
 at(0,1.6,0);at(0,-1.2,0);opened=false;active=undefined;assert(move(0,1.2,150)>.7);
 t.diagnostic(JSON.stringify({owner:source.interiorId,tile:tile.key,tiles:tiles.size,normal:"locked",debug:"entered 3 floors returned same doorway",local:local()}));
});
