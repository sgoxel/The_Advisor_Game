import {test} from 'node:test';import assert from 'node:assert/strict';import {themedArtGeometry} from '../src/themed-art-geometry.ts';import {SHALLOW_WATER_PAIL as p,mineGradeBottom} from '../src/mine-grade-rack.ts';
type P=readonly [number,number,number];
const near=(a:number,b:number)=>Math.abs(a-b)<1e-9;
const cross=(a:P,b:P):P=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
for(const variant of [0,1])test(`grade pail ${variant}: closed upright shell, attached arch and exact sculpted sole`,()=>{
 const g=themedArtGeometry({family:'natural',kind:p.model,variant});assert(g);assert.equal(g.triangles,180);assert.deepEqual(g.sizeM,[.38,.522,.36]);assert(g.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.5));
 const pts=Array.from({length:g.positions.length/3},(_,i)=>g.positions.slice(i*3,i*3+3) as unknown as P);
 const physical=(v:P):P=>[v[0]*p.widthM,(v[1]+.5)*p.heightM,v[2]*p.depthM];
 for(const part of [pts.slice(0,112*3),pts.slice(112*3)]){const edges=new Map<string,number[]>();let vol=0;for(let i=0;i<part.length;i+=3){const [a,b,c]=part.slice(i,i+3).map(physical);assert(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-10);const n=cross(b,c);vol+=(a[0]*n[0]+a[1]*n[1]+a[2]*n[2])/6;for(const [u,v] of [[a,b],[b,c],[c,a]]){const x=JSON.stringify(u),y=JSON.stringify(v),id=x<y?x+'|'+y:y+'|'+x;const e=edges.get(id)??[];e.push(x<y?1:-1);edges.set(id,e);}}assert(vol>0);assert([...edges.values()].every(e=>e.length===2&&e[0]+e[1]===0));}
 const sole=pts.filter(v=>near(v[1],mineGradeBottom(p,v[2])));assert(sole.length>=24);for(const v of pts)assert(v[1]>=mineGradeBottom(p,v[2])-1e-9);assert(near(Math.max(...pts.map(v=>physical(v)[1])),.520864));
 // The real top is an open octagonal ring rather than a lid; handle rises
 // separately, with end cross sections inside the upper shell wall.
 const level=p.grade*p.depthM*(.5+.33)+.008,ringY=level+.75*.46;
 const top=pts.slice(0,112*3).filter(v=>near(physical(v)[1],ringY));assert(top.length>20);assert(top.every(v=>Math.hypot(v[0],v[2])>=.36999));
 for(const sign of [-1,1]){const ends=pts.slice(112*3).filter(v=>near(physical(v)[1],level+.64*.46)&&Math.sign(v[0])===sign);assert(ends.length>=4);assert(ends.some(v=>Math.abs(v[0])>.35424&&Math.abs(v[0])<.423486));}
 assert(g.uvs.every(v=>v>0&&v<1));for(let i=0;i<g.normals.length;i+=3)assert(near(Math.hypot(...g.normals.slice(i,i+3)),1));
});
