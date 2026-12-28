import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildMarketProp,marketPropRecipe} from '../src/market-prop-art.ts';
import {buildResidenceDressing,residenceDressingRecipe} from '../src/residence-dressing-art.ts';
import {buildMedievalPoiDressingArt} from '../src/medieval-poi-dressing-art.ts';
import {themedArtGeometry,type ThemedArtKey} from '../src/themed-art-geometry.ts';
type P=readonly [number,number,number];
type Box={c:P;s:P;band:number};
const witness=()=>{const boxes:Box[]=[],faces:{p:readonly P[];band:number}[]=[];return {boxes,faces,draw:{box(x:number,y:number,z:number,w:number,h:number,d:number,_rgb:P,band=0){boxes.push({c:[x,y,z],s:[w,h,d],band});},quad(a:P,b:P,c:P,d:P,_rgb:P,band=0){faces.push({p:[a,b,c,d],band});}}};};
const lo=(b:Box,i:number)=>b.c[i]-b.s[i]/2,hi=(b:Box,i:number)=>b.c[i]+b.s[i]/2;
const ov=(a:Box,b:Box,i:number)=>Math.min(hi(a,i),hi(b,i))-Math.max(lo(a,i),lo(b,i));
const near=(a:number,b:number)=>Math.abs(a-b)<1e-8;
const bounds=(p:number[])=>[0,1,2].map(i=>{const v=p.filter((_,k)=>k%3===i);return [Math.min(...v),Math.max(...v)];});
function rendered(key:ThemedArtKey,n:number,wanted:number[][]){const g=themedArtGeometry(key);assert(g);assert.equal(g.triangles,n);assert.equal(g.positions.length,n*9);assert.equal(g.uvs.length,n*6);assert.equal(g.normals.length,n*9);assert.equal(g.colors.length,n*12);assert(g.positions.every(Number.isFinite));assert(g.uvs.every(v=>v>0&&v<1));for(let i=0;i<g.normals.length;i+=3)assert(near(Math.hypot(...g.normals.slice(i,i+3)),1));bounds(g.positions).flat().forEach((v,i)=>assert(near(v,wanted.flat()[i])));return g;}
for(const variant of [0,1] as const){
 const cond=variant===0?'maintained':'worn';
 test(`merchant-stall ${variant}: every counter board contacts both rails`,()=>{const {boxes,draw}=witness();buildMarketProp(draw,marketPropRecipe('merchant-stall',variant));const boards=boxes.filter(b=>near(b.c[1],-.021)&&near(b.s[1],.053)),rails=boxes.filter(b=>near(b.c[1],-.10975)&&near(b.s[2],.057));assert.equal(boards.length,5);assert.equal(rails.length,2);for(const r of rails){assert(near(lo(r,1),-.177)&&r.band===0);for(const p of boards){assert(near(ov(p,r,1),.005)&&ov(p,r,0)>0&&ov(p,r,2)>0);}}rendered({family:'market',kind:'merchant-stall',variant},300,[[-.49,.49],[-.5,.496],[-.47,.474]]);});
 test(`travel-trunk ${cond}: eight risers connect both metal edges`,()=>{const {boxes,faces,draw}=witness();buildResidenceDressing(draw,residenceDressingRecipe('travel-trunk',cond));const strips=boxes.filter(b=>near(b.s[0],.059)&&near(b.s[1],.023)&&b.band===1),lid=boxes.filter(b=>near(b.s[0],.947));assert.equal(strips.length,10);assert.equal(lid.length,5);assert.equal(faces.length,8);for(const x of [-.305,.305]){const row=strips.filter(s=>near(s.c[0],x)).sort((a,b)=>a.c[2]-b.c[2]);assert.equal(row.length,5);for(const s of row){const wood=lid.find(b=>near(b.c[2],s.c[2]));assert(wood&&near(ov(wood,s,1),.0045));}for(let i=0;i<4;i++){const a=row[i],b=row[i+1],rising=b.c[1]>a.c[1],z=(a.c[2]+b.c[2])/2+(rising?-.00025:.00025);const f=faces.find(f=>near(f.p[0][2],z)&&near((f.p[0][0]+f.p[2][0])/2,x));assert(f&&f.band===1);const ys=f.p.map(p=>p[1]),y=Math.min(...ys),Y=Math.max(...ys);assert(near(hi(a.c[1]<b.c[1]?a:b,1)-y,.004));assert(near(Y-lo(a.c[1]>b.c[1]?a:b,1),.004));for(const p of f.p)assert(p[2]>lo(a,2)&&p[2]<hi(a,2)&&p[2]>lo(b,2)&&p[2]<hi(b,2));const [p,q,r]=f.p;const nz=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);assert(rising?nz<0:nz>0);}}
 const g=rendered({family:'residence',kind:'travel-trunk',variant},304,[[-.491,.491],[-.5,.4895],[-.492,.499]]);let metalRisers=0;for(let i=0;i<g.positions.length;i+=9){const p=g.positions.slice(i,i+9),normal=g.normals.slice(i,i+3),u=g.uvs.slice(i/9*6,i/9*6+6);const face=faces.find(f=>f.p.every(v=>near(v[2],p[2]))&&[p[0],p[3],p[6]].every(v=>f.p.some(w=>near(w[0],v)))&&[p[1],p[4],p[7]].every(v=>f.p.some(w=>near(w[1],v))));if(face){assert(near(Math.abs(normal[2]),1));assert(u.filter((_,k)=>k%2===0).every(v=>v>1/3&&v<2/3));metalRisers++;}}assert.equal(metalRisers,16);});
 test(`hearth-tool-basket ${cond}: both shafts enter the original carrier floor`,()=>{const {boxes,draw}=witness();buildResidenceDressing(draw,residenceDressingRecipe('hearth-tool-basket',cond));const floor=boxes.find(b=>near(b.c[1],-.453));assert(floor);const rods=boxes.filter(b=>b.band===1);assert.equal(rods.length,2);for(const rod of rods){assert(near(ov(floor,rod,1),.012)&&ov(floor,rod,0)>0&&ov(floor,rod,2)>0);const handle=boxes.find(b=>near(b.c[0],rod.c[0])&&b.band===0&&b.c[1]>.3);assert(handle&&ov(rod,handle,1)>0&&ov(rod,handle,0)>0&&ov(rod,handle,2)>0);}rendered({family:'residence',kind:'hearth-tool-basket',variant},192,[[-.4675,.4675],[-.5,.495],[-.4385,.4385]]);});
 test(`incense-dish ${variant}: rods enter the real faceted bowl floor`,()=>{const {boxes,faces,draw}=witness();buildMedievalPoiDressingArt(draw,'votive-incense-dish',variant);assert.equal(boxes.length,3);const height=(x:number,z:number)=>{const hits:number[]=[];for(const {p} of faces){for(const [a,b,c] of [[p[0],p[1],p[2]],[p[0],p[2],p[3]]]){const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(den)<1e-12)continue;const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den,w=1-u-v;if(Math.min(u,v,w)>=-1e-9)hits.push(u*a[1]+v*b[1]+w*c[1]);}}return Math.max(...hits);};for(const r of boxes){assert(near(hi(r,1),.386));for(const x of [lo(r,0),r.c[0],hi(r,0)])for(const z of [lo(r,2),r.c[2],hi(r,2)]){const penetration=height(x,z)-lo(r,1);assert(penetration>.006&&penetration<.008,`rod sample penetration=${penetration}`);}}rendered({family:'poi',kind:'votive-incense-dish',variant},variant===0?276:144,variant===0?[[-.465,.465],[-.5,.498],[-.44224128007724645,.44224128007724645]]:[[-.5,.5],[-.5,.5],[-.5,.5]]);});
}
test('neighbor market, residence and POI meshes remain byte-exact',()=>{const rows:[ThemedArtKey,string][]=[
 [{family:'market',kind:'striped-awning',variant:0},'bfe47e15c4da9b063dea124f8b1778527dbf68f334f5e163c887958170d8ac89'],[{family:'market',kind:'striped-awning',variant:1},'cc60b63c4e40ce3007e13cada60c79195f2906fc9c13a8159fca62f6fa66757c'],
 [{family:'poi',kind:'hanging-lantern',variant:0},'bb1883cd70935c0893b4a0a6056d917fcc9dbcd26ce62e6b0d0cccc14f1311d0'],[{family:'poi',kind:'hanging-lantern',variant:1},'e6160bfc5d6bcaf8e4fc041a2ddde89379ce3c0be5a29e820aac2cb435993845']];for(const [key,h] of rows)assert.equal(createHash('sha256').update(JSON.stringify(themedArtGeometry(key))).digest('hex'),h);});

