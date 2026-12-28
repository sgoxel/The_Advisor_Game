import {test} from "node:test";
import assert from "node:assert/strict";
import {themedArtGeometry,themedArtId,type ThemedArtKey} from "../src/themed-art-geometry.ts";
import {HOUSEHOLD_FRONTAGE_ART,type HouseholdFrontageKind} from "../src/household-frontage-art.ts";
import {MARKET_PROP_KINDS} from "../src/market-prop-art.ts";
import {buildResidenceDressing,residenceDressingRecipe,RESIDENCE_DRESSING_KINDS} from "../src/residence-dressing-art.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES,type MedievalWorldPropKind} from "../src/medieval-world-prop-recipes.ts";
import {MEDIEVAL_POI_DRESSING_ART,type MedievalPoiDressingKind} from "../src/medieval-poi-dressing-art.ts";
import {PROP_PHYSICS_PROFILES} from "../src/prop-physics-profile.ts";
test("every published recipe shape fits one small atlas mesh and carries consistent vertex data",()=>{
 const keys:ThemedArtKey[]=[
  {family:"medieval",kind:"barrel",variant:0},{family:"medieval",kind:"barrel",variant:1},
  {family:"medieval",kind:"wash-basin",variant:0},{family:"medieval",kind:"wash-basin",variant:1},
  ...(Object.keys(HOUSEHOLD_FRONTAGE_ART) as HouseholdFrontageKind[]).flatMap(kind=>([0,1] as const).map(variant=>({family:"household-frontage" as const,kind,variant}))),
  ...MARKET_PROP_KINDS.flatMap(kind=>([0,1] as const).map(variant=>({family:"market" as const,kind,variant}))),
  ...RESIDENCE_DRESSING_KINDS.flatMap(kind=>([0,1] as const).map(variant=>({family:"residence" as const,kind,variant}))),
  ...(Object.keys(MEDIEVAL_WORLD_PROP_RECIPES) as MedievalWorldPropKind[]).flatMap(kind=>Array.from({length:MEDIEVAL_WORLD_PROP_RECIPES[kind].variants},(_,variant)=>({family:"natural" as const,kind,variant}))),
  ...(Object.keys(MEDIEVAL_POI_DRESSING_ART) as MedievalPoiDressingKind[]).flatMap(kind=>[0,1].map(variant=>({family:"poi" as const,kind,variant}))),
 ];
 // The residence stool adds two condition keys for one shared stock mesh.
 assert.equal(keys.length,119);assert.equal(new Set(keys.map(themedArtId)).size,119);
 for(const key of keys){
  const geo=themedArtGeometry(key);assert(geo,themedArtId(key));
  const n=geo.triangles*3;
  assert.equal(geo.positions.length,n*3);assert.equal(geo.colors.length,n*4);
  assert.equal(geo.normals.length,n*3);assert.equal(geo.uvs.length,n*2);
  assert(geo.uvs.every(v=>v>0&&v<1));assert(geo.sizeM.every(v=>v>0));
  assert(geo.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));
 }
 assert.equal(themedArtGeometry({family:"natural",kind:"rotting-stump",variant:2}),undefined);
 assert.equal(themedArtGeometry({family:"poi",kind:"broken-column",variant:-1}),undefined);
});

test("domestic basin has a wide open ceramic mouth and flat supported foot inside the old decorative envelope",()=>{
 assert.deepEqual(PROP_PHYSICS_PROFILES.bowl.sizeM,[.25,.11,.25]);
 assert.equal(PROP_PHYSICS_PROFILES.bowl.body,"dynamic");
 for(const variant of [0,1] as const){
  const art=themedArtGeometry({family:"medieval",kind:"wash-basin",variant});
  const shrine=themedArtGeometry({family:"poi",kind:"offering-vessel",variant});
  assert(art&&shrine);
  assert.deepEqual(art.sizeM,[.28,.17,.25]);
  assert.deepEqual(art.sizeM,shrine.sizeM);
  assert.equal(art.triangles,variant===0?260:224);assert.equal(shrine.triangles,260);
  assert(art.uvs.filter((_,i)=>i%2===0).every(u=>u>2/3),"ceramic area of shared colour and normal atlas");
  const positions=(g:typeof art)=>Array.from({length:g.positions.length/3},(_,i)=>g.positions.slice(i*3,i*3+3));
  const p=positions(art),v=positions(shrine),mouth=(q:number[][])=>q.filter(([,y])=>y===.5).map(([x,,z])=>Math.hypot(x,z));
  assert(p.some(([x,y,z])=>Math.abs(y+.5)<1e-10&&Math.hypot(x,z)>.14),"flat solid foot");
  assert(p.some(([x,y,z])=>y>-.3&&y<-.2&&Math.hypot(x,z)<.005),"open inner well reaches near the bottom");
  const inner=Math.min(...mouth(p)),oldInner=Math.min(...mouth(v));
  assert(inner>=.399&&oldInner<.26&&inner-oldInner>.13,"wide unfilled rim, not the shrine's narrow neck");
  assert(Math.max(...p.map(([x,,z])=>Math.hypot(x,z)))<=.5);
 }
});

