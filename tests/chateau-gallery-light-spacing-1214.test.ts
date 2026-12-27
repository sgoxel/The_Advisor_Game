import assert from "node:assert/strict";
import test from "node:test";
const seed=process.env.AD_GALLERY_LIGHT_TEST_SEED??"ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {WORLD_SEED,featuresFor,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildTile}=await import("../src/geometry.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {createKeepFloorDressing,galleryLanternStations}=await import("../src/keep-floor-dressing.ts");
const {residenceDressingRooms}=await import("../src/residence-dressing-stream.ts");
const {residenceActualPlane}=await import("../src/residence-room-light.ts");
const {residenceDoorPartitions}=await import("../src/residence-shell.ts");
const {buildResidenceWalkContact}=await import("../src/residence-walk-contact.ts");
const {inspectionCollision}=await import("../src/inspection-contact.ts");
const {INSPECTION_BODY}=await import("../src/inspection-locomotion.ts");
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CHATEAU_PILOT,GREYFIELD_FOUR_PILOT,KERRAN_ALD_PILOT}=await import("../src/chateau-native-plan.ts");
type Point=readonly [number,number];
type Rect=readonly [number,number,number,number];
// Continuous support over actual union of native floor panels, including
// coplanar seams, for the conservative square camera footprint.
function covered(a:Point,b:Point,panels:readonly Rect[],radius:number){
 for(const dx of [-radius,0,radius])for(const dz of [-radius,0,radius]){
  const intervals: [number,number][]=[];
  for(const [l,n,r,f] of panels){let lo=0,hi=1;
   for(const [p,q,min,max] of [[a[0]+dx,b[0]+dx,l,r],[a[1]+dz,b[1]+dz,n,f]]){
    if(Math.abs(q-p)<1e-10){if(p<min-1e-9||p>max+1e-9){hi=-1;break;}continue;}
    const t=(min-p)/(q-p),u=(max-p)/(q-p);lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
   }
   if(lo<=hi+1e-9)intervals.push([lo,hi]);
  }
  let reach=0;for(const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])){if(lo>reach+1e-8)break;reach=Math.max(reach,hi);}
  if(reach<1-1e-8)return false;
 }
 return true;
}
const sites=seed==="ADVISOR-0126-KERRAN"?
 [{name:"Ald Keep",x:-41095.43418933238,z:15684.01326951478,profile:KERRAN_ALD_PILOT}]:
 [{name:"Lakewell Hall",x:-46849.97681009974,z:14122.004262357414,profile:CHATEAU_PILOT},{name:"Greyfield Tower",x:-47536.73124403151,z:10112.624961004529,profile:GREYFIELD_FOUR_PILOT}];