// #1224 intentionally appends two ceramic objects in this existing host;
// retain the exact original hutch mesh as an independently pinned prefix.
test('both stock food-hutch meshes remain byte-exact prefixes',()=>{
 const hashes=['c08ad09e03d29aa58279bcf63f2fff9be1eeb98ec6233bc0642922a33ad3f8f5','6efbcf9b41bd9186b3c089cd4eee989f155191be8662e2e5d006f0661b3cb39e'];
 for(const variant of [0,1] as const){const a=themedArtGeometry({family:'residence',kind:'food-hutch',variant})!;
 const n=240*3,prefix={positions:a.positions.slice(0,n*3),normals:a.normals.slice(0,n*3),colors:a.colors.slice(0,n*4),uvs:a.uvs.slice(0,n*2),triangles:240,sizeM:a.sizeM};
 assert.equal(createHash('sha256').update(JSON.stringify(prefix)).digest('hex'),hashes[variant]);assert.equal(a.triangles,324);}
});

test("revised V1 low votive dish has a closed outward concave bowl and three actually seated protruding sticks",()=>{
 const g=themedArtGeometry({family:"poi",kind:"votive-incense-dish",variant:1})!;assert(g);
 assert.equal(g.triangles,144);assert.deepEqual(g.sizeM,[.24,.13,.23]);
 const vertices=Array.from({length:g.positions.length/3},(_,i)=>g.positions.slice(i*3,i*3+3).map((x,j)=>(x+(j===1?.5:0))*g.sizeM[j]));
 const bowl=vertices.slice(0,108*3),keys=(p:number[])=>p.map(v=>Math.abs(v)<1e-10?"0.000000000":v.toFixed(9)).join(",");
 for(const [start,count] of [[0,108],[108,12],[120,12],[132,12]]){
  const edges=new Map<string,{n:number;wind:number}>();let volume=0;
  for(let i=start*3;i<(start+count)*3;i+=3){const [a,b,c]=vertices.slice(i,i+3);
   volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
   for(const [u,v] of [[a,b],[b,c],[c,a]]){const x=keys(u),y=keys(v),key=[x,y].sort().join("|"),e=edges.get(key)??{n:0,wind:0};e.n++;e.wind+=x<y?1:-1;edges.set(key,e);}
  }
  assert(volume>0);assert([...edges.values()].every(e=>e.n===2&&e.wind===0));
 }
 // The six 1.5mm collar crests have four incident facets each and do
 // not share an outward normal with the original planar sector.
 const bronzeTriangles=Array.from({length:108},(_,i)=>i).filter(i=>g.uvs[i*6]>1/3&&g.uvs[i*6]<2/3);
 assert.equal(bronzeTriangles.length,40); // 16 rim + 24 genuinely shaped collar facets
 const crests=new Map<string,number[]>();
 for(const k of bronzeTriangles){for(let j=0;j<3;j++){
  const v=bowl[k*3+j];if(Math.abs(v[1]-.052)<1e-8){const key=keys(v),a=crests.get(key)??[];a.push(k);crests.set(key,a);}
 }}
 assert.equal(crests.size,6);
 for(const a of crests.values()){assert.equal(a.length,4);assert(new Set(a.map(k=>g.normals.slice(k*9,k*9+3).map(n=>n.toFixed(6)).join(","))).size>=3);}
 const rim=Math.max(...bowl.map(v=>v[1]));assert(Math.abs(rim-.072)<1e-8);
 const bands=new Set(g.uvs.filter((_,i)=>i%2===0).map(u=>Math.floor(u*3)));assert.deepEqual([...bands].sort(),[1,2]);
 const height=(x:number,z:number)=>{const hits:number[]=[];for(let k=0;k<bowl.length;k+=3){const [a,b,c]=bowl.slice(k,k+3),den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(den)<1e-12)continue;const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den,w=1-u-v;if(Math.min(u,v,w)>=-1e-9)hits.push(u*a[1]+v*b[1]+w*c[1]);}return Math.max(...hits);};
 assert(Math.abs(height(0,0)-.018)<1e-8);
 for(const start of [108,120,132]){
  const rod=vertices.slice(start*3,(start+12)*3),min=[0,1,2].map(j=>Math.min(...rod.map(p=>p[j]))),max=[0,1,2].map(j=>Math.max(...rod.map(p=>p[j])));
  assert(max[1]-rim>=.04-1e-8);
  for(const x of [min[0],max[0]])for(const z of [min[2],max[2]]){const penetration=height(x,z)-min[1];assert(penetration>=.002-1e-8&&penetration<=.004+1e-8);}
 }
 assert(vertices.every(v=>v[1]>=-1e-9&&v[1]<=.13+1e-9));
});
