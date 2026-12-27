import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {captureInspectionTileSource,createInspectionDetailCache} from "../src/inspection-detail-cache.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,WORLD_SEED} from "../src/world.ts";
import {countryAt} from "../src/geography.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {transportNetwork} from "../src/transport-network.ts";
import {harborReceiptId,harborArtSlot,harborNetSlot} from "../src/harbor-art-metadata.ts";
import {harborShorePlan,HARBOR_SHORE_SIZE,HARBOR_RACK_SIZE,harborShoreNear,certifyHarborShore,certifyHarborShoreRows,nearHarborShoreRows,harborShoreRowMask} from "../src/harbor-shore-dressing.ts";
import type {TileGeometry} from "../src/geometry-core.ts";

const owner=transportNetwork.harbors[0];
const benchID=harborReceiptId(owner.code,"workbench"),rackID=harborReceiptId(owner.code,"fish-drying-rack");
const plan=harborShorePlan(owner);
assert(plan,"actual road-linked harbor must yield a dry contextual approach");
const a=plan.table,b=plan.rack;
const HARBOR_SHORE_ID=benchID,HARBOR_RACK_ID=rackID,HARBOR_SHORE_SLOT=a,HARBOR_RACK_SLOT=b,HARBOR_SHORE_TILE=plan.tileKey;
console.log("native harbor",WORLD_SEED,owner.code,plan);