test("the rack ladle's iron neck intersects the handle and the actual bowl rim in both palettes",()=>{
 type P=readonly [number,number,number];
 const eps=.001;
 for(const variant of [0,1] as const){
  const boxes:Array<{center:P;size:P;band:number}>=[],faces:Array<{v:readonly P[];band:number}>=[];
  buildResidenceDressing({
   box:(x,y,z,w,h,d,_tint,band=0)=>boxes.push({center:[x,y,z],size:[w,h,d],band}),
   quad:(a,b,c,d,_tint,band=0)=>faces.push({v:[a,b,c,d],band}),
  },residenceDressingRecipe("kitchen-rack",variant===0?"maintained":"worn"));
  const handle=boxes.at(-2);assert(handle&&handle.band===1);
  const joint=faces.slice(-6);assert(joint.every(f=>f.band===1));
  const pts=joint.flatMap(f=>f.v),y0=Math.min(...pts.map(p=>p[1])),y1=Math.max(...pts.map(p=>p[1]));
  assert.equal(y0,-.2935,"retain the lower handle extent");
  const low=(k:number)=>Math.min(...pts.filter(p=>p[1]===y0).map(p=>p[k]));
  const high=(k:number)=>Math.max(...pts.filter(p=>p[1]===y0).map(p=>p[k]));
  const lowTop=Math.min(...pts.filter(p=>p[1]===y1).map(p=>p[2]));
  const highTop=Math.max(...pts.filter(p=>p[1]===y1).map(p=>p[2]));
  const zRange=(y:number)=>{const t=(y-y0)/(y1-y0);return [low(2)*(1-t)+lowTop*t,high(2)*(1-t)+highTop*t];};
  const [hx,hy,hz]=handle.center,[rx,ry,rz]=handle.size.map(n=>n/2);
  const overlap=(a:number,b:number,c:number,d:number)=>Math.min(b,d)-Math.max(a,c);
  const fullY=overlap(y0,y1,hy-ry,hy+ry);
  assert(fullY>.01&&overlap(low(0),high(0),hx-rx,hx+rx)>.01);
  for(const y of [y1-fullY*.8,y1-fullY*.2]){
   const [z0,z1]=zRange(y);
   assert(overlap(z0,z1,hz-rz,hz+rz)>.01,"upper handle and slanted neck must intersect in Z too");
  }
  // Check actual curved wall samples against the prism, not mere overlapping
  // AABBs (which would also accept a connector floating in the ladle's bowl).
  const actualRim=faces.slice(0,-6).flatMap(f=>f.v).filter(p=>p[1]>=-.276&&p[1]<=-.273);
  assert(actualRim.some(([x,y,z])=>{
   const [z0,z1]=zRange(y);
   return x>low(0)+eps&&x<high(0)-eps&&y>y0+eps&&y<y1-eps&&z>z0+eps&&z<z1-eps;
  }),"iron neck must enter a real bowl rim surface");
  assert.equal(boxes.length*12+faces.length*2,240);
  assert.equal(themedArtGeometry({family:"residence",kind:"kitchen-rack",variant})?.triangles,240);
 }
});

test("Briar-only round stool keeps the exact decorative envelope, flat feet and recessed joints",()=>{
 const baseline=themedArtGeometry({family:"residence",kind:"low-stool",variant:0});assert(baseline);
 for(const variant of [0,1] as const){
  const newKey={family:"residence",kind:"low-stool",variant,visual:"briar-round-stool"} as const;
  const g=themedArtGeometry(newKey);assert(g);
  assert.equal(g.triangles,76);
  const points=(p:number[])=>Array.from({length:p.length/3},(_,i)=>p.slice(3*i,3*i+3));
  const pts=points(g.positions),stock=points(baseline.positions),tol=1e-9;
  assert.equal(new Set(pts.map(v=>JSON.stringify(v))).size,48);
  for(const axis of [0,1,2]){
   assert(Math.min(...pts.map(p=>p[axis]))>=Math.min(...stock.map(p=>p[axis]))-tol);
   assert(Math.max(...pts.map(p=>p[axis]))<=Math.max(...stock.map(p=>p[axis]))+tol);
  }
  const timberU=g.uvs.filter((_,i)=>i%2===0);
  assert(timberU.every(u=>u>=.009&&u<=1/3-.009));
  assert.notEqual(themedArtId(newKey),themedArtId({family:"residence",kind:"low-stool",variant}));
  const ordinary=themedArtGeometry({family:"residence",kind:"low-stool",variant});assert(ordinary);assert.equal(ordinary.triangles,variant===0?240:64);assert.deepEqual(ordinary.sizeM,baseline.sizeM);
  const unique=[...new Map(pts.map(v=>[JSON.stringify(v),v])).values()];
  const elevations=unique.map(p=>p[1]).sort((a,b)=>a-b).filter((v,i,list)=>i===0||Math.abs(v-list[i-1])>tol);
  assert.equal(elevations.length,4);assert.equal(elevations[0],-.5);assert.equal(elevations[3],.5);
  assert(Math.abs((elevations[2]-elevations[1])*.44-.001)<tol);
  const normals=points(g.normals);
  assert(normals.every(([x,y,z])=>Math.abs(Math.hypot(x,y,z)-1)<tol));
  assert(normals.slice(48,84).filter(([,y])=>y>1-tol).length===18,"six outward triangles on the octagonal top");
  for(const [x,y,z] of unique.filter(p=>Math.abs(p[1]-elevations[2])<tol)){
   const jointHeading=(k:number)=>(k+1)*Math.PI/4;
   const fromBottom=(y-elevations[1])/(elevations[3]-elevations[1]);
   const seatInRadius=.18*(1+(.158/.17-1)*fromBottom);
   for(let k=0;k<8;k++)
    assert(x*.4*Math.cos(jointHeading(k))+z*.41*Math.sin(jointHeading(k))<seatInRadius,
    "each of four upper leg prisms fits inside the actual octagonal seat, not just the AABB");
   assert(y>elevations[1]);
  }
 }
});

