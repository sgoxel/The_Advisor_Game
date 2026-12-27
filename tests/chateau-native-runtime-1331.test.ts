import {ALD_ART_ROOM,ALD_ART_RECIPES,aldArtSlot,aldStockGroup,aldArtGroup} from "../src/ald-original-art-metadata.ts";
import {assertAldGalleryTrial} from "./ald-gallery-trial-check.ts";
import {assertHallDensity,hallRenderBudget} from "./fortification-hall-density-check.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {featuresFor,finalSurfaceAt,WORLD_SEED,type Tile,tileForPosition} from "../src/world.ts";
import {inspectionTile,inspectionHalo} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt,beginDoorInspection} from "../src/inspection-entry-target.ts";
import {buildResidenceTileShell,planResidencePrewarmShell} from "../src/residence-tile-shell.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {createInspectionNativeWorld} from "../src/inspection-native-world.ts";
import {inspectDoorMode} from "../src/debug-mode.ts";
import {LazySimulation} from "../src/simulation.ts";
import {INSPECTION_BODY,stepInspection,type InspectionPose} from "../src/inspection-locomotion.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {CHATEAU_PILOT,GREYFIELD_FOUR_PILOT,KERRAN_ALD_PILOT,planNativeChateau,chateauDoorProjection} from "../src/chateau-native-plan.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {planResidenceShell,residenceDoorPartitions} from "../src/residence-shell.ts";
import {roomDoorPoint} from "../src/residence-door-frame.ts";
import {buildTile} from "../src/geometry.ts";
import type {TileGeometry} from "../src/geometry-core.ts";
import {createKeepFloorDressing} from "../src/keep-floor-dressing.ts";
import {residenceDressingRooms} from "../src/residence-dressing-stream.ts";
import {roomBounce,roomBounceContains} from "../src/residence-room-bounce.ts";
import {selectResidenceLight} from "../src/residence-room-light.ts";
import {seededResidenceDressing} from "../src/residence-dressing-art.ts";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {makeBillboardPlacementGuard} from "../src/billboard-placement-guard.ts";
import {heroGroundCoverForTile,billboardFitsGround} from "../src/hero-ground-cover.ts";
import {billboardGuardRadius,wideGrassGuardRadius} from "../src/ground-billboard-data.ts";
import {retainResidenceLeaf} from "../src/residence-detail-leaf.ts";
const witnesses=WORLD_SEED===KERRAN_ALD_PILOT.seed?
 [{name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478,profile:KERRAN_ALD_PILOT}] as const:
 [{name:"Lakewell Hall",x:-46849.97681009974,z:14122.004262357414,profile:CHATEAU_PILOT},{name:"Greyfield Tower",x:-47536.73124403151,z:10112.624961004529,profile:GREYFIELD_FOUR_PILOT}] as const;
