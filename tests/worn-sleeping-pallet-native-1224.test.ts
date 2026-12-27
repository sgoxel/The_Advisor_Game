import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {featuresFor,WORLD_SEED,finalSurfaceAt} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {buildTile} from "../src/geometry.ts";
import {LazySimulation} from "../src/simulation.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import {planGenericHomeDressing} from "../src/residence-dressing-generic.ts";
import {sourceToLonLat} from "../src/planet.ts";
import {climateSampleAt} from "../src/climate.ts";
import {residenceFootSupport} from "../src/residence-foot-support.ts";
import {residenceActualPlane} from "../src/residence-room-light.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {retainedFixtureClearOfDoorSweep,verifyStockFloorRoutes} from "../src/residence-layout-admission.ts";

const worn={family:"residence",kind:"sleeping-pallet",variant:1} as const;
const maintained={family:"residence",kind:"sleeping-pallet",variant:0} as const;
const sha=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const point=(g:NonNullable<ReturnType<typeof themedArtGeometry>>,i:number)=>g.positions.slice(i*3,i*3+3);
const eps=1e-9;
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:number[],b:number[])=>a.map((v,i)=>v-b[i]);
const dot=(a:number[],b:number[])=>a.reduce((n,v,i)=>n+v*b[i],0);
const key=(v:number[])=>v.map(x=>x.toFixed(10)).join(",");
function shapeProof(){
 const g=themedArtGeometry(worn)!,stock=themedArtGeometry(maintained)!;
 assert.equal(g.triangles,168);assert.equal(stock.triangles,180);
 assert.equal(sha(stock),"9c06d676f4e95d9f9feddfca813dc74e3dc67749d4fe550b702cf1e7a753fc94");
 assert.equal(themedArtId(worn),"residence/sleeping-pallet/1");
 assert.deepEqual(g.sizeM,stock.sizeM);assert.deepEqual(g.sizeM,[.82,.50,1.70]);
 const bounds=(geo:typeof g,axis:number)=>{const a=geo.positions.filter((_,i)=>i%3===axis).map(v=>v*geo.sizeM[axis]);return [Math.min(...a),Math.max(...a)];};
 for(const a of [0,1,2])assert(bounds(g,a).every((v,i)=>Math.abs(v-bounds(stock,a)[i])<eps));
 assert(g.uvs.every((v,i)=>i%2===0?v>=.009-eps&&v<=1/3-.009+eps:v>=.025-eps&&v<=.975+eps));
 function shell(part:number){return Array.from({length:36},(_,i)=>point(g,part*36+i));}
 const metric=(p:number[])=>[p[0]*.82,(p[1]+.5)*.50,p[2]*1.70];
 const extent=(i:number,a:number)=>[Math.min(...shell(i).map(p=>metric(p)[a])),Math.max(...shell(i).map(p=>metric(p)[a]))];
 const overlap=(a:number[],b:number[])=>Math.min(a[1],b[1])-Math.max(a[0],b[0]);
 // Each of fourteen independent, closed lofts has positive volume and
 // exactly two opposing directed incidences per edge.
 for(let part=0;part<14;part++){
  const edges=new Map<string,number>();let volume=0;
  for(let j=0;j<12;j++){
   const i=part*12+j,a=point(g,i*3),b=point(g,i*3+1),c=point(g,i*3+2),n=cross(sub(b,a),sub(c,a));
   assert(Math.hypot(...n)>eps);assert(dot(n,g.normals.slice(i*9,i*9+3))>0);
   volume+=dot(a,cross(b,c))/6;
   const uv=g.uvs.slice(i*6,i*6+6);assert(Math.abs((uv[2]-uv[0])*(uv[5]-uv[1])-(uv[3]-uv[1])*(uv[4]-uv[0]))>eps);
   for(const [x,y] of [[a,b],[b,c],[c,a]]){const k=key(x)+"/"+key(y);edges.set(k,(edges.get(k)??0)+1);}
  }
  assert(volume>eps);
  for(const [k,v] of edges){const [a,b]=k.split("/");assert.equal(v,1);assert.equal(edges.get(b+"/"+a),1);}
 }
 // Each center straw pad has two real transverse supports including a
 // one-millimetre height joint; deck ends enter both side rails.
 for(const slat of [6,7]){
  for(const side of [2,3])for(const a of [0,1,2])assert(overlap(extent(slat,a),extent(side,a))>eps);
  for(const mattress of [8,9,10]){
   for(const a of [0,1,2])assert(overlap(extent(slat,a),extent(mattress,a))>eps);
   assert(Math.abs(overlap(extent(slat,1),extent(mattress,1))-.001)<eps);
  }
 }
 // Actual negative-Z headboard and pillow, positive-Z main blanket
 // retain the stock visual orientation without rotating a placement.
 assert(extent(5,2)[1]<-.7&&extent(5,1)[1]===.5);
 assert(extent(13,2)[1]<-.4&&extent(11,2)[1]>.5);
 for(const [lower,upper] of [[0,2],[1,3],[8,11],[9,11],[10,11],[11,12],[8,13],[9,13],[10,13]]){
  for(const a of [0,1,2])assert(overlap(extent(lower,a),extent(upper,a))>eps);
 }
 const feet=Array.from({length:14},(_,i)=>i).flatMap(i=>shell(i).map(metric).filter(p=>Math.abs(p[1])<eps));
 const unique=[...new Map(feet.map(p=>[key(p),p])).values()];assert.equal(unique.length,8);
 // Nine samples on each continuous runner footprint; all actual points
 // must be supported by the already-admitted real floor.
 const probes=[0,1].flatMap(i=>{const [x0,x1]=extent(i,0),[z0,z1]=extent(i,2);return [x0,(x0+x1)/2,x1].flatMap(x=>[z0,(z0+z1)/2,z1].map(z=>[x,z]));});
 return probes;
}