for(const site of sites)test(seed+" actual "+site.name+" native gallery fixtures and intended floor routes",t=>{
 assert.equal(WORLD_SEED,seed);
 const tile=inspectionTile(site.x,site.z)!;const feature=featuresFor(tile).find(f=>f.code===site.profile.owner);
 assert(feature?.name===site.name&&tile.key===site.profile.tile);
 const native=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=native.residenceInteriorSources?.find(s=>s.interiorId===feature.code);assert(source?.chateauInteriorPilot&&source.closedLeafDetailRange);
 const sample=(d:number)=>finalSurfaceAt(source.entranceX-d*source.sinYaw*source.unitsPerMetreX,source.entranceZ-d*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,seed,source,{outsideY:sample(-.2),insideY:sample(.2)},{groundFloorRenderLiftM:.035});assert(p&&p.shell.storeys===site.profile.storeys);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(p,source.interiorId);
 let authorized=false;
 const stream=createKeepFloorDressing(p,tile,source,()=>authorized);assert(stream);
 assert.equal(stream.update({acrossM:0,inwardM:1.3,aboveFloorM:0},0,true).length,0);
 authorized=true;
 let now=250;
 for(const room of rooms){const [l,n,r,f]=room.rect;stream.update({acrossM:(l+r)/2,inwardM:(n+f)/2,aboveFloorM:room.floorYM},now,true);now+=250;}
 assert.equal(stream.props.filter(q=>q.residenceLight).length,site.profile.storeys*6);
 const contact=buildResidenceWalkContact(p.shell,0,{project(x,z,y){return {x,z,y};},local(x,z){return {acrossM:x,inwardM:z};}},()=>0,true);assert(contact);
 const bounds=[];const ids=new Set<string>();let baselineMax=0,revisedMax=0;
 for(const room of rooms){
  const lamps=stream.props.filter(q=>q.residenceLight?.roomKey===room.key);
  if(!room.key.endsWith("/GALLERY")){assert.equal(lamps.length,1);assert.equal(galleryLanternStations(p,room),undefined);continue;}
  const [l,n,r,f]=room.rect,mid=(l+r)/2,floor=p.shell.floors[room.storey],h=floor.yM,roof=p.shell.floors[room.storey+1]?p.shell.floors[room.storey+1].yM-p.shell.slabThicknessM:p.shell.ceiling.yM;
  const stations=galleryLanternStations(p,room);assert(stations&&lamps.length===4);
  const feet:Point[]=lamps.map((q,i)=>{assert.equal(q.id,room.key+"/ceiling-lantern-v1/"+i);assert(!ids.has(q.id));ids.add(q.id);
   const x=p.placement.fromWorld(q);assert(Math.abs(x.aboveFloorM-(roof-.16))<.001);
   assert(Math.hypot(x.acrossM-stations[i][0],x.inwardM-stations[i][1])<.0001,"existing four actual positions emitted");
   for(const dx of [-.14,0,.14])for(const dz of [-.14,0,.14]){
    assert(residenceActualPlane(p,frame,x.acrossM+dx,x.inwardM+dz,h,true));
    assert(residenceActualPlane(p,frame,x.acrossM+dx,x.inwardM+dz,roof,false));
   }
   assert.equal(q.residenceLight?.intensity,2.6);return [x.acrossM,x.inwardM];
  });
  const flights=p.shell.stairs.filter(s=>s.fromLevel===room.storey||s.toLevel===room.storey);
  const front=Math.min(...flights.map(s=>s.startZM)),back=Math.max(...flights.map(s=>s.endZM));
  const near=n+.37*(front-n),far=back+.37*(f-back),side=(r-l)*.40;
  const centerA:Point=[mid,near],centerB:Point=[mid,far];
  const routes:[Point,Point][]=[[centerA,centerB],
   [[mid-side,near],[mid+side,near]],[[mid-side,far],[mid+side,far]],
   [[mid-side,near],[mid-side,far]],[[mid+side,near],[mid+side,far]]];
  for(const flight of flights){
   const x=(flight.opening[0]+flight.opening[2])/2;
   const endpoint:Point=[x,flight.fromLevel===room.storey?near:far];
   routes.push([flight.fromLevel===room.storey?centerA:centerB,endpoint]);
  }
  for(const door of residenceDoorPartitions(p.shell).filter(d=>d.floor===room.storey)){
   const x=(door.opening.left+door.opening.right)/2;routes.push([centerB,[x,far]],[[x,far],[x,f-.52]]);
  }
  // Camera-foot route and fixture reach use the exact contact mesh and
  // continuous panel support; no segment is measured through a stair hole
  // or a closed partition. Lamp coordinates are their installed floor projections.
  const world=inspectionCollision({supports:(x,z)=>contact.ground(x,z,.001,h+.001)?.hit,solids:contact.solids});
  const point=(q:Point)=>({x:q[0],z:q[1],y:h});
  const clear=(a:Point,b:Point)=>covered(a,b,floor.panels,INSPECTION_BODY.radiusM)&&world.clear(point(a),point(b),INSPECTION_BODY)===true;
  const stock:Point[]=[[mid-3.4,1.4],[mid+3.4,1.4],[mid-2,5.7],[mid+2,5.7]];
  // A direct line can legitimately cross a stair. Route around actual
  // opening corners expanded beyond the standing body's radius; Dijkstra
  // connects only continuous supported swept-clear segments.
  const corners:Point[]=flights.flatMap(s=>[s.opening[0]-.30,s.opening[2]+.30].flatMap(x=>[s.startZM-.30,s.endZM+.30].map(z=>[x,z] as const)));
  const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const reach=(stations:Point[])=>{
   const nodes=[...stations,...corners.filter(c=>clear(c,c))],cost=nodes.map((_,i)=>i<stations.length?0:Infinity),used=new Set<number>();
   for(let i=0;i<nodes.length;i++){const ix=nodes.map((_,j)=>j).filter(j=>!used.has(j)).sort((a,b)=>cost[a]-cost[b])[0];
    if(!Number.isFinite(cost[ix]))break;used.add(ix);
    for(let j=0;j<nodes.length;j++)if(!used.has(j)&&clear(nodes[ix],nodes[j]))cost[j]=Math.min(cost[j],cost[ix]+dist(nodes[ix],nodes[j]));
   }
   return (q:Point)=>Math.min(...nodes.map((c,i)=>clear(q,c)?cost[i]+dist(q,c):Infinity));
  };
  const beforeReach=reach(stock),afterReach=reach(feet);
  let before=0,after=0,samples=0;
  for(const [a,b] of routes){
   assert(clear(a,b),JSON.stringify({room:room.key,a,b}));
   const dist=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.max(1,Math.ceil(dist/.25));
   for(let i=0;i<=steps;i++){const q:Point=[a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps];
    assert(residenceActualPlane(p,frame,q[0],q[1],h,true));
    before=Math.max(before,beforeReach(q));after=Math.max(after,afterReach(q));samples++;
   }
  }
  // Each half-sample interval has a certified route to a sampled point,
  // so twice the max one-way walk plus .25m bounds the two-sided reach.
  // This is gallery floor reach only, not a claim about stair treads.
  const bound=2*after+.25,old=2*before+.25;
  assert(Number.isFinite(bound)&&bound<=10,JSON.stringify({room:room.key,old,bound,feet}));
  revisedMax=Math.max(revisedMax,bound);baselineMax=Math.max(baselineMax,old);
  bounds.push({floor:room.storey,samples,old,bound});
 }
 t.diagnostic(JSON.stringify({owner:source.interiorId,count:ids.size,baselineMax,revisedMax,bounds}));
});