test("original public Alderwick Harbor0 known dry corridor remains valid, no new pier",()=>{
 if(WORLD_SEED!=="ADVISOR-0126-ALDERWICK")return;
 const a={x:-68160.11253087899,z:32740.88749824409},b={x:-68224.08007142543,z:32754.86197685511},m=sourceUnitsPerMetreAt(a.z),distance=Math.hypot((b.x-a.x)/m.x,(b.z-a.z)/m.z),steps=Math.ceil(distance/2);
 assert.equal(owner.x,a.x);assert.equal(owner.z,a.z);
 assert(distance>720&&distance<725);for(let i=0;i<=steps;i++){const t=i/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,s=finalSurfaceAt(x,z);assert(s.walkable&&s.water.kind==="none"&&s.deckHeight===null&&countryAt(x,z)?.code===owner.countryCode);assert(finalSurfaceLocalSlopeAt(x,z)<.015);}
});
test("actual native current fine terrain packet admits two grounded static stations and serial-bound proof",async t=>{
 assert.equal(harborShorePlan(owner),plan);assert.equal(harborShorePlan({...owner,code:owner.code+"/foreign"}),undefined);
 assert.equal(finalSurfaceAt(plan.ocean.x,plan.ocean.z).water.kind,"ocean");
 const m=sourceUnitsPerMetreAt(owner.z),length=Math.hypot((plan.approach.x-owner.x)/m.x,(plan.approach.z-owner.z)/m.z),steps=Math.ceil(length/2);
 for(let i=0;i<=steps;i++){const t=i/steps,x=owner.x+(plan.approach.x-owner.x)*t,z=owner.z+(plan.approach.z-owner.z)*t,g=finalSurfaceAt(x,z);assert(g.walkable&&g.water.kind==="none"&&g.deckHeight===null&&countryAt(x,z)?.code===owner.countryCode&&finalSurfaceLocalSlopeAt(x,z)<.015);}
 const tile=inspectionTile(a.x,a.z)!;assert.equal(tile.key,HARBOR_SHORE_TILE);assert(harborShoreNear(WORLD_SEED,tile,a));assert(!harborShoreNear("foreign",tile,a));assert(!harborShoreNear(WORLD_SEED,tile,{x:a.x+2,z:a.z}));
 const old=Object.getOwnPropertyDescriptor(globalThis,"self"),oldFetch=globalThis.fetch;
 type Packet={data?:TileGeometry;natural?:{replaced:boolean;surfaceVertices:number};error?:string};let packet:Packet|undefined;
 Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(q:Packet){packet=q;}}});globalThis.fetch=async u=>{const q=typeof u==="string"?new URL(u):u instanceof URL?u:new URL(u.url);if(q.protocol!=="file:")throw Error("offline fixture");return new Response(await readFile(q));};
 t.after(()=>{globalThis.fetch=oldFetch;if(old)Object.defineProperty(globalThis,"self",old);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 const p=packet as Packet|undefined;assert(p?.data&&p.natural,p?.error);const top=p.natural.replaced?p.natural.surfaceVertices:0;
 const captured=captureInspectionTileSource(top,p.data,tile.key)!;assert(captured);
 const cache=createInspectionDetailCache();assert(cache.retainCaptured(tile.key,1,captured,new Set([tile.key])));cache.prepareOne([tile.key]);
 const index=cache.get(tile.key,1)!;assert(index);assert(!index.hasDecks&&!index.hasTreads);
 let samples=0;const native={support:(x:number,z:number)=>{samples++;return index.support(x,z)},obstacles:index.obstacles};
 const prop=certifyHarborShore(WORLD_SEED,tile,1,native)!;assert(prop);assert.equal(samples,9);
 const source={id:"exterior/"+tile.key,serial:1};
 assert.equal(prop.id,benchID);assert.equal(prop.harborReceipt?.owner,owner.code);assert.equal(harborArtSlot(source,prop),1);
 assert.deepEqual([prop.x,prop.z,prop.yaw],[a.x,a.z,a.yaw]);assert(Math.abs(prop.y-HARBOR_SHORE_SIZE[1]/2-finalSurfaceAt(a.x,a.z).groundHeight)<.03);
 const mesh=themedArtGeometry(prop.art)!;assert.equal(mesh.triangles,180);assert.deepEqual(mesh.sizeM,[1.5,.86,.53]);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,1,{...native,support:()=>undefined}),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,1,{...native,obstacles:()=>undefined}),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,1,{...native,obstacles:()=>[{minX:0,maxX:1,minY:0,maxY:1,minZ:0,maxZ:1}]}),undefined);
 assert.equal(certifyHarborShore("foreign",tile,1,native),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,{...tile,key:"foreign"},1,native),undefined);
 assert.equal(certifyHarborShore(WORLD_SEED,tile,0,native),undefined);
 assert.equal(harborArtSlot({...source,serial:2},prop),undefined);assert.equal(harborArtSlot(source,{...prop,harborReceipt:undefined}),undefined);
 assert.equal(harborArtSlot(source,{...prop,y:prop.y+.01}),undefined);assert.equal(harborArtSlot(source,{...prop,harborReceipt:{...prop.harborReceipt!,owner:owner.code+"/foreign"}}),undefined);
 samples=0;const rows=certifyHarborShoreRows(WORLD_SEED,tile,1,native);
 assert.equal(samples,18);assert.deepEqual(rows.map(r=>r.id),[benchID,rackID]);assert.deepEqual(rows[0],prop);
 const rack=rows[1];assert.deepEqual([rack.x,rack.z,rack.yaw],[b.x,b.z,b.yaw]);
 assert(Math.abs(rack.y-HARBOR_RACK_SIZE[1]/2-finalSurfaceAt(b.x,b.z).groundHeight)<.03);
 const rackMesh=themedArtGeometry(rack.art)!;assert.equal(rackMesh.triangles,144);assert.deepEqual(rackMesh.sizeM,[.94,1.12,.4]);
 assert.equal(harborNetSlot(source,rack),1);assert.equal(harborNetSlot({...source,id:"foreign"},rack),undefined);assert.equal(harborArtSlot(source,rack),undefined);
 assert.deepEqual(certifyHarborShoreRows(WORLD_SEED,tile,2,native).map(q=>({...q,harborReceipt:{...q.harborReceipt!,serial:1}})),rows);
 assert.deepEqual(certifyHarborShoreRows("foreign",tile,1,native),[]);
 let calls=0;assert.deepEqual(certifyHarborShoreRows(WORLD_SEED,tile,1,{support:(x,z)=>++calls<=9?index.support(x,z):undefined,obstacles:index.obstacles}),[prop],"second invalid support keeps only original");
 calls=0;assert.deepEqual(certifyHarborShoreRows(WORLD_SEED,tile,1,{support:index.support,obstacles:q=>++calls===1?index.obstacles(q):undefined}),[prop],"second invalid obstacles keeps original");
 const local=sourceUnitsPerMetreAt(a.z),dx=(b.x-a.x)/local.x,dz=(b.z-a.z)/local.z,l=Math.hypot(dx,dz);
 const near={x:a.x-10*dx/l*local.x,z:a.z-10*dz/l*local.z},far={x:b.x+10*dx/l*local.x,z:b.z+10*dz/l*local.z},none={x:b.x+20*dx/l*local.x,z:b.z+20*dz/l*local.z};
 assert.equal(harborShoreRowMask(nearHarborShoreRows(rows,a)),3);
 assert.equal(harborShoreRowMask(nearHarborShoreRows(rows,near)),1);assert.equal(harborShoreRowMask(nearHarborShoreRows(rows,far)),2);
 assert.equal(harborShoreRowMask(nearHarborShoreRows(rows,none)),0);
 assert(harborShoreNear(WORLD_SEED,tile,far));assert(!harborShoreNear(WORLD_SEED,tile,none));
});

