import test from "node:test";
import assert from "node:assert/strict";
const seed=process.env.AD_WOOD_TABLETOP_TEST_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {featuresFor,finalSurfaceAt,WORLD_SEED}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildTile}=await import("../src/geometry.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {createKeepFloorDressing}=await import("../src/keep-floor-dressing.ts");
const {residenceDressingRooms}=await import("../src/residence-dressing-stream.ts");
const {residenceActualPlane}=await import("../src/residence-room-light.ts");
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CHATEAU_PILOT,KERRAN_ALD_PILOT}=await import("../src/chateau-native-plan.ts");
const {themedArtGeometry,themedArtId}=await import("../src/themed-art-geometry.ts");
const {WOOD_TABLETOP_ART}=await import("../src/wood-tabletop-art.ts");
const {nativeTrestleTopPlanks,planWoodTabletops,woodTabletopHostMatches}=await import("../src/wood-tabletop-placement.ts");
const {selectThemedRenderProps,THEMED_PROP_BUDGETS}=await import("../src/themed-render-budget.ts");
const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
const {wrapSourceX}=await import("../src/planet.ts");
import type {ThemedRenderCandidate} from "../src/themed-render-budget.ts";

test("two original timber tabletop silhouettes are bounded, solid, shared atlas",()=>{
 for(const kind of Object.keys(WOOD_TABLETOP_ART) as (keyof typeof WOOD_TABLETOP_ART)[]){
  const g=themedArtGeometry({family:"wood-tabletop",kind,variant:0})!;assert(g);
  assert.equal(g.triangles,WOOD_TABLETOP_ART[kind].triangles);assert.deepEqual(g.sizeM,WOOD_TABLETOP_ART[kind].sizeM);
  assert(g.positions.every(x=>Number.isFinite(x)&&Math.abs(x)<=.500000001));
  assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5);
  assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u>0&&u<1/3));
  assert(g.normals.every(Number.isFinite));
 }
 const host={id:"native-table",group:"residence/trestle-table/0",distanceM:12,triangles:204};
 const serving={id:"existing-serving",group:"cafe/oat-loaf/0",distanceM:20,triangles:46,supplemental:true as const};
 const child={id:"wood-trencher",group:"wood-tabletop/wooden-trencher/0",distanceM:1,triangles:48,supplemental:true as const,requiresHost:host.id};
 assert.deepEqual(selectThemedRenderProps([child,serving],"low").selected.map(q=>q.id),[serving.id],"host absent");
 assert.deepEqual(selectThemedRenderProps([child,host,serving],"low").selected.map(q=>q.id),[host.id,serving.id,child.id]);
 const full:ThemedRenderCandidate[]=Array.from({length:118},(_,i)=>({id:"stock-"+i,group:"stock",distanceM:1,triangles:12}));
 const before=selectThemedRenderProps([...full,host,serving],"low"),after=selectThemedRenderProps([...full,host,serving,child],"low");
 assert(before.selected.some(q=>q.id===serving.id));assert.deepEqual(after,before,"no stock or prior serving displaced by dependent art");
});

