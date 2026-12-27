import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {seededResidenceDressing} from "../src/residence-dressing-art.ts";
import {KEEP_PILOT} from "../src/keep-native-plan.ts";
import {CHATEAU_PILOT} from "../src/chateau-native-plan.ts";
import {featuresFor,finalSurfaceAt,WORLD_SEED} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {buildTile} from "../src/geometry.ts";
import {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import {residenceActualPlane} from "../src/residence-room-light.ts";
import {createKeepFloorDressing} from "../src/keep-floor-dressing.ts";
import {residenceDressingRooms} from "../src/residence-dressing-stream.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {assertHallDensity,hallRenderBudget} from "./fortification-hall-density-check.ts";

const worn={family:"residence",kind:"low-stool",variant:1} as const;
const maintained={family:"residence",kind:"low-stool",variant:0} as const;
const sha=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const point=(g:NonNullable<ReturnType<typeof themedArtGeometry>>,i:number)=>g.positions.slice(i*3,i*3+3);
const eps=1e-9;
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:number[],b:number[])=>a.map((v,i)=>v-b[i]);
const dot=(a:number[],b:number[])=>a.reduce((n,v,i)=>n+v*b[i],0);

function geometryProof(){
 const g=themedArtGeometry(worn)!;assert(g);assert.equal(g.triangles,64);assert.equal(g.positions.length,64*9);
 assert.deepEqual(g.sizeM,[.40,.44,.41]);assert.equal(themedArtId(worn),"residence/low-stool/1");
 const stock=themedArtGeometry(maintained)!;
 assert.equal(stock.triangles,240);
 assert.equal(sha(stock),"844008696c408ae5eea59ad092b4bb692081a528f98d19a6d854232062157322");
 assert.equal(sha(themedArtGeometry({...maintained,visual:"briar-round-stool"})),"e6afd57348b128e86057e9d7604173dc3e2af25506fc58aaffaa904f973d5652");
 assert.equal(sha(themedArtGeometry({...worn,visual:"briar-round-stool"})),"fbd969b835ff7abd81d401d553dc5c824d85a43b9b10656593a7f3e30b3d9b95");
 assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5);
 assert.equal(Math.max(...g.positions.filter((_,i)=>i%3===1)),.5);
 for(const axis of [0,1,2]){
  const all=g.positions.filter((_,i)=>i%3===axis),original=stock.positions.filter((_,i)=>i%3===axis);
  assert(Math.min(...all)>=Math.min(...original)-eps&&Math.max(...all)<=Math.max(...original)+eps);
 }
 assert(g.uvs.every((v,i)=>i%2===0?v>=.009-eps&&v<=1/3-.009+eps:v>=.025-eps&&v<=.975+eps));
 const key=(v:number[])=>v.map(x=>x.toFixed(10)).join(",");
 // Each contiguous shell must have two opposing directed edge incidences
 // and a positive oriented volume. UV fan corners never degenerate.
 for(const [start,end] of [[0,28],[28,40],[40,52],[52,64]]){
  const edges=new Map<string,number>();let volume=0;
  for(let i=start;i<end;i++){
   const a=point(g,i*3),b=point(g,i*3+1),c=point(g,i*3+2),n=cross(sub(b,a),sub(c,a));
   assert(Math.hypot(...n)>eps);
   assert(dot(n,g.normals.slice(i*9,i*9+3))>0);
   volume+=dot(a,cross(b,c))/6;
   const uv=g.uvs.slice(i*6,i*6+6),signed=(uv[2]-uv[0])*(uv[5]-uv[1])-(uv[3]-uv[1])*(uv[4]-uv[0]);
   assert(Math.abs(signed)>eps);
   for(const [x,y] of [[a,b],[b,c],[c,a]]){
    const k=key(x)+"/"+key(y);edges.set(k,(edges.get(k)??0)+1);
   }
  }
  assert(volume>0);for(const [k,v] of edges){const [a,b]=k.split("/");assert.equal(v,1);assert.equal(edges.get(b+"/"+a),1);}
 }
 const feet=[...new Map(Array.from({length:g.positions.length/3},(_,i)=>point(g,i)).filter(p=>p[1]===-.5).map(p=>[key(p),p])).values()];
 assert.equal(feet.length,12);return feet;
}

