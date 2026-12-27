import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
const seed=process.env.AD_WASHSTAND_TEST_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {themedArtGeometry,themedArtId}=await import("../src/themed-art-geometry.ts");
const {featuresFor,WORLD_SEED,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildTile}=await import("../src/geometry.ts");
const {LazySimulation}=await import("../src/simulation.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {planGenericHomeDressing}=await import("../src/residence-dressing-generic.ts");
const {residenceFootSupport}=await import("../src/residence-foot-support.ts");
const {residenceActualPlane}=await import("../src/residence-room-light.ts");
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {verifyStockFloorRoutes}=await import("../src/residence-layout-admission.ts");

const worn={family:"residence",kind:"washstand",variant:1} as const;
const maintained={family:"residence",kind:"washstand",variant:0} as const;
const sha=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const point=(g:NonNullable<ReturnType<typeof themedArtGeometry>>,i:number)=>g.positions.slice(i*3,i*3+3);
const eps=1e-9;
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:number[],b:number[])=>a.map((v,i)=>v-b[i]);
const dot=(a:number[],b:number[])=>a.reduce((n,v,i)=>n+v*b[i],0);
const key=(v:number[])=>v.map(x=>x.toFixed(10)).join(",");
function geometryProof(){
 const g=themedArtGeometry(worn)!,stock=themedArtGeometry(maintained)!;
 assert.equal(g.triangles,228);assert.equal(stock.triangles,260);
 assert.equal(sha(stock),"ea538339acb1a7377a9b97b765820c412c8ed5870cd2a679532191ae09377416");
 assert.deepEqual(g.sizeM,stock.sizeM);assert.deepEqual(g.sizeM,[.60,1.02,.43]);
 assert.equal(themedArtId(worn),"residence/washstand/1");
 const bounds=(geo:typeof g,a:number)=>{const v=geo.positions.filter((_,i)=>i%3===a).map(x=>x*geo.sizeM[a]);return [Math.min(...v),Math.max(...v)];};
 for(const a of [0,1,2])assert(bounds(g,a).every((v,i)=>Math.abs(v-bounds(stock,a)[i])<eps));
 const parts=[...Array.from({length:14},(_,i)=>[i*12,(i+1)*12]),[168,228]];
 const metric=([x,y,z]:number[])=>[x*.60,(y+.5)*1.02,z*.43];
 const shell=(part:number)=>Array.from({length:(parts[part][1]-parts[part][0])*3},(_,i)=>point(g,parts[part][0]*3+i));
 const extent=(i:number,a:number)=>[Math.min(...shell(i).map(p=>metric(p)[a])),Math.max(...shell(i).map(p=>metric(p)[a]))];
 const overlap=(a:number[],b:number[])=>Math.min(a[1],b[1])-Math.max(a[0],b[0]);
 // Each of fourteen frame/cloth shells and the deep basin is individually
 // watertight by its welded directed edges; outward/UV nondegeneracy checked.
 for(const [start,end] of parts){
  const edges=new Map<string,number>();let volume=0;
  for(let i=start;i<end;i++){
   const a=point(g,i*3),b=point(g,i*3+1),c=point(g,i*3+2),n=cross(sub(b,a),sub(c,a));
   assert(Math.hypot(...n)>eps);assert(dot(n,g.normals.slice(i*9,i*9+3))>0);
   volume+=dot(a,cross(b,c))/6;
   const uv=g.uvs.slice(i*6,i*6+6);assert(Math.abs((uv[2]-uv[0])*(uv[5]-uv[1])-(uv[3]-uv[1])*(uv[4]-uv[0]))>eps);
   const band=i<168?0:2;
   assert(uv.every((v,j)=>j%2===0?v>=band/3+.009-eps&&v<=(band+1)/3-.009+eps:v>=.025-eps&&v<=.975+eps));
   for(const [x,y] of [[a,b],[b,c],[c,a]]){const k=key(x)+"/"+key(y);edges.set(k,(edges.get(k)??0)+1);}
  }
  assert(volume>eps);
  for(const [k,v] of edges){const [a,b]=k.split("/");assert.equal(v,1);assert.equal(edges.get(b+"/"+a),1);}
 }
 const support=(a:number,b:number)=>{for(const axis of [0,1,2])assert(overlap(extent(a,axis),extent(b,axis))>eps);
   assert(Math.abs(overlap(extent(a,1),extent(b,1))-.001)<eps);};
 for(const leg of [1,2,3,4])support(leg,0);
 for(const rail of [9,10])support(rail,11);
 support(0,12);support(12,13);support(0,14);
 assert(extent(14,0)[1]<extent(12,0)[0],"basin and linen separated");
 // Last twelve basin faces alternate downward bottom and upward cavity cap.
 for(let i=216;i<228;i++){assert(Math.abs(g.normals[i*9+1]-(i%2===0?-1:1))<eps);}
 assert(extent(14,1)[1]-.850*.975>.16,"deep visible bowl cavity");
 // Shared atlas remains unchanged: only a brighter sage/cream vertex
 // tint is selected for the worn basin, not lighting or a material group.
 const bands=new Set(g.uvs.filter((_,i)=>i%2===0).map(u=>Math.floor(u*3)));assert.deepEqual([...bands].sort(),[0,2]);
 const feet=parts.flatMap((_,i)=>shell(i).map(metric).filter(p=>Math.abs(p[1])<eps));
 const unique=[...new Map(feet.map(p=>[key(p),p])).values()];assert.equal(unique.length,16);
 return [1,2,3,4].flatMap(i=>{const [x0,x1]=extent(i,0),[z0,z1]=extent(i,2);return [x0,(x0+x1)/2,x1].flatMap(x=>[z0,(z0+z1)/2,z1].map(z=>[x,z]));});
}
const cases=seed==="ADVISOR-0126-KERRAN"?[
 {name:"Briar House",x:-30830.681277710733,z:14955.112046167415,count:3,worn:true},
]:[
 {name:"Wheatfield House",x:-48958.65432995122,z:11609.167869826972,count:5,worn:true},
 {name:"Valefield House",x:-49790.248946045234,z:11607.61735312365,count:6,worn:false},
];
for(const c of cases)test("actual native "+c.name+" "+(c.worn?"worn":"maintained")+" washstand",{timeout:120000},()=>{
 assert.equal(WORLD_SEED,seed);
 const probes=geometryProof(),tile=inspectionTile(c.x,c.z)!;assert(tile);
 const feature=featuresFor(tile).find(f=>f.kind==="residence"&&f.name===c.name);assert(feature);
 const stock=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=stock.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.ownerId&&source.closedLeafDetailRange);
 const sim=new LazySimulation(),identity=sim.residentIdentityByCode(source.ownerId),access=sim.residenceCameraAccess(source.ownerId,source);
 assert(identity&&access.ok);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035});assert(p);
 const stamp={tileKey:tile.key,serial:1,seed,interiorId:feature.code};
 const input={tile,source,packet:p,access,layoutFacts:{identity},installed:stamp,opened:stamp,inventory:{stamp,complete:true as const,fixtures:[]}};
 const rows=planGenericHomeDressing(input);assert.equal(rows.length,c.count);
 const stands=rows.filter(r=>r.recipe.key==="washstand");assert.equal(stands.length,1);
 const [row]=stands,room=source.interiorId+"/FLOOR/1/OPEN-HALL";
 assert.equal(row.id,JSON.stringify(["home-dressing-v1",seed,source.interiorId,room,1,"wall-side/-1/0"]));
 assert.equal(row.supportKey,"floor/1/panel/1");assert.equal(row.roomKey,room);
 assert.equal(row.recipe.condition,c.worn?"worn":"maintained");assert.equal(row.recipe.physics,"static-dressing");
 assert.equal(row.yawRad,Math.PI/2);assert(row.centerM.every((v,i)=>Math.abs(v-[-2.66,3.31,5.22][i])<eps));
 assert.deepEqual(planGenericHomeDressing({...input,roomKeys:new Set([room])}),rows.filter(q=>q.roomKey===room));
 const art=themedArtGeometry(c.worn?worn:maintained)!;assert.equal(art.triangles,c.worn?228:260);
 const floor=p.shell.floors[1].yM,frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 assert(Math.abs(row.sceneCenterM[1]-.51-floor)<.00012);
 if(c.worn)for(const [x,z] of probes){
  const a=row.centerM[0]+z,b=row.centerM[2]-x;
  assert.equal(residenceFootSupport(p.shell,a,b,{minYM:floor-.001,maxYM:floor+.001}),floor);
  assert(residenceActualPlane(p,frame,a,b,floor,true));
 }
 const b=row.bounds;
 for(const q of rows.filter(q=>q.id!==row.id))assert(b.x1<=q.bounds.x0||b.x0>=q.bounds.x1||b.z1<=q.bounds.z0||b.z0>=q.bounds.z1||b.y1<=q.bounds.y0||b.y0>=q.bounds.y1);
 if(c.name!=="Briar House")assert(verifyStockFloorRoutes(p,1,rows.filter(r=>r.storey===1)));
 console.log(JSON.stringify({name:c.name,condition:row.recipe.condition,floor,legSamples:c.worn?probes.length:0,triangles:art.triangles,propCount:rows.length}));
});