test("revised original body remains deferred, exact closed meshes and real open bays",async()=>{
 const {HARBOR_ART,HARBOR_ART_SIZE,HARBOR_ART_TRIANGLES}=await import("../src/harbor-art-metadata.ts");
 const {buildHarborArt,validateHarborArt}=await import("../src/harbor-art-body.ts");
 const raw=JSON.parse(await readFile(new URL("../src/generated/harbor/coastal-fish-sorting-table-168.json",import.meta.url),"utf8"));
 assert.equal(themedArtGeometry(HARBOR_ART),undefined);
 const mesh=themedArtGeometry(HARBOR_ART,undefined,undefined,buildHarborArt)!;
 assert.equal(mesh.triangles,HARBOR_ART_TRIANGLES);assert.deepEqual(mesh.sizeM,HARBOR_ART_SIZE);
 assert.equal(raw.components.length,12);assert(!raw.components.some((c:{id:string})=>c.id==="fishBody1"||c.id==="finiteTail1"));
 const all=validateHarborArt(raw);
 type V=readonly[number,number,number];
 const sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const key=(v:V)=>v.map(x=>x.toFixed(8)).join(",");
 const bounds=new Map<string,readonly [number[],number[]]>();
 for(const component of all){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],edges=new Map<string,number>(),winding=new Map<string,number>();
  let vol=0;
  function vert(p:V){p.forEach((x,i)=>{assert(Math.abs(x)<.500001);lo[i]=Math.min(lo[i],x);hi[i]=Math.max(hi[i],x);});}
  function tri(a:V,b:V,c:V){if(Math.hypot(...cross(sub(b,a),sub(c,a)))<1e-10)return;
   [a,b,c].forEach(vert);vol+=dot(a,cross(b,c))/6;
   for(const [u,v] of [[a,b],[b,c],[c,a]]){const A=key(u),B=key(v),E=[A,B].sort().join("|");edges.set(E,(edges.get(E)??0)+1);winding.set(E,(winding.get(E)??0)+(A<B?1:-1));}
  }
  for(const q of component.calls)if(q.kind==="box"){const a=q.center.map((v,i)=>v-q.size[i]/2) as unknown as V,b=q.center.map((v,i)=>v+q.size[i]/2) as unknown as V;vert(a);vert(b);vol+=q.size.reduce((n,x)=>n*x,1);}
  else{const [a,b,c,d]=q.vertices;tri(a,b,c);tri(a,c,d);}
  assert(vol>0,component.id+" positive solid");assert([...edges.values()].every(n=>n===2),component.id+" manifold");assert([...winding.values()].every(n=>n===0));
  bounds.set(component.id,[lo,hi]);if(component.id.startsWith("leg"))assert(Math.abs(lo[1]+.5)<1e-8);
 }
 const overlap=(a:string,b:string)=>{const [lo,hi]=bounds.get(a)!,[l,h]=bounds.get(b)!;assert(lo.every((v,i)=>Math.min(hi[i],h[i])-Math.max(v,l[i])>1e-6),a+"/"+b+" positive overlap");};
 for(const c of all.filter(p=>p.id.startsWith("leg")))overlap(c.id,"tableTop");
 overlap("sortingBay-1","tableTop");overlap("sortingBay1","tableTop");overlap("fishBody0","finiteTail0");
 // The two tray centres have a lower horizontal floor and no horizontal lid.
 for(const c of all.filter(p=>p.id.startsWith("sortingBay"))){
  const center=c.id.endsWith("-1")?-.237:.237;
  function contains(p:V,a:V,b:V,d:V){const side=(u:V,v:V)=>(v[0]-u[0])*(p[2]-u[2])-(v[2]-u[2])*(p[0]-u[0]);const n=[side(a,b),side(b,d),side(d,a)];return n.every(x=>x>=-1e-8)||n.every(x=>x<=1e-8);}
  const hits:number[]=[];
  for(const q of c.calls)if(q.kind==="quad"){
   const [a,b,d,e]=q.vertices;
   for(const [u,v,w] of [[a,b,d],[a,d,e]])if(Math.abs(u[1]-v[1])<1e-8&&Math.abs(u[1]-w[1])<1e-8&&Math.hypot(...cross(sub(v,u),sub(w,u)))>1e-10&&contains([center,0,0],u,v,w))hits.push(u[1]);
  }
  assert(hits.length>=2&&Math.max(...hits)<.45,c.id+" no lid over cavity");
 }
});