test("Briar round seat uses one continuous planar timber grain on the whole top cap",()=>{
 for(const variant of [0,1] as const){
  const g=themedArtGeometry({family:"residence",kind:"low-stool",variant,visual:"briar-round-stool"});assert(g);
  const pts:Array<{x:number;z:number;uv:[number,number]}>=[];
  for(let i=0;i<g.positions.length/3;i++){
   const [x,y,z]=g.positions.slice(i*3,i*3+3);
   const t=Math.floor(i/3)*9;
   if(y!==.5||g.positions[t+1]!==.5||g.positions[t+4]!==.5||g.positions[t+7]!==.5)continue;
   assert.deepEqual(g.normals.slice(i*3,i*3+3).map(v=>v||0),[0,1,0]);
   pts.push({x,z,uv:[g.uvs[i*2],g.uvs[i*2+1]]});
  }
  assert.equal(pts.length,18,"same six coplanar top triangles");
  const visited=new Map<string,readonly [number,number]>();
  const lowX=Math.min(...pts.map(p=>p.x)),highX=Math.max(...pts.map(p=>p.x));
  const lowZ=Math.min(...pts.map(p=>p.z)),highZ=Math.max(...pts.map(p=>p.z));
  for(const {x,z,uv:[u,v]} of pts){
   const key=JSON.stringify([x,z]),prior=visited.get(key);
   if(prior)assert.deepEqual([u,v],prior,"same physical timber point always has the exact same UV");
   visited.set(key,[u,v]);
   assert(u>=.009-1e-12&&u<=1/3-.009+1e-12&&v>=.025-1e-12&&v<=.975+1e-12);
   assert(Math.abs(u-(.009+(1/3-.018)*(x-lowX)/(highX-lowX)))<1e-12,"common +X grain cross-axis");
   assert(Math.abs(v-(.025+.95*(z-lowZ)/(highZ-lowZ)))<1e-12,"common +Z longitudinal axis");
  }
  assert.equal(visited.size,8);
 }
});

test("native market wicker basket has a grounded concave closed body and closed supported grip at the old triangle count",()=>{
 for(const variant of [0,1] as const){
  const g=themedArtGeometry({family:"market",kind:"woven-basket",variant})!;
  assert.deepEqual(g.sizeM,[.47,.40,.47]);assert.equal(g.triangles,276);
  assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u<1/3));
  const triangles=Array.from({length:g.triangles},(_,i)=>Array.from({length:3},(_,j)=>g.positions.slice(i*9+j*3,i*9+j*3+3)));
  assert.equal(Math.min(...triangles.flat().map(p=>p[1])),-.5);
  for(const component of [triangles.slice(0,200),triangles.slice(200)]){
   const edges=new Map<string,{count:number;balance:number}>();let volume=0;
   for(const [a,b,c] of component){
    volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
     const x=p.join(","),y=q.join(",");assert.notEqual(x,y);
     const key=[x,y].sort().join("|"),e=edges.get(key)??{count:0,balance:0};e.count++;e.balance+=x<y?1:-1;edges.set(key,e);
    }
   }
   assert(volume>0, "closed component has outward orientation");
   assert([...edges.values()].every(e=>e.count===2&&e.balance===0),"all directed edges pair");
  }
  const body=triangles.slice(0,200).flat();assert(body.some(p=>p[0]===0&&p[1]===-.37&&p[2]===0));
  assert(!body.some(p=>Math.hypot(p[0],p[2])<.20&&p[1]>-.37),"open upper concavity");
  for(const cap of triangles.slice(-4)){
   for(const [x,y,z] of cap)assert(Math.hypot(x,z)>.404&&Math.hypot(x,z)<.465&&y>-.065&&y<-.045,"handle caps embed in the solid rim wall");
  }
 }
});