const cases=[
 {name:"Reedwell worn ordinary low-stool",x:-48956.78519395507,z:11609.20859091165,owner:KEEP_PILOT.id,floors:[0]},
 {name:"Lakewell worn ordinary low-stool and maintained control",x:-46849.97681009974,z:14122.004262357414,owner:CHATEAU_PILOT.owner,floors:[0,1]},
] as const;
for(const c of cases)test(c.name, {timeout:120000},()=>{
 assert.equal(WORLD_SEED,KEEP_PILOT.seed);
 const feet=geometryProof(),tile=inspectionTile(c.x,c.z)!;assert(tile);
 const feature=featuresFor(tile).find(f=>f.code===c.owner);assert(feature);
 const stock=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=stock.residenceInteriorSources?.find(s=>s.interiorId===c.owner);assert(source?.closedLeafDetailRange);
 const sample=(t:number)=>finalSurfaceAt(source.entranceX-t*source.sinYaw*source.unitsPerMetreX,
  source.entranceZ-t*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,WORLD_SEED,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(p);
 const stream=createKeepFloorDressing(p,tile,source,()=>true);assert(stream);
 const rooms=residenceDressingRooms(p,source.interiorId),frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 for(const [i,floor] of c.floors.entries()){
  const room=rooms.find(r=>r.storey===floor&&(c.owner===KEEP_PILOT.id||r.key.endsWith("/GALLERY")));assert(room);
  const [l,n,r,f]=room.rect,pos={acrossM:(l+r)/2,inwardM:(n+f)/2,aboveFloorM:room.floorYM};
  const rows=stream.update(pos,400+i*300,true);
  assert.equal(stream.activeRoom(pos),room.key);
  const own=rows.filter(q=>q.id.startsWith(room.key+"/")&&q.art.family!=="wood-tabletop");
  const gallery=c.owner!==KEEP_PILOT.id;
  assertHallDensity(p,tile,room,own,gallery);
  assert.equal(own.filter(q=>!q.residenceLight).length,gallery?10:15);
  const stool=own.find(q=>q.id===room.key+"/low-stool");assert(stool&&stool.art.family==="residence"&&stool.art.kind==="low-stool"&&!stool.art.visual);
  const recipe=seededResidenceDressing("low-stool",WORLD_SEED,source.interiorId,floor);
  const expected=c.owner===KEEP_PILOT.id||floor===1?1:0;
  assert.equal(stool.art.variant,expected);assert.equal(recipe.condition,expected?"worn":"maintained");
  const g=themedArtGeometry(stool.art)!;assert.equal(g.triangles,expected?64:240);
  const local=p.placement.fromWorld(stool);
  const lift=floor===0?.035:0;
  assert(Math.abs(local.aboveFloorM-g.sizeM[1]/2-room.floorYM-lift)<.004);
  const doorX=gallery?-p.placement.fromWorld({x:source.centreX,z:source.centreZ,y:source.centreY}).acrossM:0;
  assert(Math.abs(local.acrossM-(gallery?6.15-doorX:-3.6))<.004);
  assert(Math.abs(local.inwardM-(gallery?7.8:5.4))<.004);
  for(const [x,,z] of feet)if(expected)assert(residenceActualPlane(p,frame,local.acrossM+x*.40,local.inwardM+z*.41,room.floorYM,true));
  const budget=hallRenderBudget(rows);
  console.log(JSON.stringify({owner:c.name,floor,condition:recipe.condition,triangles:g.triangles,propCount:own.filter(q=>!q.residenceLight).length,feet:expected?12:0,budget}));
 }
});
