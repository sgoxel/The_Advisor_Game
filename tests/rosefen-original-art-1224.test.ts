import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {WORLD_SEED} from "../src/config.ts";
import {criticalSites,siteAccessRoads} from "../src/sites.ts";
import {tileForPosition,finalSurfaceAt,finalSurfaceLocalSlopeAt} from "../src/world-core.ts";
import {appendCriticalSiteGeometry} from "../src/site-geometry.ts";
import {planNativePoiDressing} from "../src/poi-dressing-native-adapter.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import type {Geometry,TileGeometry} from "../src/geometry-core.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
import {nativePoiRenderProp,ROSEFEN_ART,ROSEFEN_SIZE,ROSEFEN_GROUP,ROSEFEN_TRIANGLES,createDeferredRosefenArt,rosefenStockSlot,selectRosefenOriginal} from "../src/rosefen-original-art.ts";
import {buildRosefenOriginalArt,validateRosefenArt} from "../src/rosefen-original-art-body.ts";
// Named witnesses are TEST FIXTURES only; the renderer accepts no such list.
const reference = WORLD_SEED==="ADVISOR-0126-KERRAN" ? {
  name:"Greyvale Pilgrim Ring",owner:"ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/2/SITE/1",
  tile:"ADVISOR-0126-KERRAN/PLANET/v5/F1/L21/1091451/830580/PATCH",anchor:"support/landmark/10/exposed-top/1"
} : {
  name:"Rosefen Wayfarer Shrine",owner:"ADVISOR-0126-ALDERWICK/v4/CONT/1/COUNTRY/2/SITE/1",
  tile:"ADVISOR-0126-ALDERWICK/PLANET/v5/F4/L21/1298950/1272350/PATCH",anchor:"support/landmark/10/exposed-top/2"
};
const ROSEFEN_SOURCE="exterior/"+reference.tile;
const ROSEFEN_DISH_ID=JSON.stringify([reference.owner,"poi-themed-dressing-v1",reference.anchor]);
const empty=():Geometry=>({positions:new Float32Array(0),normals:new Float32Array(0),colors:new Uint8Array(0),indices:new Uint32Array(0)});
test("#1393 actual seeded singleton tagged plinth and unchanged foot/size/stock receipt",()=>{
 const s=criticalSites.find(s=>s.code===reference.owner);assert(s);assert.equal(s.name,reference.name);assert.equal(s.archetype,"way-shrine");
 const t=tileForPosition(s.x,s.z);assert.equal("exterior/"+t.key,ROSEFEN_SOURCE);
 let owner:TileGeometry|undefined;
 const all:NonNullable<TileGeometry["poiDressing"]>[number][]=[];
 for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
  const q=tileForPosition(t.minX+t.size*(.5+dx),t.minZ+t.size*(.5+dz)),g:TileGeometry={structures:empty(),detail:empty(),terrain:empty(),nature:empty()};
  appendCriticalSiteGeometry(q,g);if(q.key===t.key)owner=g;
  all.push(...(g.poiDressing??[]));
 }
 assert(owner?.poiDressing);assert.equal(all.length,4);
 const r=all.find(r=>r.id===ROSEFEN_DISH_ID);assert(r);assert.equal(all.filter(row=>row.id===r.id).length,1);
 assert.equal(owner.poiDressing.filter(row=>row.model===r.model&&row.variant===r.variant).length,1);
 const row=nativePoiRenderProp(r,WORLD_SEED,t.key,7);
 assert.deepEqual(row,nativePoiRenderProp(r,WORLD_SEED,t.key,7),"deterministic projected receipt");
 assert.deepEqual(nativePoiRenderProp(r,WORLD_SEED,t.key,7).art,{family:"poi",kind:r.model,variant:r.variant});
 // Exactly the same known rendered stock pose, no art-only or forged admission.
 assert.equal(row.x,r.x);assert.equal(row.y,r.y);assert.equal(row.z,r.z);assert.equal(row.yaw,r.yaw);
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:8},row),undefined,"stale tile serial");
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:7},{...row,shrineOffering:undefined}),undefined,"unproven stock art");
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:7},{...row,shrineOffering:{...row.shrineOffering!,owner:reference.owner+"/wrong"}}),undefined,"mismatched owner");
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:7},{...row,y:row.y+.01}),undefined,"changed support pose");
 for(const invalid of [{...r,owner:r.owner+"/wrong"},{...r,id:JSON.stringify([r.owner,"poi-themed-dressing-v1","rim/landmark/10/face/0"])},{...r,theme:"poi-ruin" as const}]){
  assert.equal(nativePoiRenderProp(invalid,WORLD_SEED,t.key,7).shrineOffering,undefined);
 }
 assert.equal(nativePoiRenderProp(r,WORLD_SEED==="ADVISOR-0126-KERRAN"?"ADVISOR-0126-ALDERWICK":"ADVISOR-0126-KERRAN",t.key,7).shrineOffering,undefined);

 assert.deepEqual(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:7},row),{serial:7});
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:0},row),undefined);
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE+"/wrong",serial:7},row),undefined);
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:7},{...row,id:row.id+"wrong"}),undefined);
 assert.equal(rosefenStockSlot({id:ROSEFEN_SOURCE,serial:7},{...row,art:{...row.art,variant:0}}),undefined);
 const topIndex=10*30,top=Math.max(...Array.from(owner.structures.indices.slice(topIndex,topIndex+30),i=>owner!.structures.positions[i*3+1]*M));
 assert(Math.abs(row.y-ROSEFEN_SIZE[1]/2-top)<1e-5,"alternate and stock share actual tagged plinth top");
 const road=siteAccessRoads.find(r=>r.code===s.access.branchCode);assert(road);
 const input={seed:s.code.split("/")[0],tile:t,site:s,accessRoad:road,structures:{mesh:owner.structures,start:0,count:owner.structures.indices.length},detail:{mesh:owner.detail,start:0,count:owner.detail.indices.length},readSurface:(x:number,z:number)=>({...finalSurfaceAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)})};
 assert(!planNativePoiDressing(input).some(p=>p.id===row.id));
 assert.deepEqual(planNativePoiDressing({...input,offeringSurfaceStart:topIndex}),owner.poiDressing);
 console.log("native offering",WORLD_SEED,reference.owner,reference.tile,r.id);
 const stock=themedArtGeometry(row.art),next=themedArtGeometry(ROSEFEN_ART,undefined,undefined,undefined,buildRosefenOriginalArt);
 assert(stock&&next);
 // #1224 revises only the normal V1 renderer: 276 -> 144 actual
 // triangles. Preserve the original #1393 invariant that replacing the
 // admitted stock slot with its existing alternate cannot cost more.
 assert.equal(stock.triangles,144);assert.equal(next.triangles,ROSEFEN_TRIANGLES);
 assert.equal(next.triangles,144);assert(next.triangles<=stock.triangles);
 assert.deepEqual(stock.sizeM,ROSEFEN_SIZE);assert.deepEqual(next.sizeM,ROSEFEN_SIZE);
 for(const g of [stock,next]){
  assert(g.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));
  assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5);
  assert(g.normals.every(Number.isFinite)&&g.uvs.every(Number.isFinite));
 }
 assert.deepEqual([...new Set(stock.uvs.filter((_,i)=>i%2===0).map(u=>Math.floor(u*3)))].sort(),[1,2]);
});
test("#1224 exact original bytes and bounded inert renderer",()=>{
 const bytes=readFileSync(new URL("../src/generated/rosefen-shrine/shrine-glazed-bronze-collar-incense-dish-144.json",import.meta.url));
 assert.equal(bytes.byteLength,37428);assert.equal(createHash("sha256").update(bytes).digest("hex"),"e7609c7a35c21adce04b60467f47529774ecdb0a0e5fc90e7fd93a5c3cdbf504");
 const data=JSON.parse(bytes.toString("utf8"));assert.equal(validateRosefenArt(data).length,4);
 assert.throws(()=>validateRosefenArt({...data,nonEmissive:false}));
 assert.throws(()=>validateRosefenArt({...data,nativePlacement:true}));
 assert.equal(themedArtGeometry(ROSEFEN_ART),undefined,"deferred body not in current static geometry");
});
test("#1224 actual deferred near mesh retains closed grounded foot and three separated dry reeds within the same 144 triangles",()=>{
 const g=themedArtGeometry(ROSEFEN_ART,undefined,undefined,undefined,buildRosefenOriginalArt)!;assert(g);
 assert.equal(g.triangles,144);assert.deepEqual(g.sizeM,ROSEFEN_SIZE);
 const hash=(data:unknown)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");
 assert.equal(hash({positions:g.positions.slice(60*9,108*9),normals:g.normals.slice(60*9,108*9),uvs:g.uvs.slice(60*6,108*6),colors:g.colors.slice(60*12,108*12)}),"4c1532824b60431cd7aa5b4025f5f5d14be96cc8fcdff34acde16969b9a6b8e5");
 assert.equal(hash(themedArtGeometry({family:"poi",kind:"votive-incense-dish",variant:1})),"a1620a077a5be1f543da0a191482e774b94a6151ce9aa324e92ff678055a71da");
 const v=Array.from({length:g.positions.length/3},(_,i)=>g.positions.slice(i*3,i*3+3).map((n,j)=>(n+(j===1?.5:0))*g.sizeM[j]));
 const key=(p:number[])=>p.map(n=>Math.abs(n)<1e-10?"0.000000000":n.toFixed(9)).join(",");
 for(const [start,count] of [[0,60],[60,48],[108,12],[120,12],[132,12]]){
  const edges=new Map<string,{n:number;wind:number}>();let volume=0;
  for(let i=start*3;i<(start+count)*3;i+=3){const [a,b,c]=v.slice(i,i+3);
   volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
   for(const [u,w] of [[a,b],[b,c],[c,a]]){const x=key(u),y=key(w),k=[x,y].sort().join("|"),e=edges.get(k)??{n:0,wind:0};e.n++;e.wind+=x<y?1:-1;edges.set(k,e);}
  }
  assert(volume>0);assert([...edges.values()].every(e=>e.n===2&&e.wind===0),`closed outward shell ${start}`);
 }
 const bowl=v.slice(0,60*3),foot=v.slice(60*3,108*3),rim=Math.max(...bowl.map(p=>p[1]));
 assert(Math.abs(rim-.0728)<1e-8);assert.equal(Math.min(...foot.map(p=>p[1])),0);
 assert(Math.abs(Math.min(...bowl.map(p=>p[1]))-.0234)<1e-8);
 assert(Math.abs(Math.max(...foot.map(p=>p[1]))-.0273)<1e-8);
 const height=(x:number,z:number)=>{const hits:number[]=[];for(let k=0;k<bowl.length;k+=3){const [a,b,c]=bowl.slice(k,k+3),den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(den)<1e-12)continue;const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den,w=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den,t=1-u-w;if(Math.min(u,w,t)>=-1e-9)hits.push(u*a[1]+w*b[1]+t*c[1]);}return Math.max(...hits);};
 assert(Math.abs(height(0,0)-.0468)<1e-8); // real inner floor, not closed rim cap
 const intervals:number[][]=[];
 for(const start of [108,120,132]){
  const reed=v.slice(start*3,(start+12)*3),min=[0,1,2].map(j=>Math.min(...reed.map(p=>p[j]))),max=[0,1,2].map(j=>Math.max(...reed.map(p=>p[j])));
  assert(max[1]-rim>=.047-1e-8);assert(Math.abs(max[0]-min[0]-.0095)<1e-8&&Math.abs(max[2]-min[2]-.0095)<1e-8);
  for(const x of [min[0],max[0]])for(const z of [min[2],max[2]])assert(Math.abs(height(x,z)-min[1]-.0039)<1e-8,'four real seated corners');
  assert(g.colors.slice(start*12,(start+12)*12).every((c,i)=>c===[177,137,85,255][i%4]));
  assert(g.uvs.slice(start*6,(start+12)*6).filter((_,i)=>i%2===0).every(u=>u>2/3&&u<1));
  intervals.push([min[0],max[0]]);
 }
 assert(intervals[1][0]-intervals[0][1]>=.024&&intervals[2][0]-intervals[1][1]>=.024);
 assert.deepEqual([...new Set(g.uvs.filter((_,i)=>i%2===0).map(u=>Math.floor(u*3)))].sort(),[1,2]);
 assert(v.every(p=>p[1]>=-1e-9&&p[1]<=.13+1e-9&&Math.abs(p[0])<=.12+1e-9&&Math.abs(p[2])<=.115+1e-9));
});
test("#1224 near-only singleton deferred fetch, atomic stock fallback, no additional selected groups",async()=>{
 let loads=0,ready=0;
 const loader=createDeferredRosefenArt(()=>ready++,()=>{throw Error("unexpected failure");},async()=>{loads++;return {buildRosefenOriginalArt};});
 type Item={id:string;group:string;distanceM:number;triangles:number;rosefen?:{serial:number}};
 const stock:Item={id:ROSEFEN_DISH_ID,group:"poi/votive-incense-dish/1",distanceM:14,triangles:themedArtGeometry({family:"poi",kind:"votive-incense-dish",variant:1})!.triangles,rosefen:{serial:7}};
 assert.equal(stock.triangles,144);
 const peer:Item={id:"other",group:"poi/offering-vessel/1",distanceM:2,triangles:260},active=new Set<string>();
 const alternate=(r:Item)=>({...r,group:ROSEFEN_GROUP,triangles:ROSEFEN_TRIANGLES});
 const choose=(rows:Item[],allow=true)=>selectRosefenOriginal(rows,"low",active,loader,alternate,()=>allow);
 assert.deepEqual(choose([stock,peer]).rows,[stock,peer]);assert.equal(loads,0);
 const near={...stock,distanceM:11};
 assert.deepEqual(choose([near,peer]).rows,[near,peer]);await loader.ensure();assert.equal(loads,1);assert.equal(ready,1);
 assert.deepEqual(choose([near,peer],false),{rows:[near,peer],retry:true});
 const next=choose([near,peer]).rows;assert.deepEqual(next,[alternate(near),peer]);assert.equal(loads,1);
 const visible=(r:readonly Item[])=>selectThemedRenderProps(r,"low",active).selected;
 assert.deepEqual(visible(next).map(r=>r.id),visible([near,peer]).map(r=>r.id));
 assert.equal(new Set(visible(next).map(r=>r.group)).size,new Set(visible([near,peer]).map(r=>r.group)).size);
 // Near-only ornate 144-tri alternative still uses the native singleton
 // including the exact 24k low cap: it is the same triangle count as
 // revised stock and cannot displace an already selected unrelated item.
 const crowded=Array.from({length:68},(_,i)=>({id:"stock-"+i,group:"stock",distanceM:1,triangles:350}));
 crowded.push({id:"stock-last",group:"stock",distanceM:1,triangles:56});
 const saturated=[...crowded,near];assert.equal(visible(saturated).length,70);
 assert.deepEqual(choose(saturated).rows,[...crowded,alternate(near)]);

 const other={...peer,group:stock.group};assert.deepEqual(choose([near,other]).rows,[near,other],"a shared stock group cannot turn into additional draw");
 assert.deepEqual(choose([stock,peer]).rows,[stock,peer]);assert.deepEqual(choose([peer]).rows,[peer]);
 assert.deepEqual(selectRosefenOriginal([stock,peer],"low",active,loader,alternate,()=>false,()=>true),{rows:[alternate(stock),peer],retry:true},"existing alternate survives only until stock upload is possible");
 assert.deepEqual(selectRosefenOriginal([stock,peer],"low",active,loader,alternate,()=>true,()=>true),{rows:[stock,peer],retry:false});
 loader.dispose();
});
