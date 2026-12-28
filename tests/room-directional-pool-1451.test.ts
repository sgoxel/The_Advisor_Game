import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
const sites=[
 {seed:"ADVISOR-0126-ALDERWICK",name:"Gar Keep",x:-44907.05476478573,z:15098.24239143859},
 {seed:"ADVISOR-0126-KERRAN",name:"Alderwick Tower",x:-30821.994365089144,z:14947.845005389965},
] as const;
if(isMainThread){
 for(const site of sites)test("actual "+site.name+" native reflected pool follows selected mount",async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:site});const result=await new Promise<unknown>((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",n=>{if(n)reject(new Error("worker "+n));});});t.diagnostic(JSON.stringify(result));
 });
}else{
 const site=workerData as typeof sites[number];Object.assign(globalThis,{__ADVISOR_SEED__:site.seed});
 const [{featuresFor,finalSurfaceAt},{inspectionTile},{buildTile},{buildResidenceTileShell},{residenceDressingRooms},{LocalRenderFrame},{planNativeKeepInterior},{retainResidenceLeaf}]=await Promise.all([
 import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-dressing-stream.ts"),import("../src/render-frame.ts"),import("../src/keep-native-plan.ts"),import("../src/residence-detail-leaf.ts")]);
 const tile=inspectionTile(site.x,site.z)!,feature=featuresFor(tile).find(q=>q.name===site.name&&q.kind==="keep");assert(feature);
 const exterior=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),source=exterior.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.keepInteriorPilot&&source.closedLeafDetailRange&&exterior.residenceGlass?.indices.length);
 const plan=planNativeKeepInterior(site.seed,tile,feature);assert(plan?.projected&&plan.glass.length===plan.windows.length);
 const leaf=retainResidenceLeaf(exterior.detail,source.closedLeafDetailRange);assert(leaf);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,site.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035,nativeExterior:{tile,serial:7,sourceId:source.interiorId,geometry:leaf},requireNativeExterior:true});assert(packet);
 const draw={plan:packet.shell,placement:packet.placement,floorYM:packet.floor.floorY},frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(packet,feature.code);
 const render=(x:number,z:number,y:number)=>{const q=packet.placement.toWorld(x,z,y),v=frame.sourceToRender(q.x,q.z,q.y);return [v.x,v.y,v.z] as const;};
 const {createKeepFloorDressing}=await import("../src/keep-floor-dressing.ts");
 const {selectResidenceLight}=await import("../src/residence-room-light.ts");
 const {roomBounce,roomBouncePool,roomBouncePoolFor,roomBounceContains,residenceBounceEmission}=await import("../src/residence-room-bounce.ts");
 const {residencePropBounceWeight,residencePropBounceEmission}=await import("../src/residence-prop-bounce.ts");
 const {nativeMasonryBounceWeight,nativeMasonryBounceEmission}=await import("../src/residence-native-wall-bounce.ts");
 const {WORLD_SURFACE}=await import("../src/world-metal.ts");
 let authorized=true;const stream=createKeepFloorDressing(packet,tile,source,()=>authorized);assert(stream);
 const result=[];
 for(const room of rooms){
  const roof=packet.shell.floors[room.storey+1]?.yM!==undefined?packet.shell.floors[room.storey+1].yM-packet.shell.slabThicknessM:packet.shell.ceiling.yM;
  const [l,n,r,f]=room.rect,cx=(l+r)*.5,cz=(n+f)*.5,cy=(roof+room.floorYM)*.5;
  const point={acrossM:cx,inwardM:cz,aboveFloorM:room.floorYM};
  const rows=stream.update(point,500+room.storey*500,true),active=new Set(rows.map(p=>p.id));
  const lamps=rows.filter(p=>p.residenceLight?.roomKey===room.key);assert.equal(lamps.length,4);
  const selected=selectResidenceLight(rows,room.key,active);assert(selected);
  const b=roomBounce(draw,source.interiorId,selected,frame,{packet,source});assert(b);
  const loc=packet.placement.fromWorld(selected);assert.deepEqual(b.lamp,[loc.acrossM-cx,loc.aboveFloorM-cy,loc.inwardM-cz]);
  const near=[b.lamp[0],room.floorYM-cy,b.lamp[2]] as const,far=[-b.lamp[0],room.floorYM-cy,-b.lamp[2]] as const,
   ceilingNear=[b.lamp[0],roof-cy,b.lamp[2]] as const,ceilingFar=[-b.lamp[0],roof-cy,-b.lamp[2]] as const;
  const weights=[near,far,ceilingNear,ceilingFar].map(p=>roomBouncePool(p,b.half,b.lamp));
  assert(weights[0]>.99&&weights[0]>2*weights[1]&&weights[2]<.24&&weights[3]<.13&&weights[3]<weights[2]);
  const propNear=residencePropBounceWeight(b,render(cx+near[0],cz+near[2],room.floorYM+.5)),
   propFar=residencePropBounceWeight(b,render(cx+far[0],cz+far[2],room.floorYM+.5));
  assert(propNear>2*propFar&&propFar>0);
  assert.equal(residencePropBounceWeight(b,render(r+.1,cz,room.floorYM+.5)),0);
  assert(!roomBounceContains(b,render(cx,cz,roof+.1)));
  // Same wall plane, two x positions / heights, exact semantic tag and
  // inward native face normal. Outside-facing and above-floor rows stay off.
  const sign=b.lamp[0]<0?1:-1,side=sign>0?l:r;
  const wNear=render(side,loc.inwardM,room.floorYM+1),wFar=render(side,2*cz-loc.inwardM,roof-.02);
  const normal=[sign*b.across[0]/Math.hypot(b.across[0],b.across[2]),0,sign*b.across[2]/Math.hypot(b.across[0],b.across[2])] as const;
  const wn=nativeMasonryBounceWeight(b,wNear,normal,WORLD_SURFACE.interiorMasonry),
   wf=nativeMasonryBounceWeight(b,wFar,normal,WORLD_SURFACE.interiorMasonry);
  assert(wn>wf&&wf>0);assert.equal(nativeMasonryBounceWeight(b,wNear,[-normal[0],0,-normal[2]],WORLD_SURFACE.interiorMasonry),0);
  assert.equal(nativeMasonryBounceWeight(b,wNear,normal,WORLD_SURFACE.stone),0);
  assert(!roomBounce(draw,source.interiorId,{...selected,residenceLight:{...selected.residenceLight!,enabled:false}},frame,{packet,source}));
  assert(!roomBounce(draw,source.interiorId,selected,frame,{packet,source:{...source,interiorId:"foreign"}}));
  const roster={source:{id:"residence/"+feature.code,serial:7,props:rows,residenceLightRoom:room.key},presented:active};
  const multi=roomBounce(draw,source.interiorId,selected,frame,{packet,source},roster);assert(multi&&multi.otherLamps.length===3);
  const pools=[multi.lamp,...multi.otherLamps],under=pools.map(p=>roomBouncePoolFor([p[0],room.floorYM-cy,p[2]],multi));
  assert(under.every(v=>v>.99&&v<=1)); // max, never sum
  const midFloor=roomBouncePoolFor([0,room.floorYM-cy,0],multi),midCeiling=roomBouncePoolFor([0,roof-cy,0],multi);
  assert(midFloor<.55&&midFloor>.24&&midCeiling<.14);
  const missing=lamps.find(p=>p!==selected)!;
  const dropped=roomBounce(draw,source.interiorId,selected,frame,{packet,source},{...roster,presented:new Set(rows.filter(p=>p!==missing).map(p=>p.id))});assert.equal(dropped?.otherLamps.length,2);
  const disabled=roomBounce(draw,source.interiorId,selected,frame,{packet,source},{...roster,source:{...roster.source,props:rows.map(p=>p===missing?{...p,residenceLight:{...p.residenceLight!,enabled:false}}:p)}});assert.equal(disabled?.otherLamps.length,2);
  const moved=roomBounce(draw,source.interiorId,selected,frame,{packet,source},{...roster,source:{...roster.source,props:rows.map(p=>p===missing?{...p,y:p.y+1}:p)}});assert.equal(moved?.otherLamps.length,2);
  const wrong=roomBounce(draw,source.interiorId,selected,frame,{packet,source},{...roster,source:{...roster.source,id:"residence/foreign"}});assert.equal(wrong?.otherLamps.length,0);
  const duplicate=roomBounce(draw,source.interiorId,selected,frame,{packet,source},{...roster,source:{...roster.source,props:[...rows,...lamps]}});assert.equal(duplicate?.otherLamps.length,3);
  const other=lamps.find(p=>p!==selected)!;const shifted=roomBounce(draw,source.interiorId,other,frame,{packet,source});assert(shifted);
  assert.notDeepEqual(shifted.lamp,b.lamp);assert(roomBouncePool(near,b.half,b.lamp)>roomBouncePool(near,shifted.half,shifted.lamp));
  const rebased=new LocalRenderFrame(tile.minX+tile.size*.65,tile.minZ+tile.size*.4),rb=roomBounce(draw,source.interiorId,selected,rebased,{packet,source});assert(rb);assert.deepEqual(rb.lamp,b.lamp);
  for(const w of [false,true])for(const shader of [residenceBounceEmission(w),residencePropBounceEmission(w),nativeMasonryBounceEmission(w)]){
   assert(shader.includes("poolBelow")&&shader.includes("poolDelta.xz")&&shader.includes("*.5,1.5,2.4")&&shader.includes(".08+.16*poolBelow+(.12+.64*poolBelow)")&&shader.includes("pool=max(pool,")&&shader.includes("OtherLamp2.w>0.0")&&!shader.includes("OtherLamp3"));
  }
  result.push({level:room.storey,selected:selected.id,anchor:b.lamp,nearFloor:weights[0],farFloor:weights[1],nearCeiling:weights[2],farCeiling:weights[3],propNear,propFar,wallNear:wn,wallFar:wf,multiCount:pools.length,under,midFloor,midCeiling});
 }
 authorized=false;assert.equal(stream.activeRoom({acrossM:0,inwardM:2,aboveFloorM:0}),undefined);
 parentPort!.postMessage({owner:feature.code,tile:tile.key,rooms:result});
}