const cases=[
 {name:"Moss House",x:-48949.5081983319,z:11606.877119181345,rect:true,slot:"room-set/sleeping-pallet/4/1/1",room:"/FLOOR/0/ROOM/2",center:[1.46,.25,7.1463],yaw:Math.PI/2,storey:0,support:"floor/0/panel/0",count:6},
 {name:"Wheatfield House",x:-48958.65432995122,z:11609.167869826972,rect:false,slot:"floor-set/sleeping-pallet/0/2/0",room:"/FLOOR/1/OPEN-HALL",center:[-2.294,3.05,3.24],yaw:0,storey:1,support:"floor/1/panel/2",count:5},
] as const;
for(const c of cases)test("actual native worn sleeping-pallet "+c.name, {timeout:120000},()=>{
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 const probes=shapeProof(),tile=inspectionTile(c.x,c.z)!;assert(tile);
 const feature=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===c.name);assert(feature);
 const stock=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=stock.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.ownerId&&source.closedLeafDetailRange);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId),access=sim.residenceCameraAccess(source.ownerId,source);
 assert(identity&&access.ok);const facts={identity,zone:climateSampleAt(sourceToLonLat(source.centreX,source.centreZ),source.centreY).zone};
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035,...(c.rect?{layoutFacts:facts}:{})});assert(p);
 const stamp={tileKey:tile.key,serial:1,seed:WORLD_SEED,interiorId:feature.code};
 const input={tile,source,packet:p,access,layoutFacts:facts,installed:stamp,opened:stamp,inventory:{stamp,complete:true as const,fixtures:[]}};
 const rows=planGenericHomeDressing(input);assert.equal(rows.length,c.count);
 const pallets=rows.filter(r=>r.recipe.key==="sleeping-pallet");assert.equal(pallets.length,1);
 const [row]=pallets,room=source.interiorId+c.room;
 assert.equal(row.id,JSON.stringify(["home-dressing-v1",WORLD_SEED,source.interiorId,room,c.storey,c.slot]));
 assert.equal(row.roomKey,room);assert.equal(row.slotKey,c.slot);assert.equal(row.supportKey,c.support);
 assert.equal(row.recipe.condition,"worn");assert.equal(row.recipe.physics,"static-dressing");assert.equal(row.yawRad,c.yaw);
 assert(row.centerM.every((v,i)=>Math.abs(v-c.center[i])<eps));
 assert.deepEqual(planGenericHomeDressing({...input,roomKeys:new Set([room])}),rows.filter(q=>q.roomKey===room));
 const floor=p.shell.floors[c.storey].yM,frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 assert(Math.abs(row.sceneCenterM[1]-.25-floor-(c.storey===0?.035:0))<.00012);
 for(const [x,z] of probes){const a=row.centerM[0]+x*Math.cos(c.yaw)+z*Math.sin(c.yaw),b=row.centerM[2]-x*Math.sin(c.yaw)+z*Math.cos(c.yaw);
  assert.equal(residenceFootSupport(p.shell,a,b,{minYM:floor-.001,maxYM:floor+.001}),floor);
  assert(residenceActualPlane(p,frame,a,b,floor,true));
 }
 const b=row.bounds;
 for(const q of rows.filter(q=>q.id!==row.id))assert(b.x1<=q.bounds.x0||b.x0>=q.bounds.x1||b.z1<=q.bounds.z0||b.z0>=q.bounds.z1||b.y1<=q.bounds.y0||b.y0>=q.bounds.y1);
 if(c.rect)for(const d of p.shell.roomPlan!.partitions.filter(d=>d.rooms.includes(room)))assert(retainedFixtureClearOfDoorSweep(d,b,floor));
 else assert(verifyStockFloorRoutes(p,c.storey,rows.filter(r=>r.storey===c.storey)));
 console.log(JSON.stringify({name:c.name,slot:row.slotKey,condition:row.recipe.condition,floor,runnerSamples:probes.length,triangles:themedArtGeometry(worn)!.triangles,propCount:rows.length}));
});
