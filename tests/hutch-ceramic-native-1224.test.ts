import assert from "node:assert/strict";
import test from "node:test";
import {isMainThread,parentPort,Worker,workerData} from "node:worker_threads";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {buildResidenceDressing,residenceDressingRecipe} from "../src/residence-dressing-art.ts";
import {HUTCH_CERAMIC_TRIANGLES} from "../src/hutch-ceramic-still-life.ts";
type P=readonly [number,number,number];
const STOCK=240,BOARD=.115+.073*.5;
const eps=1e-8;
const fixtures=[{seed:"ADVISOR-0126-ALDERWICK",kind:"Hearthbrook House",idSuffix:"/RESIDENCE/37"},{seed:"ADVISOR-0126-KERRAN",kind:"Mill House",idSuffix:"/RESIDENCE/56"}] as const;
function points(a:NonNullable<ReturnType<typeof themedArtGeometry>>,lo:number,hi:number):P[]{
 const p:P[]=[];for(let i=lo*9;i<hi*9;i+=3)p.push([a.positions[i],a.positions[i+1],a.positions[i+2]]);return p;
}
function stockSupport(p:P,stock:readonly P[]){
 for(let i=0;i<stock.length;i+=3){const [a,b,c]=stock.slice(i,i+3);if(![a,b,c].every(q=>Math.abs(q[1]-BOARD)<eps))continue;
  const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(den)<eps)continue;
  const u=((b[2]-c[2])*(p[0]-c[0])+(c[0]-b[0])*(p[2]-c[2]))/den,v=((c[2]-a[2])*(p[0]-c[0])+(a[0]-c[0])*(p[2]-c[2]))/den;
  if(Math.min(u,v,1-u-v)>=-eps)return true;
 }return false;
}
function meshWitness(variant:0|1){
 const art={family:"residence",kind:"food-hutch",variant} as const,a=themedArtGeometry(art)!;
 const recipe=residenceDressingRecipe("food-hutch",variant===0?"maintained":"worn");
 assert.equal(a.triangles,STOCK+HUTCH_CERAMIC_TRIANGLES);assert.equal(a.triangles,recipe.maxTriangles);assert.deepEqual(a.sizeM,recipe.sizeM);
 const stock=points(a,0,STOCK),boxes:{lo:P;hi:P}[]=[];
 buildResidenceDressing({box(x,y,z,w,h,d){boxes.push({lo:[x-w*.5,y-h*.5,z-d*.5],hi:[x+w*.5,y+h*.5,z+d*.5]});},quad(){throw Error("unexpected unproven stock hutch face");}},recipe);
 const bounds=[];
 for(const [lo,hi] of [[STOCK,STOCK+36],[STOCK+36,STOCK+84]]){
  const p=points(a,lo,hi),min=[0,1,2].map(j=>Math.min(...p.map(q=>q[j]))),max=[0,1,2].map(j=>Math.max(...p.map(q=>q[j])));
  assert.ok(Math.abs(min[1]-BOARD)<eps);assert.ok(max[1]<.3995);assert(p.every(q=>q.every(v=>Number.isFinite(v)&&Math.abs(v)<=.5)));
  for(const q of p.filter(q=>Math.abs(q[1]-BOARD)<eps))assert(stockSupport(q,stock),"actual emitted board triangles support every foot vertex");
  for(const b of boxes){if(Math.abs(b.hi[1]-BOARD)<eps)continue;assert([0,1,2].some(j=>max[j]<=b.lo[j]+eps||min[j]>=b.hi[j]-eps),"no other stock cabinet or shelf contents overlap");}
  // Closed oriented welded ceramic shell (bottom, outside, open rim, cavity).
  const edge=new Map<string,{count:number;sign:number}>();let volume=0;
  const key=(q:P)=>q.map(x=>x.toFixed(11)).join(",");
  for(let i=0;i<p.length;i+=3){const [u,v,w]=p.slice(i,i+3);volume+=(u[0]*(v[1]*w[2]-v[2]*w[1])+u[1]*(v[2]*w[0]-v[0]*w[2])+u[2]*(v[0]*w[1]-v[1]*w[0]))/6;
   for(const [A,B] of [[u,v],[v,w],[w,u]]){const x=key(A),y=key(B),k=x<y?`${x}/${y}`:`${y}/${x}`,e=edge.get(k)??{count:0,sign:0};assert.notEqual(x,y);e.count++;e.sign+=x<y?1:-1;edge.set(k,e);}}
  assert([...edge.values()].every(e=>e.count===2&&e.sign===0));assert(volume>0);
  for(let i=lo*3;i<hi*3;i++){const u=a.uvs[i*2],v=a.uvs[i*2+1],n=a.normals.slice(i*3,i*3+3);assert(u>=2/3&&u<1&&v>0&&v<1);assert(Math.abs(Math.hypot(...n)-1)<eps);}
  bounds.push({min,max});
 }
 assert(bounds[0].max[0]<bounds[1].min[0]);assert(bounds[1].max[1]-BOARD>2*(bounds[0].max[1]-BOARD));
 assert.deepEqual(themedArtGeometry(art),a);
 return {art,bounds,triangles:a.triangles,recipe};
}
if(isMainThread){
 test("two original guarded hutch ceramic silhouettes: exact contact, capped mesh and shared atlas",()=>{meshWitness(0);meshWitness(1);});
 for(const fixture of fixtures)test(`${fixture.seed} native hutch supports the same ceramic composite`,async t=>{
  const w=new Worker(new URL(import.meta.url),{workerData:fixture});
  const r=await new Promise<{id:string;art:string;triangles:number;support:string;room:string;center:number[]}>( (resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.once("exit",c=>{if(c!==0)reject(Error(`worker exit ${c}`));});});
  assert(r.id.endsWith(fixture.idSuffix));assert.equal(r.triangles,324);assert.match(r.art,/^residence\/food-hutch\/[01]$/);t.diagnostic(JSON.stringify(r));
 });
}else{
 const f=workerData as typeof fixtures[number];(globalThis as {__ADVISOR_SEED__?:string}).__ADVISOR_SEED__=f.seed;
 const [{villages},{settlementHomeAnchorFor},{featuresFor,tileForPosition,WORLD_SEED,finalSurfaceAt},{inspectionTile},{buildTile},{LazySimulation},{buildResidenceTileShell},{residenceFootSupport},{planGenericHomeDressing,genericHomeDressingCurrent}]=await Promise.all([
  import("../src/geography.ts"),import("../src/settlement-exterior.ts"),import("../src/world.ts"),import("../src/inspection-view.ts"),import("../src/geometry.ts"),import("../src/simulation.ts"),import("../src/residence-tile-shell.ts"),import("../src/residence-foot-support.ts"),import("../src/residence-dressing-generic.ts"),
 ]);
 assert.equal(WORLD_SEED,f.seed);
 const pos=f.kind==="Mill House"?{x:-30821.691708870847,z:14960.368702168036}:settlementHomeAnchorFor(villages[0],37);
 const feature=featuresFor(tileForPosition(pos.x,pos.z,14),true).find(v=>v.kind==="residence"&&v.name===f.kind&&v.code.endsWith(f.idSuffix));assert(feature?.ownerId);
 const tile=inspectionTile(feature.x,feature.z);assert(tile);
 const source=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}).residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.closedLeafDetailRange);
 const access=new LazySimulation().residenceCameraAccess(feature.ownerId,source);assert(access.ok);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const packet=buildResidenceTileShell(tile,f.seed,source,{outsideY:sample(-.20),insideY:sample(.20)},{groundFloorRenderLiftM:.035});assert(packet);
 const stamp={tileKey:tile.key,serial:34,seed:f.seed,interiorId:feature.code};
 const input={tile,source,packet,installed:stamp,opened:stamp,access,inventory:{stamp,complete:true as const,fixtures:[]}};
 const rows=planGenericHomeDressing(input),h=rows.find(r=>r.recipe.key==="food-hutch");assert(h);assert(genericHomeDressingCurrent(h,stamp,stamp));
 assert.deepEqual(rows,planGenericHomeDressing(input));assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 const [x,y,z]=h.centerM,floor=packet.shell.floors[h.storey];assert.equal(residenceFootSupport(packet.shell,x,z,{minYM:floor.yM-.001,maxYM:floor.yM+.001}),floor.yM);
 const variant=h.recipe.condition==="maintained"?0:1,mesh=meshWitness(variant);assert.deepEqual(h.recipe,mesh.recipe);
 // Every added vertex is inside the already admitted furniture envelope after
 // actual yaw and canonical floor/render center transformation.
 const a=themedArtGeometry(mesh.art)!,c=Math.cos(h.yawRad),s=Math.sin(h.yawRad);
 for(const p of points(a,STOCK,a.triangles)){
  const dx=p[0]*a.sizeM[0],dz=p[2]*a.sizeM[2],X=x+dx*c+dz*s,Z=z-dx*s+dz*c,Y=y+p[1]*a.sizeM[1];
  assert(X>=h.bounds.x0-eps&&X<=h.bounds.x1+eps&&Z>=h.bounds.z0-eps&&Z<=h.bounds.z1+eps&&Y>=h.bounds.y0-eps&&Y<=h.bounds.y1+eps);
 }
 assert.deepEqual(planGenericHomeDressing({...input,opened:undefined}),[]);
 assert(!planGenericHomeDressing({...input,inventory:{...input.inventory,fixtures:[h.bounds]}}).some(r=>r.id===h.id));
 parentPort!.postMessage({id:feature.code,art:themedArtId(mesh.art),triangles:a.triangles,support:h.supportKey,room:h.roomKey,center:h.centerM});
}
