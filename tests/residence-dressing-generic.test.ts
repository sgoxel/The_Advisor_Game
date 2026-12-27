import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import test from "node:test";

const seed=process.env.AD_GENERIC_HOME_TEST_SEED;
if(!seed){
 for(const route of ["ADVISOR-0126-ALDERWICK","ADVISOR-0126-KERRAN"]){
  test(route+" actual admitted shell confirms bounded generic home props", {timeout:120000}, ()=>{
   const env:NodeJS.ProcessEnv={...process.env,AD_GENERIC_HOME_TEST_SEED:route};
   delete env.NODE_TEST_CONTEXT;
   const r=spawnSync(process.execPath,["--experimental-strip-types","--test",fileURLToPath(import.meta.url)],{
    env,encoding:"utf8",timeout:110000,windowsHide:true,
   });
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+"\n"+r.stderr);
   assert.match(r.stdout,/real installed geometry/);
  });
 }
}else{
 test(seed+" real installed geometry, owner and inventory",async()=>{
  Object.assign(globalThis,{__ADVISOR_SEED__:seed});
  const {villages}=await import("../src/geography.ts");
  const {settlementHomeAnchorFor}=await import("../src/settlement-exterior.ts");
  const {featuresFor,tileForPosition,WORLD_SEED,finalSurfaceAt}=await import("../src/world.ts");
  const {inspectionTile}=await import("../src/inspection-view.ts");
  const {buildTile}=await import("../src/geometry.ts");
  const {LazySimulation}=await import("../src/simulation.ts");
  const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
  const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
  const {planGenericHomeDressing,genericHomeDressingCurrent}=await import("../src/residence-dressing-generic.ts");
  assert.equal(WORLD_SEED,seed);
  const k=seed==="ADVISOR-0126-KERRAN";
  const feature=k?featuresFor(tileForPosition(-30830.681277710733,14955.112046167415,14),true)
   .find(f=>f.kind==="residence"&&f.name==="Briar House"):(()=>{
    const {x,z}=settlementHomeAnchorFor(villages[0],37);
    return featuresFor(tileForPosition(x,z,14),true).find(f=>f.kind==="residence"&&f.code.endsWith("/RESIDENCE/37"));
   })();
  assert(feature);assert.equal(feature.name,k?"Briar House":"Hearthbrook House");assert(feature.ownerId);
  const tile=inspectionTile(feature.x,feature.z);assert(tile);
  const stock=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
  const source=stock.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.closedLeafDetailRange);
  const access=new LazySimulation().residenceCameraAccess(feature.ownerId,source);assert(access.ok);
  const sample=(t:number)=>finalSurfaceAt(source.entranceX-t*source.sinYaw*source.unitsPerMetreX,
   source.entranceZ-t*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
  const p=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(p);
  const stamp={tileKey:tile.key,serial:28,seed,interiorId:feature.code};
  const input={tile,packet:p,source,access,installed:stamp,opened:{...stamp},inventory:{stamp:{...stamp},complete:true as const,fixtures:[]}};
  const rows=planGenericHomeDressing(input);
  const expected=k?[["travel-trunk",0],["washstand",1],["low-stool",1]]:[["travel-trunk",0],["washstand",0],["food-hutch",0],["kitchen-rack",0]];
  assert.deepEqual(rows.map(r=>[r.recipe.key,r.storey]),expected);
  if(!k){assert.equal(p.shell.roomPlan?.rooms.length,3);assert.equal(rows[2].roomKey,p.shell.roomPlan?.rooms[2].id);}
  assert(rows.every(r=>r.recipe.physics==="static-dressing"));
  assert.equal(new Set(rows.map(r=>r.id)).size,expected.length);
  assert.deepEqual(planGenericHomeDressing(input),rows);
  assert.deepEqual(rows.flatMap(r=>r.visual?[r.visual]:[]),k?["briar-round-stool"]:[]);

  if(k){
   const {residenceDressingRooms,createResidenceDressingStream}=await import("../src/residence-dressing-stream.ts");
   const {residenceRoomPendant}=await import("../src/residence-room-light.ts");
   const rooms=residenceDressingRooms(p,source.interiorId),calls:string[][]=[];
   const generate=(keys?:ReadonlySet<string>)=>{assert(keys,"stock two floors must not request all fittings");calls.push([...keys]);return planGenericHomeDressing({...input,roomKeys:keys});};
   for(const room of rooms)assert.deepEqual(planGenericHomeDressing({...input,roomKeys:new Set([room.key])}),rows.filter(r=>r.storey===room.storey));
   const stream=createResidenceDressingStream(p,source.interiorId,generate,r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},x:r.worldCenter.x,y:r.worldCenter.y,z:r.worldCenter.z,yaw:r.yawRad}),r=>residenceRoomPendant(p,tile,r,source.interiorId));
   stream.update({acrossM:0,inwardM:1,aboveFloorM:0},0,true);
   assert.deepEqual(calls,[[rooms[0].key]]);assert.equal(stream.props.length,2);
   stream.update({acrossM:0,inwardM:5,aboveFloorM:2.8},200,true);
   assert.deepEqual(calls,[[rooms[0].key],[rooms[1].key]]);assert.equal(stream.props.length,5);
   assert(stream.props.some(r=>r.id===rows[2].id),"Briar historical upper stool retained");
  }
  // A new native stream after eviction receives only this owner's manually
  // switched room state. Exercise the same session API as the renderer.
  const {residenceDressingRooms,createResidenceDressingStream,createResidenceRoomLightSession}=await import("../src/residence-dressing-stream.ts");
  const {residenceRoomPendant}=await import("../src/residence-room-light.ts");
  const session=createResidenceRoomLightSession(),roomKeys=residenceDressingRooms(p,source.interiorId);
  assert(roomKeys.length>=2);
  const target=roomKeys[0],sibling=roomKeys[1],point=(r:typeof target)=>({acrossM:(r.rect[0]+r.rect[2])/2,inwardM:(r.rect[1]+r.rect[3])/2,aboveFloorM:r.floorYM});
  let currentSerial=28;
  const make=(serial:number,store=session)=>createResidenceDressingStream(p,source.interiorId,()=>[],()=>{throw Error("fixture-only test")},r=>residenceRoomPendant(p,tile,r,source.interiorId),false,true,store.bind(source.interiorId,()=>currentSerial===serial));
  const a=make(28);
  assert(a.lightSwitches().every(r=>r.enabled),"fresh native owner default unchanged");
  for(let i=0;i<8;i++)a.update(point(target),250*i,true,true);
  assert(a.props.some(q=>q.residenceLight?.roomKey===target.key&&q.residenceLight.enabled));
  assert(a.setRoomLight(target.key,false));
  assert(a.lightSwitches().find(r=>r.roomKey===sibling.key)?.enabled);
  assert(!a.props.some(q=>q.residenceLight?.roomKey===target.key&&q.residenceLight.enabled));
  currentSerial=29;
  assert(!a.setRoomLight(target.key,true),"evicted stream cannot write");
  const b=make(29);
  assert(!b.lightSwitches().find(r=>r.roomKey===target.key)?.enabled,"re-entry remembers OFF before fixture generation");
  assert(b.lightSwitches().find(r=>r.roomKey===sibling.key)?.enabled);
  assert(!a.setRoomLight(target.key,true),"old serial remains rejected");
  for(let i=0;i<8;i++)b.update(point(target),250*i,true,true);
  assert(b.props.some(q=>q.residenceLight?.roomKey===target.key&&q.residenceLight.enabled===false),"actual regenerated fixture remains OFF");
  const foreign=featuresFor(tileForPosition(feature.x,feature.z,14),true).find(q=>q.kind==="residence"&&q.code!==feature.code);
  assert(foreign,"real foreign native home");
  assert(!b.setRoomLight(foreign.code+"/FLOOR/0/OPEN-HALL",false));
  const foreignLease=session.bind(foreign.code,()=>true);
  assert.equal(foreignLease.initialOff().size,0,"other owner cannot inherit the prior switch");
  assert(!b.setRoomLight(target.key,true),"superseded owner cannot write");
  currentSerial=30;
  const c=make(30);
  assert(!c.lightSwitches().find(r=>r.roomKey===target.key)?.enabled);
  assert(c.setRoomLight(target.key,true));
  currentSerial=31;
  const d=make(31);
  assert(d.lightSwitches().find(r=>r.roomKey===target.key)?.enabled);
  assert(d.lightSwitches().find(r=>r.roomKey===sibling.key)?.enabled);
  assert(make(31,createResidenceRoomLightSession()).lightSwitches().every(r=>r.enabled),"new page session starts defaults without durable authority");

  // Same real native fixture/current owner, now with a separate sparse campaign
  // store. The actual controlled lamp must be supported by the installed room.
  const {createCampaign}=await import("../src/campaign.ts");
  const {createResidenceRoomLightDeltas}=await import("../src/residence-room-light-delta.ts");
  const campaign=createCampaign(1791362909000,seed),records=new Map<string,string>();
  let writes=0,removes=0;
  const storage={getItem:(key:string)=>records.get(key)??null,setItem(key:string,value:string){writes++;records.set(key,value);},removeItem(key:string){removes++;records.delete(key);}};
  const deltaScope={campaign:campaign.id,seed,owner:source.interiorId};
  const durable=(serial:number,store=createResidenceRoomLightSession())=>{
   const deltas=createResidenceRoomLightDeltas(storage,deltaScope);
   const stream=createResidenceDressingStream(p,source.interiorId,()=>[],()=>{throw Error("fixture-only");},
    r=>residenceRoomPendant(p,tile,r,source.interiorId),false,true,store.bind(source.interiorId,()=>currentSerial===serial,keys=>deltas.initialOff(keys)));
   return {stream,deltas};
  };
  assert(residenceRoomPendant(p,tile,target,source.interiorId)?.residenceLight?.roomKey===target.key,"existing native lamp support, not a fabricated circuit");
  const virgin=durable(31);assert.equal(writes,0);assert(virgin.stream.setRoomLight(target.key,false));
  assert.equal(virgin.stream.props.length,0,"native switch does not load a room");
  assert.equal(virgin.deltas.set(target.key,true,false,true),"saved");assert.equal(writes,1);
  currentSerial=32;assert(!virgin.stream.setRoomLight(target.key,true));
  const reopened=durable(32);assert.equal(reopened.stream.lightSwitches().find(r=>r.roomKey===target.key)?.enabled,false);
  assert(reopened.stream.lightSwitches().find(r=>r.roomKey===sibling.key)?.enabled);
  for(let i=0;i<8;i++)reopened.stream.update(point(target),250*i,true,true);
  assert(reopened.stream.props.some(q=>q.residenceLight?.roomKey===target.key&&q.residenceLight.enabled===false));
  assert.equal(writes,1,"new page/room admission retained durable OFF without another write");
  assert(reopened.stream.setRoomLight(target.key,true));assert.equal(reopened.deltas.set(target.key,false,true,true),"saved");
  assert.equal(removes,1);assert.equal(records.size,0);
  currentSerial=33;assert(durable(33).stream.lightSwitches().every(r=>r.enabled));

  const sameStamp={...stamp,serial:29};
  assert.deepEqual(planGenericHomeDressing({...input,installed:sameStamp,opened:sameStamp,
   inventory:{...input.inventory,stamp:sameStamp}}).map(r=>r.id),rows.map(r=>r.id));
  assert(!genericHomeDressingCurrent(rows[0],sameStamp,sameStamp));
  assert(genericHomeDressingCurrent(rows[0],stamp,input.opened));
  for(const row of rows.filter(row=>row.recipe.anchor==="ground-center")){
   const [x,y,z]=row.centerM,floor=p.shell.floors[row.storey];
   assert.equal(residenceFootSupport(p.shell,x,z,{minYM:floor.yM-.001,maxYM:floor.yM+.001}),floor.yM);
   const visualLift=row.sceneCenterM[1]-y;
   assert(Math.abs(visualLift-(row.storey===0?.035:0))<.001);
   assert(row.bounds.x1<-.86||row.bounds.x0>.86);
   const o=p.placement.fromWorld(row.worldCenter);
   assert(Math.abs(o.acrossM-x)<1e-6&&Math.abs(o.inwardM-z)<1e-6);
   for(const flight of p.shell.stairs){
    const [l,n,r,f]=flight.opening;
    assert(row.bounds.x1<l||row.bounds.x0>r||row.bounds.z1<n-.82||row.bounds.z0>f+.89);
   }
  }
  assert.deepEqual(planGenericHomeDressing({...input,inventory:undefined}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,access:undefined}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,access:{...access,actor:"not the resident"}}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,opened:sameStamp}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,source:{...source,entranceX:source.entranceX+.008}}),[]);
  const occupied={x0:-10,x1:10,y0:0,y1:6,z0:0,z1:15};
  assert.deepEqual(planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[occupied]}}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,mesh:{...p.mesh,supports:[]}}}),[]);
  assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,shell:{...p.shell,ceiling:{...p.shell.ceiling,panels:[]}}}}),[]);
  if(!k){
   const r=rows[3],rear=p.shell.roomPlan?.rooms[2],host=p.shell.roomPlan?.partitions[1];
   assert(r&&rear&&host);
   const [X,Y,Z]=r.centerM;
   assert(r.roomKey===rear.id&&r.supportKey==="native-right-partition/rear-face"&&r.recipe.anchor==="wall-lower-back");
   assert(Math.abs(X-1.7725)<1e-6&&Math.abs(Y-1.46)<1e-6&&Math.abs(Z-5.985)<1e-6);
   assert(Math.abs(r.bounds.z0-host.z-.06)<1e-6&&r.bounds.x0>1.37&&r.bounds.x1<2.17&&r.bounds.y0>=1.19);
   assert.deepEqual(r.sceneCenterM,r.centerM,"a real wall mount receives no render-floor lift");
   assert.deepEqual(r.worldCenter,p.placement.toWorld(X,Z,Y));
   assert.deepEqual(r.worldFront,p.placement.toWorld(X,Z+1,Y));
   const leaf=p.mesh.roomLeaves.find(row=>row.doorKey===host.doorKey);
   assert(leaf);
   const [left,,right]=p.shell.floors[0].panels[0];
   const hostInventoryFixture={x0:left,x1:right,y0:0,y1:p.shell.clearHeightM,z0:host.z-.065,z1:host.z+.065};
   assert.deepEqual(planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[hostInventoryFixture]}}),rows.slice(0,3),
     "an external fixture coincident with the host must not be silently removed");
   assert.deepEqual(planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[r.bounds]}}),rows.slice(0,3),
     "a furniture record occupying the mount denies the rack only");
   const g=p.mesh.geometry,idx=g.indices.slice(),face=leaf.start-48;
   idx.set(idx.slice(face,face+3),face+3);
   assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,mesh:{...p.mesh,geometry:{...g,indices:idx}}}}),rows.slice(0,3),
     "two copies of one triangle do not prove a solid rectangle");
   const moved=g.positions.slice();
   moved[idx[face]*3+2]+=.02;
   assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,mesh:{...p.mesh,geometry:{...g,positions:moved}}}}),rows.slice(0,3),
     "a displaced host vertex cannot support a separate ornament");
  }
  if(k){
   const [stairs]=p.shell.stairs;assert(stairs?.steps.length);
   assert.equal(stairs.steps.length,14);
   assert.deepEqual(planGenericHomeDressing({...input,packet:{...p,shell:{...p.shell,stairs:[]}}}),[]);
   assert.deepEqual(rows.slice(0,2).map(r=>r.centerM),[[-2.66,.28,5.22],[-2.66,2.8+.51,5.22]]);
   const seat=rows[2],floor=p.shell.floors[1],room=source.interiorId+"/FLOOR/1/OPEN-HALL";
   assert.equal(seat.roomKey,room);assert.equal(seat.supportKey,"floor/1/panel/1");
   assert.equal(seat.visual,"briar-round-stool");
   assert.equal(seat.id,JSON.stringify(["home-dressing-v1",seed,source.interiorId,room,1,"upper-hall-window-clear-seat"]));
   assert.equal(seat.yawRad,Math.PI/2);assert.deepEqual(seat.centerM,[-2.66,3.02,6.93]);
   assert.deepEqual(seat.sceneCenterM,seat.centerM);assert.deepEqual(seat.recipe.sizeM,[.40,.44,.41]);
   assert.equal(p.livedIn,undefined);assert(!p.physicsProps?.length);
   const {x0,x1,z0,z1}=seat.bounds;
   for(const x of [x0,-2.66,x1])for(const z of [z0,6.93,z1])
    assert.equal(residenceFootSupport(p.shell,x,z,{minYM:2.8-.001,maxYM:2.8+.001}),2.8);
   assert(floor.panels[1][1]===stairs.endZM&&x1<-.86&&x0>=floor.panels[1][0]+.79&&
    z0>stairs.endZM+.89+.31&&z0>rows[1].bounds.z1+.08,
    "unmodified upper washstand, landing transfer and exterior aperture all clear");
   const {buildResidenceWalkContact}=await import("../src/residence-walk-contact.ts");
   const {inspectionCollision}=await import("../src/inspection-contact.ts");
   const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
   const walk=buildResidenceWalkContact(p.shell,0,{project:(x,z,y)=>({x,z,y}),local:(x,z)=>({acrossM:x,inwardM:z})});
   assert(walk);
   const native=inspectionCollision({supports:()=>undefined,solids:walk.solids});
   const route=[[3.02,5.05],[0,5.05],[0,6.93],[-2.075,6.93]].map(([x,z])=>({x,z,y:2.8}));
   for(const [i,a] of route.slice(0,-1).entries()){
    const b=route[i+1];assert(native.clear(a,b,INSPECTION_BODY));assert(native.clear(b,a,INSPECTION_BODY));
   }
   assert.deepEqual(planGenericHomeDressing({...input,opened:undefined}),[]);
   assert.deepEqual(planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[seat.bounds]}}),rows.slice(0,2));
   const {themedArtGeometry,themedArtId}=await import("../src/themed-art-geometry.ts");
   const g=themedArtGeometry({family:"residence",kind:"low-stool",variant:0});
   assert(g);assert.equal(g.triangles,240);
   const worn=themedArtGeometry({family:"residence",kind:"low-stool",variant:1});assert(worn);assert.equal(worn.triangles,64);assert.deepEqual(worn.sizeM,g.sizeM);
   assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u>.008&&u<.333),"reuse only the shared wood atlas band");
   assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5,"stock feet reach the physical support");
   const art={family:"residence",kind:"low-stool",variant:seat.recipe.condition==="worn"?1:0,visual:seat.visual} as const;
   assert.match(themedArtId(art),/^residence\/low-stool\/[01]\/briar-round-stool$/);
   const newSeat=themedArtGeometry(art);
   assert(newSeat);assert.equal(newSeat.triangles,76);assert.deepEqual(newSeat.sizeM,seat.recipe.sizeM);
   const physical=Array.from({length:newSeat.positions.length/3},(_,i)=>
    newSeat.positions.slice(3*i,3*i+3).map((v,axis)=>v*newSeat.sizeM[axis]));
   const worldFeet=physical.filter(([,y])=>Math.abs(y+.22)<1e-12);
   assert.equal(new Set(worldFeet.map(p=>JSON.stringify(p))).size,16);
   for(const [dx,dy,dz] of worldFeet){
    // Existing quarter-turn maps visual +Z into room +X, and visual +X into room −Z.
    const x=seat.centerM[0]+dz,z=seat.centerM[2]-dx,y=seat.centerM[1]+dy;
    assert(Math.abs(y-2.8)<1e-10);
    assert.equal(residenceFootSupport(p.shell,x,z,{minYM:y-.001,maxYM:y+.001}),2.8);
   }
  }
  if(k){
   const mill=featuresFor(tileForPosition(-30821.691708870847,14960.368702168036,14),true)
    .find(f=>f.kind==="residence"&&f.name==="Mill House"&&f.code.endsWith("/RESIDENCE/56"));
   assert(mill?.ownerId);
   const millTile=inspectionTile(mill.x,mill.z);assert(millTile);
   const millSource=buildTile(millTile,{skipBaseTerrain:true,includeResidenceInteriorSources:true})
    .residenceInteriorSources?.find(r=>r.interiorId===mill.code);
   assert(millSource?.closedLeafDetailRange);
   const millAccess=new LazySimulation().residenceCameraAccess(mill.ownerId,millSource);assert(millAccess.ok);
   const height=(d:number)=>finalSurfaceAt(millSource.entranceX-d*millSource.sinYaw*millSource.unitsPerMetreX,
    millSource.entranceZ-d*millSource.cosYaw*millSource.unitsPerMetreZ).surfaceHeight;
   const millPacket=buildResidenceTileShell(millTile,seed,millSource,{outsideY:height(-.20),insideY:height(.20)},{groundFloorRenderLiftM:.035});assert(millPacket);
   const [first,middle,rear]=millPacket.shell.roomPlan?.rooms??[];
   assert(first&&middle&&rear&&millPacket.mesh.roomLeaves.length===2);
   const millStamp={tileKey:millTile.key,serial:34,seed,interiorId:mill.code};
   const candidate={tile:millTile,source:millSource,packet:millPacket,installed:millStamp,opened:millStamp,access:millAccess,
    inventory:{stamp:millStamp,complete:true as const,fixtures:[]}};
   const props=planGenericHomeDressing(candidate);
   assert.deepEqual(props.map(r=>r.recipe.key),["travel-trunk","washstand","food-hutch"],"narrow Mill House admits no fourth rack between egress and exterior window buffer");
   const baseline=[[-1.66,.28,1.6472],[-1.66,.51,4.5724]];
   assert(props.slice(0,2).every((r,i)=>r.centerM.every((v,j)=>Math.abs(v-baseline[i][j])<.001)));
   const h=props[2];assert(h.roomKey===rear.id&&h.supportKey==="floor/0/panel/0");
   assert(Math.abs(h.centerM[0]+1.66)<.001&&Math.abs(h.centerM[2]-6.9676)<.001);
   assert.equal(residenceFootSupport(millPacket.shell,h.centerM[0],h.centerM[2],{minYM:-.001,maxYM:.001}),0);
   assert(h.bounds.x1<-.86&&h.bounds.z0>rear.near&&h.bounds.z1<rear.far);
   assert.deepEqual(planGenericHomeDressing(candidate),props);
   const covered={x0:-10,x1:10,y0:-.05,y1:2,z0:rear.near,z1:rear.far};
   assert.deepEqual(planGenericHomeDressing({...candidate,inventory:{...candidate.inventory,fixtures:[covered]}}),props.slice(0,2));
   assert.deepEqual(planGenericHomeDressing({...candidate,packet:{...millPacket,mesh:{...millPacket.mesh,roomLeaves:millPacket.mesh.roomLeaves.slice(0,1)}}}),[]);
   assert.deepEqual(planGenericHomeDressing({...candidate,opened:undefined}),[]);
  }
  const rebuilt=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(rebuilt);
  assert.deepEqual(p.mesh,rebuilt.mesh,"existing door/floor/collision inputs are untouched");
 });
}