test("same eligible current singleton keeps stock during load/refusal and swaps only complete selected batch",async()=>{
 const {HARBOR_ART,HARBOR_ART_GROUP,HARBOR_ART_TRIANGLES,harborArtSlot}=await import("../src/harbor-art-metadata.ts");
 const {createDeferredHarborArt,selectHarborCandidates}=await import("../src/harbor-art-loader.ts");
 const {buildHarborArt}=await import("../src/harbor-art-body.ts");
 const row={id:HARBOR_SHORE_ID,x:HARBOR_SHORE_SLOT.x,z:HARBOR_SHORE_SLOT.z,y:.5102,yaw:HARBOR_SHORE_SLOT.yaw,art:{family:"market",kind:"street-bench",variant:1},harborReceipt:{id:HARBOR_SHORE_ID,owner:transportNetwork.harbors[0].code,sourceId:"exterior/"+HARBOR_SHORE_TILE,serial:12,kind:"workbench",x:HARBOR_SHORE_SLOT.x,z:HARBOR_SHORE_SLOT.z,y:.5102,yaw:HARBOR_SHORE_SLOT.yaw}} as const;
 const owner={id:"exterior/"+HARBOR_SHORE_TILE,serial:12};
 assert.equal(harborArtSlot(owner,row),12);assert.equal(harborArtSlot({...owner,id:"foreign"},row),undefined);assert.equal(harborArtSlot(owner,{...row,harborReceipt:undefined}),undefined);assert.equal(harborArtSlot({...owner,serial:0},row),undefined);
 let loads=0,ready=0;
 const loader=createDeferredHarborArt(()=>ready++,()=>assert.fail("body"),e=>themedArtGeometry(HARBOR_ART,undefined,undefined,e)?.triangles===168,async()=>{loads++;return {buildHarborArt};});
 const stock={id:row.id,group:"market/street-bench/1",distanceM:5,triangles:180,harbor:12},alternate=(p:typeof stock)=>({...p,group:HARBOR_ART_GROUP,triangles:HARBOR_ART_TRIANGLES});
 const choose=(rows:readonly(typeof stock)[],admit=()=>true)=>selectHarborCandidates(rows,"high",new Set(),loader,alternate,admit);
 assert.equal(choose([{...stock,distanceM:13}]).rows[0].group,stock.group);
 assert.equal(choose([stock,{...stock,id:"peer",harbor:12}]).rows[0].group,stock.group);
 assert.equal(loads,0);assert.equal(choose([stock]).rows[0],stock);await loader.ensure();assert.equal(loads,1);assert.equal(ready,1);
 assert.equal(choose([stock],()=>false).rows[0],stock);assert.equal(choose([stock]).rows[0].group,HARBOR_ART_GROUP);assert.equal(choose([stock]).rows[0].triangles,168);
 loader.dispose();assert.equal(choose([stock]).rows[0],stock);
});

