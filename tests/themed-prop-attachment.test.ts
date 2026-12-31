import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {makeMedievalPropGeometry} from "../src/medieval-prop-art.ts";
import {buildMedievalWoodVariant} from "../src/medieval-prop-wood-variants.ts";
import {buildMedievalVesselVariant,type MedievalVesselBuilder} from "../src/medieval-prop-vessel-variants.ts";
import {buildResidenceDressing,residenceDressingRecipe} from "../src/residence-dressing-art.ts";
import {buildMedievalWorldProp} from "../src/medieval-world-prop-recipes.ts";
import {buildMedievalPoiDressingArt} from "../src/medieval-poi-dressing-art.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";

type Point=readonly [number,number,number];
type Box={c:Point;s:Point;band:number};
const witness=()=>{
 const boxes:Box[]=[],faces:Array<{p:readonly Point[];band:number}>=[];
 return {boxes,faces,draw:{
  box(x:number,y:number,z:number,w:number,h:number,d:number,_tint:Point,band=0){boxes.push({c:[x,y,z],s:[w,h,d],band});},
  quad(a:Point,b:Point,c:Point,d:Point,_tint:Point,band=0){faces.push({p:[a,b,c,d],band});},
 }};
};
const lo=(b:Box,i:number)=>b.c[i]-b.s[i]/2,hi=(b:Box,i:number)=>b.c[i]+b.s[i]/2;
const overlap=(a:Box,b:Box,i:number)=>Math.min(hi(a,i),hi(b,i))-Math.max(lo(a,i),lo(b,i));
const close=(a:number,b:number)=>Math.abs(a-b)<1e-9;
const inside=(p:Point,b:Box)=>p.every((x,i)=>x>lo(b,i)&&x<hi(b,i));
const hash=(g:unknown)=>createHash("sha256").update(JSON.stringify(g)).digest("hex");
const valid=(g:{positions:number[];normals:number[];uvs:number[];colors:number[]},n:number)=>{
 assert.equal(g.positions.length,n*9);
 assert.equal(g.normals.length,n*9);
 assert.equal(g.uvs.length,n*6);
 assert.equal(g.colors.length,n*12);
 assert(g.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));
 assert(g.uvs.every(v=>v>0&&v<1));
 for(let i=0;i<g.normals.length;i+=3)assert(Math.abs(Math.hypot(...g.normals.slice(i,i+3))-1)<1e-9);
};

test("workbench top planks contact both original apron rails without filling seams",()=>{
 const {boxes,draw}=witness();
 buildMedievalWoodVariant({...draw,pot(){assert.fail("wood only");}},"table",0);
 const planks=boxes.filter(b=>close(b.c[1],.435)),rails=boxes.filter(b=>close(Math.abs(b.c[2]),.36)&&close(b.s[2],.09));
 assert.equal(planks.length,5);assert.equal(rails.length,2);
 for(const p of planks)for(const a of rails){
  assert(close(overlap(p,a,1),.0005)&&overlap(p,a,0)>0&&overlap(p,a,2)>0);
 }
 for(const [i,p] of planks.entries())if(i>0)assert(close(lo(p,0)-hi(planks[i-1],0),.008));
 valid(makeMedievalPropGeometry("table",0),204);
 assert.equal(hash(makeMedievalPropGeometry("table",1)),"8016bb19582d476b3c163eb8b3b09112a6fc6ed1c6361c9b6d21b03a29751225");
});

test("both vase upper handle edges enter the actual faceted shoulder",()=>{
 const {boxes,draw}=witness();
 let rings:Parameters<MedievalVesselBuilder["pot"]>[0]=[],sides=0;
 buildMedievalVesselVariant({...draw,pot(r,n){rings=r;sides=n;}},"vase",1);
 assert.equal(boxes.length,6);assert.equal(sides,10);
 const upper=boxes.filter(b=>b.c[1]>.3);
 assert.equal(upper.length,2);
 // Radius of the outer shoulder at a selected height; conservative inscribed
 // polygon chord, not the larger continuous radius or an AABB.
 const outerRadius=(y:number)=>{
  const a=rings.findIndex(([h],i)=>i<10&&h<=y&&rings[i+1][0]>=y);
  assert(a>=0);const [y0,r0]=rings[a],[y1,r1]=rings[a+1];
  return (r0+(r1-r0)*(y-y0)/(y1-y0))*Math.cos(Math.PI/sides);
 };
 for(const b of upper){
  const inner=Math.abs(b.c[0])-b.s[0]/2;
  assert(close(inner,.16));assert(b.band===2);
  for(const y of [lo(b,1),hi(b,1)])assert(outerRadius(y)-inner>.005);
 }
 valid(makeMedievalPropGeometry("vase",1),332);
 assert.equal(hash(makeMedievalPropGeometry("vase",0)),"61016b85115688e1aec017da2fee3b4aa3ec5ba54c905152f657129738e64586");
 assert.equal(hash(makeMedievalPropGeometry("vase",2)),"6b5c85a30ce59fdbcdb4ea8490657d87527e93c544c34438f8ba9655ced0dc33");
});