for(const site of witnesses)test("actual native "+site.name+" locked normally, shared Debug hinge and "+site.profile.storeys+"-floor stream",async t=>{
 const {profile}=site,storeys=profile.storeys,tile=inspectionTile(site.x,site.z)!,f=featuresFor(tile).find(f=>f.code===profile.owner)!;assert(f);assert.equal(tile.key,profile.tile);assert.equal(f.name,site.name);
 const c=planNativeChateau(WORLD_SEED,tile,f)!;assert(c&&c.storeys===storeys);assert(!planNativeChateau(WORLD_SEED,tile,f,6));assert(!planNativeChateau(WORLD_SEED,{...tile,key:"foreign"},f));assert(!planNativeChateau("foreign-seed",tile,f));const door=chateauDoorProjection(f)!;
 const plan=inspectionEntryPlanAt({x:f.x,z:f.z});assert(plan.kind==="door"&&plan.code===f.code&&Math.hypot(plan.door.x-door.x,plan.door.z-door.z)<.000001);
 const tiles=new Map<string,Tile>();for(const pt of [...plan.candidates,{x:f.x,z:f.z},...[-6.9,0,6.9].flatMap(x=>[.2,6,12].map(z=>c.toWorld(x,z,0)))])for(const q of inspectionHalo(inspectionTile(pt.x,pt.z)!)!)tiles.set(q.key,q);
 type P={data?:TileGeometry;natural?:{surfaceVertices:number};error?:string};type Native=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
 let packet:P|undefined,owner:TileGeometry|undefined;const indices=new Map<string,Native>(),before=globalThis.fetch,self=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(p:P){packet=p;}}});
 globalThis.fetch=async input=>{const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);if(url.protocol!=="file:")throw new Error("CPU test offline");return new Response(await readFile(url));};
 try{const {renderTileJob}=await import("../src/tile-render-worker.ts");for(const [id,q] of tiles){packet=undefined;await renderTileJob({tile:q,kind:"detail",includeResidenceInteriorSources:true},performance.now());const p=packet as P|undefined;assert(p?.data&&p.natural,p?.error);const s=captureInspectionTileSource(p.natural.surfaceVertices,p.data);assert(s);const i=buildInspectionNativeIndex(...s.layerArgs);assert(i);indices.set(id,i);if(id===tile.key)owner=p.data;}}finally{globalThis.fetch=before;if(self)Object.defineProperty(globalThis,"self",self);else Reflect.deleteProperty(globalThis,"self");}
 assert(owner);const source=owner.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(source?.chateauInteriorPilot&&source.closedLeafDetailRange&&source.hasWindowOpenings);assert.equal(source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0],30);assert(retainResidenceLeaf(owner.detail,source.closedLeafDetailRange));assert.equal(source.ownerId,undefined);
 assert.equal(source.entranceX,door.x);assert.equal(source.entranceZ,door.z);
 const access=new LazySimulation().residenceCameraAccess(undefined,source);assert(!access.ok);assert.equal(inspectDoorMode(access.ok,false,true),"denied");assert.equal(inspectDoorMode(access.ok,true,true),"debug");
 // Coarse stock owner uses same physical tall envelope but no bogus fine receipt.
 for(const level of [15,13]){
  const coarse=tileForPosition(f.x,f.z,level),coarseData=buildTile(coarse,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
  assert(!coarseData.residenceInteriorSources?.some(s=>s.interiorId===f.code));
  // Exact same pitched ridge is emitted by ordinary coarser LOD geometry,
  // not the stock 10m box or an artificial separate proxy owner.
  const ridge=c.toWorld(c.roof.ridgeHalfM,6.5,c.roof.ridgeY),g=coarseData.structures;
  const x=ridge.x-(coarse.minX+coarse.size/2),z=ridge.z-(coarse.minZ+coarse.size/2);
  assert(g.positions.some((v,i)=>i%3===0&&Math.abs(v-x)<.0001&&Math.abs(g.positions[i+2]-z)<.0001&&Math.abs(g.positions[i+1]*M-ridge.y)<.003),"same native ridge at LOD "+level);
 }
 const frame=new LocalRenderFrame(plan.door.x,plan.door.z),project=(p:{x:number;z:number;y:number})=>{const q=frame.sourceToRender(p.x,p.z,p.y);return {x:q.x*M,y:p.y,z:q.z*M};};
 let opened=false,active:ReturnType<typeof buildResidenceWalkContact>;
 const world=createInspectionNativeWorld({frame,index:q=>indices.get(q.key),tileAtSource:p=>inspectionTile(p.x,p.z),neighbourhood:inspectionHalo,isDryWalkable(p){const q=finalSurfaceAt(p.x,p.z);return q.walkable&&q.water.kind==="none"&&q.deckHeight===null;},openResidenceLeaf:(q,id)=>opened&&q.key===tile.key&&id===source.interiorId,activeResidence:()=>active});
 const first=beginDoorInspection(plan,frame,world);assert(first?.grounded);let pose:InspectionPose=first;
 const seam=(a:number)=>{const p=project(c.toWorld(c.doorX,a,0));return world.portalSurfacePoint(p.x,p.z)?.heightM;};const outsideY=seam(-.2),insideY=seam(.2);assert(outsideY!==undefined&&insideY!==undefined);
 // The ordinary runtime prewarm must accept precisely the certified five-floor
 // owner, not run the capped stock planner and silently strand Debug intent.
 const entry=buildResidenceEntryPlan(WORLD_SEED,source);assert(entry);
 assert.equal(planResidenceShell(entry,storeys,c.heightM),undefined);
 const warm=planResidencePrewarmShell(tile,WORLD_SEED,source,entry);assert(warm?.storeys===storeys&&warm.stairs.length===storeys-1);
 assert.equal(planResidencePrewarmShell(tile,WORLD_SEED,{...source,authoredStoreys:6},entry),undefined);
 assert.equal(planResidencePrewarmShell(tile,WORLD_SEED,{...source,entranceX:source.entranceX+.01},entry),undefined);
 assert.equal(planResidencePrewarmShell(tile,WORLD_SEED,{...source,chateauInteriorPilot:undefined},entry),undefined);
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY,insideY},{groundFloorRenderLiftM:.035});assert(p&&p.shell.storeys===storeys&&p.mesh.roomLeaves.length===storeys*2);assert.deepEqual(p.shell,warm);
 assert.equal(buildResidenceTileShell(tile,WORLD_SEED,{...source,authoredStoreys:6},{outsideY,insideY}),undefined);
 const rooms=residenceDressingRooms(p,source.interiorId);assert.equal(rooms.length,storeys*3);
 let approved=false;const stream=createKeepFloorDressing(p,tile,source,()=>approved)!;assert(stream);assert.equal(stream.update({acrossM:0,inwardM:2,aboveFloorM:0},0,true).length,0);approved=true;
 assert.equal(stream.update({acrossM:0,inwardM:-.1,aboveFloorM:0},200,true).length,0);
 let grassRoots=0,wideRoots=0;
 if(profile===GREYFIELD_FOUR_PILOT){
   const guard=makeBillboardPlacementGuard(tile);for(let x=-7.45;x<=7.45;x+=.4)for(let z=.05;z<12.95;z+=.4){const q=c.toWorld(x,z,0);assert.equal(finalSurfaceAt(q.x,q.z).groundMaterial,"Settlement");assert.equal(guard.settlementCoverAt?.(q.x,q.z,.3),false);}
   for(const q of tiles.values()){
     const g=makeBillboardPlacementGuard(q),cover=heroGroundCoverForTile(q,undefined,g.blocked,g.settlementCoverAt);
     for(const root of cover.plants){const v=p.placement.fromWorld(root),a=v.acrossM+c.doorX,b=v.inwardM,r=billboardGuardRadius(root),excludes=(r:number)=>Math.abs(a)>7.5+r-.03||b< -r+.03||b>13+r-.03;grassRoots++;assert(excludes(r));const wide=wideGrassGuardRadius(root);if(root.kind==="grass"&&(wide<=r||billboardFitsGround(root,undefined,g.blocked,g.settlementCoverAt,undefined,wide))){wideRoots++;assert(excludes(wide));}}
   }
 }
 const identities=new Set<string>();let now=400;
 for(const [roomIndex,room] of rooms.entries()){
   const [l,n,r,f]=room.rect,pos={acrossM:(l+r)/2,inwardM:(n+f)/2,aboveFloorM:room.floorYM};
   const rows=stream.update(pos,now,true);now+=300;
   const active=stream.activeRoom(pos);assert.equal(active,room.key);assert.equal(stream.evidence().generated.length,roomIndex+1,"only current admitted room generated");
   const own=rows.filter(q=>q.id.startsWith(room.key+"/")&&q.art.family!=="wood-tabletop"),lamps=own.filter(q=>q.residenceLight);
   const trial=profile===KERRAN_ALD_PILOT&&room.storey<2&&room.key.endsWith("/GALLERY");
   assert.equal(own.filter(q=>!q.residenceLight).length,room.key.endsWith("/GALLERY")?(trial?25:10):1,JSON.stringify({room:room.key,own}));assert(lamps.length>=1);if(room.key.endsWith("/GALLERY"))assertHallDensity(p,tile,room,own.filter(q=>!q.id.includes("/hall-trial-v2/")),true);
   if(trial)assertAldGalleryTrial(p,tile,room,own,c.doorX,source);else assert(own.every(q=>!q.id.includes("/hall-trial-v2/")));
   for(const row of own){assert(themedArtGeometry(row.art));assert(!identities.has(row.id));identities.add(row.id);
     if(row.art.family==="residence")assert.equal(row.art.variant,seededResidenceDressing(row.art.kind,profile.seed,source.interiorId,row.id.includes("/hall-trial-v2/")&&row.art.kind==="food-hutch"?1:room.storey).condition==="maintained"?0:1);
   }
   const lamp=selectResidenceLight(rows,active,new Set(rows.map(q=>q.id)));assert(lamp);
   const bounce=roomBounce({plan:p.shell,placement:p.placement},source.interiorId,lamp,frame);assert(bounce);
   const sample=(x:number,z:number,y:number)=>{const w=p.placement.toWorld(x,z,y),q=frame.sourceToRender(w.x,w.z,w.y);return [q.x,q.y,q.z] as const;};
   assert(roomBounceContains(bounce,sample(pos.acrossM,pos.inwardM,room.floorYM)));assert(!roomBounceContains(bounce,sample(pos.acrossM,pos.inwardM,room.floorYM-.25)));
 }
 const stockProps=stream.props.filter(q=>q.art.family!=="wood-tabletop");const hallBudget=hallRenderBudget(stockProps);if(profile===KERRAN_ALD_PILOT){const selected=selectThemedRenderProps(stockProps.map(q=>({id:q.id,group:themedArtId(q.art),distanceM:Math.hypot(q.x-f.x,q.z-f.z)*M,triangles:themedArtGeometry(q.art)!.triangles,...(q.art.family==="cafe"?{supplemental:true as const}:{})})),"low");assert.equal(selected.selected.length,120);assert.equal(selected.submittedTriangles,hallBudget.triangles);assert.equal(selected.groups,hallBudget.groups);
 const candidates=stockProps.map(q=>{const slot=aldArtSlot({id:"residence/"+source.interiorId,serial:7,residenceLightRoom:ALD_ART_ROOM},q);return {...q,slot,group:slot?aldStockGroup(slot):themedArtId(q.art),distanceM:Math.hypot(q.x-f.x,q.z-f.z)*M,triangles:themedArtGeometry(q.art)!.triangles,...(q.art.family==="cafe"?{supplemental:true as const}:{})};});assert.equal(candidates.filter(q=>q.slot).length,2);const pending=selectThemedRenderProps(candidates,"low"),after=selectThemedRenderProps(candidates.map(q=>q.slot?{...q,group:aldArtGroup(q.slot),triangles:ALD_ART_RECIPES[q.slot.kind].triangles}:q),"low");assert.equal(pending.selected.length,120);assert.equal(pending.groups,16);assert.equal(after.selected.length,120);assert.equal(after.groups,16);assert(after.submittedTriangles<=24000);assert.deepEqual(after.selected.map(q=>q.id).sort(),pending.selected.map(q=>q.id).sort());t.diagnostic(JSON.stringify({stockSlotBudget:{count:pending.selected.length,groups:pending.groups,triangles:pending.submittedTriangles},alternateBudget:{count:after.selected.length,groups:after.groups,triangles:after.submittedTriangles}}));}t.diagnostic(JSON.stringify({hallBudget}));assert.equal(stream.lightSwitches().length,storeys*3);assert.equal(stockProps.filter(q=>!q.residenceLight).length,storeys*12+(profile===KERRAN_ALD_PILOT?30:0));assert.equal(stream.props.filter(q=>q.residenceLight).length,storeys*6);approved=false;assert.equal(stream.activeRoom({acrossM:0,inwardM:2,aboveFloorM:0}),undefined);
 const point=(a:number,b:number,y=0)=>project(p.placement.toWorld(a,b,y)),local=()=>p.placement.fromWorld({...frame.renderToSource(pose.feet.x/M,pose.feet.z/M),y:pose.feet.y});
 const move=(a:number,b:number,max=900)=>{const end=point(a,b),distance=()=>Math.hypot(pose.feet.x-end.x,pose.feet.z-end.z);for(let i=0;i<max&&distance()>.075;i++){const {x,z}=pose.feet;pose=stepInspection({...pose,yaw:Math.atan2(end.x-x,z-end.z)},{forward:true,back:false,left:false,right:false},1/60,world);assert(pose.feet.y>=p.floor.floorY-.05,JSON.stringify({target:[a,b],actual:local()}));}for(let i=0;i<60&&!pose.grounded;i++)pose=stepInspection(pose,{forward:false,back:false,left:false,right:false},1/60,world);return distance();};
 assert(move(0,1.2,150)>.7,"closed actual native leaf blocks traversal");opened=true;
 const angles=new Map<string,number>();
 // Conservative test-only solid envelopes: the new art is static by design,
 // but the normal route should remain clear even if its visible footprints block.
 const trialBoxes=stream.props.filter(q=>q.id.includes("/hall-trial-v2/")&&q.art.family!=="cafe"&&q.art.family!=="wood-tabletop").map(q=>{const r=themedArtGeometry(q.art)!,loc=p.placement.fromWorld(q),angle=q.yaw-Math.atan2(-source.sinYaw,-source.cosYaw),a=(Math.abs(Math.cos(angle))*r.sizeM[0]+Math.abs(Math.sin(angle))*r.sizeM[2])/2,b=(Math.abs(Math.sin(angle))*r.sizeM[0]+Math.abs(Math.cos(angle))*r.sizeM[2])/2;const v=[point(loc.acrossM-a,loc.inwardM-b,loc.aboveFloorM-r.sizeM[1]/2),point(loc.acrossM-a,loc.inwardM+b,loc.aboveFloorM+r.sizeM[1]/2),point(loc.acrossM+a,loc.inwardM-b,loc.aboveFloorM-r.sizeM[1]/2),point(loc.acrossM+a,loc.inwardM+b,loc.aboveFloorM+r.sizeM[1]/2)];return {minX:Math.min(...v.map(t=>t.x)),maxX:Math.max(...v.map(t=>t.x)),minY:Math.min(...v.map(t=>t.y)),maxY:Math.max(...v.map(t=>t.y)),minZ:Math.min(...v.map(t=>t.z)),maxZ:Math.max(...v.map(t=>t.z))};});
 active=buildResidenceWalkContact(p.shell,p.floor.floorY,{project:point,local(x,z){return p.placement.fromWorld({...frame.renderToSource(x/M,z/M),y:0});}},key=>angles.get(key)??0,true,()=>trialBoxes);assert(active);
 const at=(a:number,b:number,h:number)=>{const gap=move(a,b);assert(gap<.095,JSON.stringify({target:[a,b,h],gap,actual:local()}));assert(pose.grounded&&Math.abs(local().aboveFloorM-h)<.08,JSON.stringify({target:[a,b,h],actual:local()}));};
 at(0,1.3,0);const shift=c.doorX;
 assert.equal(world.clear(point(3.3-shift,.8,1.3),point(3.3-shift,-.4,1.3),{...INSPECTION_BODY,radiusM:.06,heightM:.1}),false,"native transparent pane blocks real aperture");
 for(const s of p.shell.stairs){
  const x=(s.opening[0]+s.opening[2])/2,y=p.shell.floors[s.fromLevel].yM,Y=p.shell.floors[s.toLevel].yM;
  at(x,1.3,y);at(x,s.endZM+.65,Y);at(0,s.endZM+.65,Y);at(0,1.3,Y);
 }
 const top=p.shell.floors.at(-1)!.yM,door5=residenceDoorPartitions(p.shell).find(r=>r.floor===storeys-1&&r.opening.left>0)!;assert(door5);
 const mid=(door5.opening.left+door5.opening.right)/2;
 at(0,7.55,top);at(mid,7.55,top);assert(move(mid,10.7,150)>1,"highest private leaf blocks");
 at(mid,7.55,top);angles.set(door5.doorKey,86);at(mid,10.7,top);at(mid,7.55,top);at(mid,1.3,top);
 for(const s of [...p.shell.stairs].reverse()){
  const x=(s.opening[0]+s.opening[2])/2,y=p.shell.floors[s.fromLevel].yM,Y=p.shell.floors[s.toLevel].yM;
  at(0,1.3,Y);at(0,s.endZM+.65,Y);at(x,s.endZM+.65,Y);at(x,1.3,y);
 }
 at(0,1.3,0);at(0,-1.2,0);opened=false;active=undefined;assert(move(0,1.2,150)>.7);
 t.diagnostic(JSON.stringify({owner:source.interiorId,tile:tile.key,tiles:tiles.size,normal:"locked",debug:storeys+" floors and same exterior",door:plan.door,stance:plan.candidates[0],footY:insideY,roomCount:rooms.length,fixtures:stockProps.filter(q=>!q.residenceLight).length,lanterns:stream.props.filter(q=>q.residenceLight).length,grassRoots,wideRoots,local:local()}));
});