test("open net replacement has six genuine closed strands, real open diamonds, same singleton stock fallback",async()=>{
 const {HARBOR_NET_ART,HARBOR_NET_GROUP,HARBOR_NET_SIZE,HARBOR_NET_TRIANGLES,harborNetSlot}=await import("../src/harbor-art-metadata.ts");
 const {buildHarborArt,validateHarborNetArt}=await import("../src/harbor-net-art-body.ts");
 const {createDeferredHarborArt,selectHarborCandidates}=await import("../src/harbor-art-loader.ts");
 const {createHash}=await import("node:crypto");
 const bytes=await readFile(new URL("../src/generated/harbor/harbor-grounded-net-mending-stand-open-144.json",import.meta.url));
 assert.equal(createHash("sha256").update(bytes).digest("hex"),"5378aa015d48b1cf38ce7980be44c8a63eb1d57d439bc23fc764ff2663e5d957");
 const comps=validateHarborNetArt(JSON.parse(bytes.toString())),strands=comps.filter(c=>c.id.startsWith("net-crossed-strand-"));
 assert.equal(comps.length,15);assert.equal(strands.length,6);assert(strands.every(c=>c.calls.length===5&&c.calls.every(q=>q.kind==="quad")));
 assert(comps.some(c=>c.id==="pointed-wooden-shuttle"));assert(!comps.some(c=>c.id.startsWith("folded-net")));
 assert.equal(themedArtGeometry(HARBOR_NET_ART),undefined);
 const mesh=themedArtGeometry(HARBOR_NET_ART,undefined,undefined,buildHarborArt)!;
 assert.equal(mesh.triangles,144);assert.deepEqual(mesh.sizeM,HARBOR_NET_SIZE);assert(mesh.positions.every(v=>Math.abs(v)<=.500001));
 for(const c of comps.filter(p=>p.id.startsWith("grounded-"))){const q=c.calls[0];assert(q.kind==="box");assert(Math.abs(q.center[1]-q.size[1]/2+.5)<1e-8);}
 const owner={id:"exterior/"+HARBOR_SHORE_TILE,serial:9};
 const rack={id:HARBOR_RACK_ID,x:HARBOR_RACK_SLOT.x,z:HARBOR_RACK_SLOT.z,y:.6402192,yaw:HARBOR_RACK_SLOT.yaw,art:{family:"market",kind:"fish-drying-rack",variant:0},harborReceipt:{id:HARBOR_RACK_ID,owner:transportNetwork.harbors[0].code,sourceId:"exterior/"+HARBOR_SHORE_TILE,serial:9,kind:"fish-drying-rack",x:HARBOR_RACK_SLOT.x,z:HARBOR_RACK_SLOT.z,y:.6402192,yaw:HARBOR_RACK_SLOT.yaw}} as const;
 assert.equal(harborNetSlot(owner,rack),9);assert.equal(harborNetSlot({...owner,id:"foreign"},rack),undefined);assert.equal(harborNetSlot(owner,{...rack,harborReceipt:undefined}),undefined);
 let fetches=0;
 const loader=createDeferredHarborArt(()=>{},()=>assert.fail("body"),e=>themedArtGeometry(HARBOR_NET_ART,undefined,undefined,e)?.triangles===144,async()=>{fetches++;return {buildHarborArt};});
 type Candidate={id:string;group:string;distanceM:number;triangles:number;harbor?:number;harborNet?:number};
 const old:Candidate={id:rack.id,group:"market/fish-drying-rack/0",distanceM:5,triangles:144,harborNet:9},table:Candidate={id:HARBOR_SHORE_ID,group:"harbor/fish-sorting-table/0",distanceM:5,triangles:168,harbor:9};
 const choose=(rows:readonly Candidate[],admit=()=>true)=>selectHarborCandidates(rows,"high",new Set(),loader,p=>({...p,group:HARBOR_NET_GROUP,triangles:HARBOR_NET_TRIANGLES}),admit,p=>p.harborNet!==undefined);
 assert.equal(choose([{...old,distanceM:13},table]).rows[0].group,old.group);assert.equal(choose([old,{...old,id:"peer",harborNet:undefined},table]).rows[0].group,old.group);assert.equal(fetches,0);
 assert.equal(choose([old,table]).rows[0],old);await loader.ensure();assert.equal(fetches,1);
 assert.equal(choose([old,table],()=>false).rows[0],old);
 const chosen=choose([old,table]).rows;assert.equal(chosen.length,2);assert.equal(chosen[0].group,HARBOR_NET_GROUP);assert.equal(chosen[0].triangles,144);assert.equal(chosen[1],table);
 loader.dispose();assert.equal(choose([old,table]).rows[0],old);
});