test("trail marker plaque contacts its original board in both variants",()=>{
 for(const variant of [0,1]){
  const {boxes,draw}=witness();buildMedievalWorldProp(draw,"trail-marker",variant);
  const plaque=boxes.find(b=>close(b.s[0],.113)&&close(b.s[2],.011));
  const board=boxes.find(b=>close(b.c[2],.069)&&close(b.s[2],.085));
  assert(plaque&&board);assert(close(overlap(plaque,board,2),.001));
  assert(overlap(plaque,board,0)>0&&overlap(plaque,board,1)>0);
  assert(close(hi(plaque,2)-hi(board,2),.01)&&plaque.band===2);
  const g=themedArtGeometry({family:"natural",kind:"trail-marker",variant});assert(g);valid(g,96);
 }
});

test("maintained and worn washstand basins contact their actual wooden surfaces",()=>{
 const {boxes,faces,draw}=witness();
 buildResidenceDressing(draw,residenceDressingRecipe("washstand","maintained"));
 const table=boxes.find(b=>close(b.c[1],.202)&&close(b.s[1],.102));
 const inner=boxes.find(b=>b.band===2&&close(b.s[1],.038));
 assert(table&&inner);
 const bowl=faces.filter(f=>f.band===2).flatMap(f=>f.p);
 const bottom=Math.min(...bowl.map(p=>p[1]));
 assert(close(hi(table,1)-bottom,.001)&&close(lo(inner,1)-bottom,.01));
 assert(bowl.filter(p=>close(p[1],bottom)).every(p=>p[0]>lo(table,0)&&p[0]<hi(table,0)&&p[2]>lo(table,2)));
 const g=themedArtGeometry({family:"residence",kind:"washstand",variant:0});
 const worn=themedArtGeometry({family:"residence",kind:"washstand",variant:1});
 assert(g&&worn);valid(g,260);valid(worn,228);
 assert.deepEqual(worn.sizeM,g.sizeM);assert.deepEqual(worn.sizeM,[.60,1.02,.43]);
 // The worn emitter added by #1224 is a distinct mesh, not a second
 // palette of the stock recipe. Its first 12 triangles are the tabletop
 // and triangles 168–227 form the actual deep basin including its base.
 const bounds=(mesh:typeof g,start:number,end:number,axis:number)=>{
  const values:number[]=[];
  for(let i=start*9+axis;i<end*9;i+=3)values.push(mesh.positions[i]*mesh.sizeM[axis]);
  return [Math.min(...values),Math.max(...values)];
 };
 for(const axis of [0,1,2]){
  const stock=bounds(g,0,260,axis),updated=bounds(worn,0,228,axis);
  assert(updated.every((v,i)=>close(v,stock[i])));
 }
 const boardY=bounds(worn,0,12,1),basinY=bounds(worn,168,228,1);
 assert(close(Math.min(boardY[1],basinY[1])-Math.max(boardY[0],basinY[0]),.001));
 for(const axis of [0,2]){
  const board=bounds(worn,0,12,axis),basin=bounds(worn,168,228,axis);
  assert(basin[0]>board[0]&&basin[1]<board[1],"actual basin must sit within its wooden tabletop footprint");
 }
});

test("hanging lantern stem enters all four roof faces and both original loop sides",()=>{
 for(const variant of [0,1]){
  const {boxes,faces,draw}=witness();buildMedievalPoiDressingArt(draw,"hanging-lantern",variant);
  const stem=boxes.find(b=>close(b.s[0],.081)&&close(b.s[2],.062));
  const loops=boxes.filter(b=>close(Math.abs(b.c[0]),.048)&&close(b.c[1],.452));
  assert(stem);assert.equal(loops.length,2);
  assert.equal(faces.length,4);assert(stem.band===1);
  for(const f of faces){
   const peak=f.p.reduce((a,b)=>a[1]>b[1]?a:b);
   const base=f.p.filter(p=>close(p[1],.208));assert.equal(base.length,2);
   const mid=base[0].map((x,i)=>(x+base[1][i])*.5) as unknown as Point;
   const sample=peak.map((x,i)=>.98*x+.02*mid[i]) as unknown as Point;
   assert(inside(sample,stem));
  }
  for(const b of loops){assert(close(overlap(stem,b,0),.004)&&overlap(stem,b,1)>0&&overlap(stem,b,2)>0);}
  assert(close(Math.max(...boxes.map(b=>hi(b,1))),.5));
  const g=themedArtGeometry({family:"poi",kind:"hanging-lantern",variant});assert(g);valid(g,136);
 }
});
