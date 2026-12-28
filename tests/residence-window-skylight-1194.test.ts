import test from "node:test";
import assert from "node:assert/strict";
import * as pc from "playcanvas";
Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
const {residenceWindowSky,nativeWindowSkyPanes,windowSkyWeight,windowSkySource,windowSkyBatch,applyResidenceWindowSky,residenceWindowSkyShader}=await import("../src/residence-window-skylight.ts");
const {residenceBounceEmission,applyResidenceBounce,installResidenceBounce}=await import("../src/residence-room-bounce.ts");
const {residencePropBounceEmission,installResidencePropBounce}=await import("../src/residence-prop-bounce.ts");
const {nearSkyCelestial}=await import("../src/near-sky-celestial.ts");
const {nearSkySeedPhase}=await import("../src/near-sky-weather.ts");
const {daylightAt}=await import("../src/daylight.ts");
import type {ThemedWorldProp,ThemedWorldSource} from "../src/themed-world-scene.ts";
import type {Geometry} from "../src/geometry-core.ts";
const V=(x:number,y:number,z:number)=>[x,y,z] as const;
type Vec=ReturnType<typeof V>;
test("daylight adds an independent bounded term to both unchanged lamp chunks; clear leaves lamp parameters untouched",()=>{
 for(const w of [false,true]){
  const shell=residenceBounceEmission(w),prop=residencePropBounceEmission(w),sky=residenceWindowSkyShader(w,false);
  assert.match(shell,/dEmission=dAlbedo\*.*homeBounceGain\*inside\*toward\*shade/);assert.match(prop,/dEmission=dAlbedo\*.*homeBounceGain\*inside\*shade\*0.72/);
  for(const chunk of [shell,prop]){assert.match(chunk,/dEmission\+=dAlbedo\*.*homeSkyGain/);assert.match(chunk,/homeSkyGain.x>0.0/);}
  assert.doesNotMatch(sky.body,/dVertexNormalW|sunDirection/);
 }
 const m=new pc.StandardMaterial(),p=m.clone();installResidenceBounce(m);installResidencePropBounce(p);
 const lamp={origin:V(0,0,0),across:V(1,0,0),inward:V(0,0,1),half:V(2,1,2),gain:V(.71,.54,.35),lamp:V(0,.84,0),otherLamps:[]};
 const sky={...lamp,owner:"home",room:"home/FLOOR/0/ROOM/0",ids:["w"],panes:[[0,0,0,.6] as const],gain:V(.2,.3,.4)};
 for(const a of [m,p]){applyResidenceBounce(a,lamp);applyResidenceWindowSky(a,sky);assert.deepEqual(a.getParameter("homeSkyGain").data,[.2,.3,.4]);applyResidenceWindowSky(a,undefined);assert.deepEqual(a.getParameter("homeSkyGain").data,[0,0,0]);assert.deepEqual(a.getParameter("homeBounceGain").data,[...lamp.gain]);a.destroy();}
});
test("actual Valebrook room 2 has shaded native panes at 07:45 but a bounded sky contribution; sun-facing native room remains directional",async()=>{
 const seed="ADVISOR-0126-KERRAN";Object.assign(globalThis,{__ADVISOR_SEED__:seed});
 const {lonLatToSource,sourceToLonLat,CANONICAL_METRES_PER_SOURCE_UNIT:M}=await import("../src/planet.ts");
 const {inspectionTile}=await import("../src/inspection-view.ts");
 const {featuresFor,finalSurfaceAt}=await import("../src/world.ts");
 const {buildTile}=await import("../src/geometry.ts");
 const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
 const {LazySimulation}=await import("../src/simulation.ts");
 const {climateSampleAt}=await import("../src/climate.ts");
 const {residenceDressingRooms}=await import("../src/residence-dressing-stream.ts");
 const {planGenericHomeDressing}=await import("../src/residence-dressing-generic.ts");
 const {LocalRenderFrame,convertTileGeometryToEnu}=await import("../src/render-frame.ts");
 const {retainResidenceLeaf}=await import("../src/residence-detail-leaf.ts");
 const pt=lonLatToSource(-42.331329*Math.PI/180,-20.537763*Math.PI/180),tile=inspectionTile(-30824.8560132344,14954.97403002966)!;
 const f=featuresFor(tile).find(f=>f.name==="Valebrook House"&&f.code.endsWith("/RESIDENCE/58"));assert(f?.ownerId);
 const native=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}),home=native.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(home?.hasWindowOpenings&&home.closedLeafDetailRange&&native.residenceGlass);convertTileGeometryToEnu(tile,native);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(home.ownerId!),access=sim.residenceCameraAccess(home.ownerId,home);assert(identity&&access.ok);
 const sample=(d:number)=>finalSurfaceAt(home.entranceX-d*home.sinYaw*home.unitsPerMetreX,home.entranceZ-d*home.cosYaw*home.unitsPerMetreZ).surfaceHeight,leaf=retainResidenceLeaf(native.detail,home.closedLeafDetailRange);assert(leaf);
 const p=buildResidenceTileShell(tile,seed,home,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035,preparePhysicsProps:true,layoutFacts:{identity,zone:climateSampleAt(sourceToLonLat(home.centreX,home.centreZ),home.centreY).zone},nativeExterior:{tile,serial:1,sourceId:f.code,geometry:leaf},requireNativeExterior:true});assert(p);
 const local=p.placement.fromWorld({...pt,y:22.2}),rooms=residenceDressingRooms(p,f.code),room=rooms.find(r=>local.acrossM>=r.rect[0]&&local.acrossM<=r.rect[2]&&local.inwardM>=r.rect[1]&&local.inwardM<=r.rect[3]);assert(room?.key.endsWith("/ROOM/2"));
 const draw={plan:p.shell,placement:p.placement,floorYM:p.floor.floorY},frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),light=daylightAt(27900),b=residenceWindowSky(draw,home,room.key,frame,light.daylight,light.sky,true);assert(b);
 const render=(x:number,z:number,y:number,fr=frame)=>{const q=p.placement.toWorld(x,z,y),v=fr.sourceToRender(q.x,q.z,q.y);return V(v.x,v.y,v.z);};
 const sunAt=(seconds:number)=>{const c=nearSkyCelestial(seconds,nearSkySeedPhase(seed)),d=new pc.Quat().setFromEulerAngles(c.pitchDeg,c.yawDeg,0).transformVector(new pc.Vec3(0,1,0));return V(d.x,d.y,d.z);};
 const sun=sunAt(27900),origin=render(0,0,0),axis=(v:Vec)=>v.map((x,i)=>(x-origin[i])*M),xAxis=axis(render(1,0,0)),zAxis=axis(render(0,1,0)),dot=(a:readonly number[],d:readonly number[])=>a.reduce((s,x,i)=>s+x*d[i],0);
 const outward=(side:number)=>side===0?zAxis.map(x=>-x):side===1?xAxis:side===2?zAxis:xAxis.map(x=>-x);
 const panes=nativeWindowSkyPanes(home,room,p.shell.ceiling.yM,p.floor.floorY);assert.deepEqual(panes.map(p=>p.side).sort(),[2,3]);assert(panes.every(p=>dot(outward(p.side),sun)<0),"own apertures face away from sunrise");
 // Actual emitted panes, not plan-only evidence: trace short outward line through
 // the glass box without touching opaque facade geometry.
 function hit(o:Vec,d:Vec,g:Geometry){
  const a=g.positions,i=g.indices;let nearest=Infinity;
  for(let k=0;k<i.length;k+=3){const A=i[k]*3,B=i[k+1]*3,C=i[k+2]*3,u=V(a[B]-a[A],a[B+1]-a[A+1],a[B+2]-a[A+2]),v=V(a[C]-a[A],a[C+1]-a[A+1],a[C+2]-a[A+2]),h=V(d[1]*v[2]-d[2]*v[1],d[2]*v[0]-d[0]*v[2],d[0]*v[1]-d[1]*v[0]),det=dot(u,h);if(Math.abs(det)<1e-10)continue;
   const s=V(o[0]-a[A],o[1]-a[A+1],o[2]-a[A+2]),a0=dot(s,h)/det;if(a0<0||a0>1)continue;
   const q=V(s[1]*u[2]-s[2]*u[1],s[2]*u[0]-s[0]*u[2],s[0]*u[1]-s[1]*u[0]),b0=dot(d,q)/det,t=dot(v,q)/det;if(b0<0||a0+b0>1||t<=.003/M)continue;nearest=Math.min(nearest,t*M);
  }return nearest;
 }
 for(const pane of panes){const d=outward(pane.side) as unknown as Vec,point=render(pane.center[0],pane.center[2],pane.center[1]);const glassHit=hit(point,d,native.residenceGlass),wallHit=hit(point,d,native.structures);assert(glassHit<.30,JSON.stringify({pane,point,d,glassHit}));assert(wallHit>.30,JSON.stringify({pane,wallHit}));}
 const stamp={tileKey:tile.key,serial:1,seed,interiorId:f.code},rows=planGenericHomeDressing({tile,packet:p,source:home,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true,fixtures:[]},roomKeys:new Set([room.key])});
 assert.deepEqual(rows.map(r=>r.recipe.key).sort(),["kitchen-rack","sleeping-pallet","washstand"]);
 const owned=rows.map(r=>({id:r.id,art:{family:"residence",kind:r.recipe.key,variant:0},...r.worldCenter,yaw:r.yawRad} as ThemedWorldProp)),source:ThemedWorldSource={id:"residence/"+f.code,serial:1,props:owned,residenceLightRoom:room.key};
 assert(windowSkySource(source,source,b)&&!windowSkySource(source,{...source},b));assert(!windowSkySource({...source,residenceLightRoom:rooms[0].key},source,b));
 for(const [i,row] of rows.entries()){const q=render(row.sceneCenterM[0],row.sceneCenterM[2],row.sceneCenterM[1]);assert(windowSkyWeight(b,q)>.10);assert(windowSkyBatch([{row:owned[i],point:q}],new Set(owned),b));assert(!windowSkyBatch([{row:{...owned[i]},point:q}],new Set(owned),b));}
 assert.equal(windowSkyWeight(b,render(0,4,.5)),0);assert.equal(windowSkyWeight(b,render(0,6,-.2)),0);assert(!residenceWindowSky(draw,home,room.key,frame,0,light.sky,true));assert(!residenceWindowSky(draw,home,room.key,frame,light.daylight,light.sky,false));assert(!residenceWindowSky(draw,{...home,hasWindowOpenings:undefined},room.key,frame,light.daylight,light.sky,true));
 const other=rooms[0],facing=nativeWindowSkyPanes(home,other,p.shell.ceiling.yM,p.floor.floorY);assert(facing.some(p=>dot(outward(p.side),sun)>0),"actual other native room has sun-facing pane");
 const rb=new LocalRenderFrame(tile.minX+tile.size*.55,tile.minZ+tile.size*.45),re= residenceWindowSky(draw,home,room.key,rb,light.daylight,light.sky,true)!;assert(Math.abs(windowSkyWeight(b,render(-1.5,6.8,.5))-windowSkyWeight(re,render(-1.5,6.8,.5,rb)))<1e-4);
 const [l,n,r,f0]=room.rect;let blocked=0,total=0;for(let x=l+.12;x<r-.1;x+=.5)for(let z=n+.12;z<f0-.1;z+=.5){total++;if(Number.isFinite(Math.min(hit(render(x,z,.045),sun,p.mesh.geometry),hit(render(x,z,.045),sun,native.structures))))blocked++;}assert.equal(blocked,total,"actual shaded room floor: no fake direct beam");
 const noon=sunAt(43200),positive=facing.find(p=>dot(outward(p.side),noon)>.3);assert(positive);
 const t=(positive.center[1]-.045)/noon[1],fx=positive.center[0]-dot(xAxis,noon)*t,fz=positive.center[2]-dot(zAxis,noon)*t;
 assert(fx>other.rect[0]&&fx<other.rect[2]&&fz>other.rect[1]&&fz<other.rect[3]);
 const receiver=render(fx,fz,.045),glass=hit(receiver,noon,native.residenceGlass),opaque=Math.min(hit(receiver,noon,native.structures),hit(receiver,noon,p.mesh.geometry));
 assert(Number.isFinite(glass)&&opaque>glass+.20,"actual sun-facing aperture admits directional ray past frame and solid wall");
 console.log(JSON.stringify({directPositive:{room:other.key,pane:positive.id,receiver:[fx,fz],glass,opaque:Number.isFinite(opaque)?opaque:null},owner:f.code,room:room.key,panes:b.ids,weights:rows.map(r=>[r.recipe.key,windowSkyWeight(b,render(r.sceneCenterM[0],r.sceneCenterM[2],r.sceneCenterM[1]))]),gain:b.gain,facing:facing.map(p=>[p.id,dot(outward(p.side),sun)]),blocked,total}));
});