test(seed+" actual admitted native gallery table and exact vacant plank supports",t=>{
 assert.equal(WORLD_SEED,seed);
 const k=seed==="ADVISOR-0126-KERRAN",site=k?{x:-41095.43418933238,z:15684.01326951478,profile:KERRAN_ALD_PILOT}:{x:-46849.97681009974,z:14122.004262357414,profile:CHATEAU_PILOT};
 const tile=inspectionTile(site.x,site.z)!;const feature=featuresFor(tile).find(f=>f.code===site.profile.owner);
 assert(feature&&tile.key===site.profile.tile);
 const native=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=native.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.chateauInteriorPilot&&source.closedLeafDetailRange);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035});assert(p);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(p,source.interiorId);
 let open=false;const stream=createKeepFloorDressing(p,tile,source,()=>open)!;assert(stream);
 const at=(r:typeof rooms[number])=>({acrossM:(r.rect[0]+r.rect[2])/2,inwardM:(r.rect[1]+r.rect[3])/2,aboveFloorM:r.floorYM});
 assert.equal(stream.update(at(rooms[0]),0,true).length,0);
 open=true;const all=rooms.filter(r=>r.key.endsWith("/GALLERY"));
 let now=250;
 for(const room of all){stream.update(at(room),now,true);now+=250;}
 const known=stream.props.filter(q=>q.art.family==="wood-tabletop");assert(known.length>=2,JSON.stringify(stream.evidence()));
 assert(known.length<=2*all.length);
 const ids=new Set<string>(),artKinds=new Set<string>();
 for(const row of known){
  assert(row.woodTabletopHost&&!ids.has(row.id));ids.add(row.id);
  const host=stream.props.find(q=>q.id===row.woodTabletopHost?.id);assert(host&&woodTabletopHostMatches(row.woodTabletopHost,host));
  assert(!woodTabletopHostMatches(row.woodTabletopHost,{...host,y:host.y+.01}),"stale pose rejects");
  assert(!woodTabletopHostMatches(row.woodTabletopHost,undefined),"withdrawn host rejects");
  const room=all.find(r=>row.id.startsWith(r.key+"/"));assert(room);
  const geometry=themedArtGeometry(row.art)!,hostGeo=themedArtGeometry(host.art)!;
  artKinds.add(row.art.kind);
  if(row.art.kind==="wooden-trencher"){
    assert.equal(geometry.triangles,48);
    t.diagnostic(JSON.stringify({id:row.id,host:host.id,room:room.key,world:[row.x,row.y,row.z],size:geometry.sizeM,triangles:geometry.triangles}));
  }
  assert(Math.abs(row.y-geometry.sizeM[1]/2-host.y-hostGeo.sizeM[1]/2)<1e-9);
  const metric=sourceUnitsPerMetreAt(host.z),dx=wrapSourceX(row.x-host.x)/metric.x,dz=(row.z-host.z)/metric.z,c=Math.cos(host.yaw),s=Math.sin(host.yaw),x=dx*c-dz*s,z=dx*s+dz*c;
  const [w,,d]=geometry.sizeM;
  assert(nativeTrestleTopPlanks(hostGeo.sizeM).some(t=>x-w/2>t[0]+.005&&x+w/2<t[2]-.005&&z-d/2>t[1]+.005&&z+d/2<t[3]-.005),"whole actual plank contact, not a fictitious slab");
  assert.equal(row.yaw,host.yaw);
  const q=p.placement.fromWorld(host);
  for(const a of [-hostGeo.sizeM[0]/2,0,hostGeo.sizeM[0]/2])for(const b of [-hostGeo.sizeM[2]/2,0,hostGeo.sizeM[2]/2])assert(residenceActualPlane(p,frame,q.acrossM+a,q.inwardM+b,room.floorYM,true));
  if(k&&room.storey<2)assert(!host.id.endsWith("/banquet-table"),"existing native Ald food slots keep their table untouched");
 }
 assert(artKinds.has("wooden-trencher"),"actual native serving slot required");
 const top=all.at(-1)!;
 const topRows=stream.props.filter(q=>q.id.startsWith(top.key+"/")&&q.art.family!=="wood-tabletop"&&!q.residenceLight).map(q=>({...q,roomKey:top.key,storey:top.storey}));
 const mounted=(x:number,z:number,w:number,d:number)=>[-w,0,w].every(a=>[-d,0,d].every(b=>residenceActualPlane(p,frame,x+a,z+b,top.floorYM,true)));
 const fresh=planWoodTabletops(seed,p,source,top,topRows,mounted);
 assert.deepEqual(fresh,known.filter(q=>q.id.startsWith(top.key+"/")),"same-seed exact art, support and host receipt");
 assert.deepEqual(planWoodTabletops(seed,p,source,top,topRows,()=>false),[],"unsupported host refuses");
 assert.deepEqual(planWoodTabletops(seed,p,{...source,interiorId:source.interiorId+"/foreign"},top,topRows,mounted),[],"wrong owner refuses");
 const base=stream.props.filter(q=>q.art.family!=="wood-tabletop"),candidates=stream.props.map(q=>({id:q.id,group:themedArtId(q.art),distanceM:1,triangles:themedArtGeometry(q.art)!.triangles,...(q.art.family==="cafe"||q.art.family==="wood-tabletop"?{supplemental:true as const}:{}),...(q.woodTabletopHost?{requiresHost:q.woodTabletopHost.id}:{})}));
 const stock=selectThemedRenderProps(candidates.filter(q=>!q.requiresHost),"low"),decor=selectThemedRenderProps(candidates,"low");
 assert.deepEqual(decor.selected.filter(q=>!q.requiresHost),stock.selected);
 assert(decor.selected.every(q=>!q.requiresHost||decor.selected.some(p=>p.id===q.requiresHost)));
 assert(decor.selected.length<=THEMED_PROP_BUDGETS.low.count&&decor.submittedTriangles<=THEMED_PROP_BUDGETS.low.triangles&&decor.groups<=THEMED_PROP_BUDGETS.low.groups);
 t.diagnostic(JSON.stringify({owner:source.interiorId,galleryFloors:all.length,base:base.length,wood:known.length,art:[...artKinds],lowSelected:decor.selected.filter(q=>q.requiresHost).length}));
});

test("hex trencher is a closed outward 48-triangle concave shell with actual 31mm open cavity",()=>{
 const g=themedArtGeometry({family:"wood-tabletop",kind:"wooden-trencher",variant:0})!;assert(g);
 assert.equal(g.triangles,48);const vertices=Array.from({length:g.positions.length/3},(_,i)=>g.positions.slice(i*3,i*3+3).map((x,j)=>(x+(j===1?.5:0))*g.sizeM[j]));
 const key=(p:number[])=>p.map(n=>n.toFixed(9)).join(","),edges=new Map<string,{n:number;orientation:number}>();
 let volume=0;
 for(let i=0;i<vertices.length;i+=3){const [a,b,c]=vertices.slice(i,i+3);
  volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){const x=key(u),y=key(v),k=[x,y].sort().join("|"),e=edges.get(k)??{n:0,orientation:0};e.n++;e.orientation+=x<y?1:-1;edges.set(k,e);}
  const n=g.normals.slice(i*3,i*3+3),height=a[1],part=(i/3)%8;
  if(part===0)assert(n[1]<-.999);else if(part===3||part===4||part===7)assert(n[1]>.999);
  else if(part===1||part===2)assert(n[1]<0);else assert(n[1]>0);
  if(Math.abs(height-.043)<1e-8&&[b,c].every(p=>Math.abs(p[1]-.043)<1e-8)){
   // Rim triangles cannot accidentally cap the centre.
   assert([a,b,c].every(p=>Math.hypot(p[0]/.075,p[2]/.094)>.86));
  }
 }
 assert(volume>0&&[...edges.values()].every(e=>e.n===2&&e.orientation===0));
 const ext=[0,1,2].map(j=>Math.max(...vertices.map(v=>v[j]))-Math.min(...vertices.map(v=>v[j])));
 assert(ext.every((x,j)=>Math.abs(x-g.sizeM[j])<1e-9));
 assert(vertices.some(v=>v[0]===0&&v[2]===0&&Math.abs(v[1]-.012)<1e-9));
});
