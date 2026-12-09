import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {requiredEagleFlightTiles,eagleFlightTerrainReceiptsComplete} from "../src/eagle-flight-evidence.ts";
import {EAGLE_HORIZONTAL_CLEARANCE_M as R,EAGLE_UPPER_CLEARANCE_M as H,eagleRidgeLoop} from "../src/highland-eagle.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,wrapSourceX,type Enu} from "../src/planet.ts";
import {highlandEagleModel} from "../src/highland-eagle-model.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {eagleRimSupportTiles,inspectEmittedEagleRim,seededEagleCliffForCell} from "../src/world-eagle-cliff.ts";
import {tileForPosition,type Tile} from "../src/world.ts";
import {nearbyPlaces,places,roads} from "../src/geography.ts";
import {siteAccessRoads} from "../src/sites.ts";
import {roadNormalSource,roadWidthM} from "../src/road-dimensions.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import type {TileGeometry} from "../src/geometry-core.ts";

type P=readonly [number,number,number]; // east, north, up
type Row=readonly [number,number,number,number]; // coefficients dot [u,v,t] <= right hand side
type Witness=Readonly<{t:number; weights:P; point:P; feet:P; gap:P; minClearanceM:number}>;
const cliff=seededEagleCliffForCell(-192,43)!;
const enu=(p:Enu):P=>[p.east,p.north,p.up];
const mapP=(fn:(i:0|1|2)=>number):P=>[fn(0),fn(1),fn(2)];
const diff=(a:P,b:P):P=>mapP(i=>a[i]-b[i]);
const cross=(a:P,b:P):P=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:P,b:P)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const xyz=(v:Row):P=>[v[0],v[1],v[2]];
const lerp=(a:P,b:P,t:number):P=>mapP(i=>a[i]+(b[i]-a[i])*t);

/** Native triangle against the continuous swept envelope, including boundary
 * and endpoints. Feasible coordinates [u,v,t] express a real triangle point
 * (1-u-v)*a+u*b+v*c and segment point (1-t)*from+t*to at the same time.
 * Each box limit is linear; exhaust the vertices of the bounded intersection
 * in this three-dimensional domain instead of choosing flight-frame samples. */
function intersect(a:P,b:P,c:P,from:P,to:P,extraHorizontalM=0):Witness[]{
  const r=R+extraHorizontalM, lower:P=[-r,-r,0], upper:P=[r,r,H];
  for(const i of [0,1,2] as const)
    if(Math.max(a[i],b[i],c[i])<Math.min(from[i],to[i])+lower[i]||
       Math.min(a[i],b[i],c[i])>Math.max(from[i],to[i])+upper[i])return [];
  const ab=diff(b,a),ac=diff(c,a),v=diff(to,from),origin=diff(a,from);
  if(Math.hypot(...cross(ab,ac))<1e-9)return [];
  const rows:Row[]=[[-1,0,0,0],[0,-1,0,0],[1,1,0,1],[0,0,-1,0],[0,0,1,1]];
  for(const i of [0,1,2] as const){
    rows.push([ab[i],ac[i],-v[i],upper[i]-origin[i]],[-ab[i],-ac[i],v[i],origin[i]-lower[i]]);
  }
  const hits:Witness[]=[];
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)for(let k=j+1;k<rows.length;k++){
    const l=rows[i],r=rows[j],s=rows[k],L=xyz(l),Q=xyz(r),S=xyz(s),
      qr=cross(Q,S),sl=cross(S,L),lq=cross(L,Q),det=dot(L,qr);
    if(Math.abs(det)<1e-12)continue;
    const q=mapP(n=>(l[3]*qr[n]+r[3]*sl[n]+s[3]*lq[n])/det);
    if(!rows.every(row=>dot(xyz(row),q)<=row[3]+1e-8))continue;
    const [u,w,t]=q,p=mapP(n=>a[n]+ab[n]*u+ac[n]*w),feet=lerp(from,to,t),gap=diff(p,feet),
      minClearanceM=Math.min(...mapP(n=>Math.min(gap[n]-lower[n],upper[n]-gap[n])));
    if(minClearanceM< -1e-8)continue;
    hits.push({t,weights:[1-u-w,u,w],point:p,feet,gap,minClearanceM});
  }
  return hits;
}

test("continuous segment can hit a narrow triangle between sampled knots, at full wing width and upper bound",()=>{
  const from:P=[0,0,0],to:P=[12,0,0];
  const midTriangle=(n:number,h:number):[P,P,P]=>[[3.4567,n,h-.001],[3.4567,n-.001,h],[3.4567,n,h+.001]];
  const hits=intersect(...midTriangle(1.249,.799),from,to);
  assert.ok(hits.length>0);
  assert.ok(hits.every(w=>w.t>0&&w.t<.5));
  assert.equal(intersect(...midTriangle(1.252,.799),from,to).length,0);
  assert.equal(intersect(...midTriangle(1.249,.802),from,to).length,0);
});

test("fixed Alderwick flight: auditable native geometry contacts with full authored envelope",async t=>{
  assert.equal(cliff.cliffId,"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-192/43/0");
  const route=eagleRidgeLoop(cliff.openBearing).map(enu),frame=new LocalRenderFrame(cliff.rim.x,cliff.rim.z);
  assert.equal(route.length-1,28);
  const fetchNative=globalThis.fetch, previous=Object.getOwnPropertyDescriptor(globalThis,"self");
  type Reply={tile:Tile;kind:"detail";data?:TileGeometry;error?:string;natural:{replaced:boolean}};
  let reply:Reply|undefined;
  Object.defineProperty(globalThis,"self",{configurable:true,value:{postMessage(msg:Reply){reply=msg}}});
  globalThis.fetch=async (input,init)=>{
    const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
    return url.protocol==="file:"?new Response(await readFile(url)):fetchNative(input,init);
  };
  t.after(()=>{
    globalThis.fetch=fetchNative;
    if(previous)Object.defineProperty(globalThis,"self",previous);else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const required=requiredEagleFlightTiles(cliff), receipts=[], counts:Record<string,number>={};
  const apron=new Map<string,Tile>(required.map(tile=>[tile.key,tile]));
  const ring=4; // bounded around known route only; not a search for new cliff or route
  for (const tile of required) for(let dz=-ring;dz<=ring;dz++)for(let dx=-ring;dx<=ring;dx++){
    const near=tileForPosition(tile.minX+(dx+.5)*tile.size,tile.minZ+(dz+.5)*tile.size);
    apron.set(near.key,near);
  }
  // Owner apron proof for this local atlas, not an assumption that emitted
  // geometry stays in the owner tile. See ../EAGLE-LOCAL-OWNER-BOUNDS.md.
  const reachSource=required[0].size*ring, metric=sourceUnitsPerMetreAt(cliff.rim.z);
  const apertureSource=route.map(([e,n])=>frame.renderToSource(e/SCALE,-n/SCALE));
  const aabb={minX:Math.min(...apertureSource.map(p=>p.x))-.05,maxX:Math.max(...apertureSource.map(p=>p.x))+.05,
    minZ:Math.min(...apertureSource.map(p=>p.z))-.05,maxZ:Math.max(...apertureSource.map(p=>p.z))+.05};
  const nearbyRoads=[...roads,...siteAccessRoads];
  let maxRoadReachSource=0;
  for(const road of nearbyRoads){
    for(const shift of [-262144,0,262144]){
      const ax=road.fromX+shift,bx=road.toX+shift,az=road.fromZ,bz=road.toZ,
        normal=roadNormalSource(bx-ax,bz-az,(az+bz)*.5,roadWidthM(road)/2),
        edgeReach=1+Math.max(Math.abs(normal.x),Math.abs(normal.z))+.75/SCALE;
      // Even if a remote high-latitude fragment has wide source coordinates,
      // include it if any part of its primitive bound can reach this route.
      if(aabb.maxX<Math.min(ax,bx)-edgeReach-1||aabb.minX>Math.max(ax,bx)+edgeReach+1||
        aabb.maxZ<Math.min(az,bz)-edgeReach-1||aabb.minZ>Math.max(az,bz)+edgeReach+1)continue;
      maxRoadReachSource=Math.max(maxRoadReachSource,edgeReach);
    }
  }
  assert.ok(maxRoadReachSource<reachSource);
  const pointRectGap=(x:number,z:number)=>Math.max(aabb.minX-x,x-aabb.maxX,aabb.minZ-z,z-aabb.maxZ,0);
  const settlementSepSource=Math.min(...places.map(place=>pointRectGap(cliff.rim.x+wrapSourceX(place.x-cliff.rim.x),place.z)));
  assert.ok(settlementSepSource>400+1);
  assert.ok(65*Math.max(metric.x,metric.z)<reachSource);
  console.log("NATIVE_OWNER_BOUNDS",JSON.stringify({maxRoadReachSource,settlementSepSource,physicalNonSettlementMaxM:65,
    minimumApronM:reachSource/Math.max(metric.x,metric.z),allPlaces:places.length}));
  const solidGeometryHash=createHash("sha256"),groundHashes:Record<string,string>={};
  console.log("NATIVE_SCOPE",JSON.stringify({ground:required.length,apron:apron.size,nominalApronSource:required[0].size*ring,tileSizeSource:required[0].size,scale:SCALE,
    nearbyPlaces:nearbyPlaces(cliff.rim.x,cliff.rim.z).map(p=>({name:p.name,dx:p.x-cliff.rim.x,dz:p.z-cliff.rim.z})).sort((a,b)=>Math.hypot(a.dx,a.dz)-Math.hypot(b.dx,b.dz)).slice(0,3)}));
  const solidCandidateLayers=["terrain","structures","detail","closeDetail","nature","streetTrees"] as const;
  type Hit={tile:string;layer:string;triangle:number;leg:number;minClearanceM:number;w:Witness;p:P;q:P;r:P;nativeNatural:boolean;normalUp:number};
  const best=new Map<string,Hit>();
  const groups=new Map<string,{witnesses:number;maxEast:number;maxNorth:number;maxUp:number;maxGapUp:number;maxDistFromEndpointM:number; minT:number;maxT:number}>();
  const ownerStats=new Map<string,Set<number>>();
  const clippedFacets:Array<{layer:string;key:string;id:number;p:P;q:P;r:P}>=[], root:P=[0,0,0];
  const receiptsForSupport: typeof receipts=[];
  let fixedWitness: Witness|undefined;
  let apex=-Infinity;
  for(const tile of apron.values()){
    reply=undefined;
    await renderTileJob({tile,kind:"detail"},performance.now());
    const emission=reply as Reply|undefined;
    assert.ok(emission?.data,emission?.error);
    if(required.some(r=>r.key===tile.key))receipts.push({tile:emission.tile,kind:emission.kind,terrain:emission.data.terrain});
    const tr=frame.patchTransform(tile),yaw=tr.yawDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
    for(const layer of solidCandidateLayers){
      const g=emission.data[layer];
      if(!g)continue;
      const {positions:pos,indices}=g;
      assert.equal(indices.length%3,0);
      const hash=()=>createHash("sha256").update(Buffer.from(pos.buffer,pos.byteOffset,pos.byteLength)).update(Buffer.from(indices.buffer,indices.byteOffset,indices.byteLength)).digest("hex");
      solidGeometryHash.update(tile.key+"/"+layer+":"+hash());
      if(layer==="terrain"&&required.some(r=>r.key===tile.key))groundHashes[tile.key]=hash();
      const points:Array<P>=Array.from({length:pos.length/3},(_,i)=>[(tr.x+c*pos[i*3]+s*pos[i*3+2])*SCALE,
        -(tr.z-s*pos[i*3]+c*pos[i*3+2])*SCALE,pos[i*3+1]*SCALE-cliff.rim.position.elevation]);
      assert.ok(points.every(p=>p.every(Number.isFinite)));
      counts[layer]=(counts[layer]??0)+indices.length/3;
      for(let j=0;j<indices.length;j+=3){
        const p=points[indices[j]],q=points[indices[j+1]],r=points[indices[j+2]];
        assert.ok(p&&q&&r);
        const normalUp=cross(diff(q,p),diff(r,p))[2];
        clippedFacets.push({layer,key:tile.key,id:j/3,p,q,r});
        if(layer==="terrain" && normalUp>0) {
          // Probe all upward native ground underneath the endpoint aperture. It
          // is not an exemption: a local top cannot be hidden or overwritten.
          for(const w of intersect(p,q,r,[0,0,-1000],[0,0,1000]))apex=Math.max(apex,w.point[2]);
        }
        if(layer==="terrain" && j/3===90 && tile.key.endsWith("/1488013/736319/PATCH")) {
          const t=.00005, feet=lerp(route[0],route[1],t);
          const point=mapP(i=>.2*p[i]+.1*q[i]+.7*r[i]);
          const gap=diff(point,feet);
          fixedWitness={t,weights:[.2,.1,.7],point,feet,gap,minClearanceM:Math.min(R-Math.abs(gap[0]),R-Math.abs(gap[1]),gap[2],H-gap[2])};
        }
        for(let i=1;i<route.length;i++){
          const feasible=intersect(p,q,r,route[i-1],route[i]);
          if(!feasible.length)continue;
          const id=layer+"/"+i;
          const stats=groups.get(id)??{witnesses:0,maxEast:0,maxNorth:0,maxUp:0,maxGapUp:0,maxDistFromEndpointM:0,minT:1,maxT:0};
          groups.set(id,stats);
          const ownerKey=tile.key+"/"+layer, triangles=ownerStats.get(ownerKey)??new Set<number>();
          triangles.add(j/3); ownerStats.set(ownerKey,triangles);
          for(const w of feasible){
            stats.witnesses++;stats.maxEast=Math.max(stats.maxEast,Math.abs(w.point[0]));stats.maxNorth=Math.max(stats.maxNorth,Math.abs(w.point[1]));stats.maxUp=Math.max(stats.maxUp,Math.abs(w.point[2]));
            stats.maxGapUp=Math.max(stats.maxGapUp,w.gap[2]);stats.maxDistFromEndpointM=Math.max(stats.maxDistFromEndpointM,Math.hypot(...w.feet));stats.minT=Math.min(stats.minT,w.t);stats.maxT=Math.max(stats.maxT,w.t);
            if(!best.has(id)||w.minClearanceM>best.get(id)!.minClearanceM)
              best.set(id,{tile:tile.key,layer,triangle:j/3,leg:i,minClearanceM:w.minClearanceM,w,p,q,r,nativeNatural:emission.natural.replaced,normalUp});
          }
        }
      }
    }
  }
  assert.ok(eagleFlightTerrainReceiptsComplete(cliff,receipts));
  const rim=eagleRimSupportTiles(cliff);
  const support=inspectEmittedEagleRim(cliff,receipts.filter(r=>rim.some(x=>x.key===r.tile.key)));
  assert.ok(support.ok);
  console.log("NATIVE_COUNTS",JSON.stringify({counts,support,cliff}));
  console.log("NATIVE_HITS",JSON.stringify([...best.values()]));
  console.log("NATIVE_CONTACT_SUMMARY",JSON.stringify(Object.fromEntries(groups)));
  console.log("NATIVE_CONTACT_TRIANGLES",JSON.stringify(Object.fromEntries([...ownerStats].map(([id,indices])=>[id,[...indices]]))));
  assert.ok(fixedWitness);
  const rawVerticalFloatStepM=2**(Math.floor(Math.log2(Math.abs(cliff.rim.position.elevation/SCALE)))-23)*SCALE;
  assert.ok(fixedWitness.gap[2]>50*rawVerticalFloatStepM);
  assert.ok(Math.abs(fixedWitness.point[0])>.2 && Math.abs(fixedWitness.point[1])>.2);
  assert.ok(apex>0 && apex<.002);
  // Derive datum from measured real top plus one native Float32 height ULP,
  // not a chosen visual offset. Recertify the soles square at the new height.
  const datumM=apex+rawVerticalFloatStepM;
  const newRim={...cliff,rim:{...cliff.rim,position:{...cliff.rim.position,elevation:cliff.rim.position.elevation+datumM}}};
  const adjustedSupport=inspectEmittedEagleRim(newRim,receipts.filter(r=>rim.some(x=>x.key===r.tile.key)));
  assert.ok(adjustedSupport.ok);
  const shifted=route.map(([e,n,u])=>[e,n,u+datumM] as P);
  const adjustedHits=[], solidAtInitialFootprint=[];
  for(const {p,q,r,layer,key,id} of clippedFacets){
    // Starting outside any rendered solid volume can be proved conservatively:
    // no non-ground boundary of any altitude projects into the initial square.
    // With finite owner-bounded solids, the full sweep then cannot enter a
    // solid interior without a boundary intersection.
    if(layer!=="terrain"&&intersect(p,q,r,[0,0,-1000],[0,0,1000]).length)
      solidAtInitialFootprint.push({layer,key,id});
    for(let i=1;i<shifted.length;i++){
    const hits=intersect(p,q,r,shifted[i-1],shifted[i]);
    if(hits.length)adjustedHits.push({layer,key,id,leg:i,w:hits[0]});
    }
  }
  assert.deepEqual(solidAtInitialFootprint,[]);
  assert.deepEqual(adjustedHits,[]);
  console.log("NATIVE_CERT_HASHES",JSON.stringify({solidGeometryHash:solidGeometryHash.digest("hex"),groundHashes}));
  const signedGaps:Record<string,{minM:number;maxM:number;count:number}>={};
  for(const tier of ["hero","close"] as const)for(const pose of ["perch","launch"] as const){
    // Natural heading at exact resting/liftoff tick. A toe vertex is checked
    // against actual local support facets (not the declared authored scalar).
    const profile=highlandEagleModel(tier,pose), bearings=[cliff.openBearing,
      Math.atan2(-route[27][0],-route[27][1])], signed=[];
    for(const bearing of bearings)for(const [x,y,z] of profile.feet) {
      const east=-x*Math.cos(bearing)+z*Math.sin(bearing),north=z*Math.cos(bearing)+x*Math.sin(bearing);
      const p=[east,north,-.1] as P;
      // Instead of roundoff-tolerant planar rays, solve exact barycentrics
      // in the actual facet and then interpolate the terrain height.
      const heights=[];
      for(const f of clippedFacets) {
        if(f.layer!=="terrain"||!f.key.endsWith("/1488013/736319/PATCH"))continue;
        const {p:a,q:b,r:c}=f, e=diff(b,a),n=diff(c,a),d=diff(p,a),det=e[0]*n[1]-e[1]*n[0];
        if(det<=1e-10)continue;
        const u=(d[0]*n[1]-d[1]*n[0])/det,v=(e[0]*d[1]-e[1]*d[0])/det;
        if(u>=-1e-9&&v>=-1e-9&&1-u-v>=-1e-9)heights.push(a[2]+u*e[2]+v*n[2]);
      }
      assert.ok(heights.length);
      signed.push(datumM+y-Math.max(...heights));
    }
    signedGaps[tier+"/"+pose]={minM:Math.min(...signed),maxM:Math.max(...signed),count:signed.length};
    assert.ok(Math.min(...signed)>=0&&Math.max(...signed)<.002);
  }
  console.log("NATIVE_CONTACT_DATUM",JSON.stringify({fixedWitness,rawVerticalFloatStepM,apex,datumM,adjustedSupport,signedGaps,adjustedHits}));
  // Pin the measured contact pattern but do not claim the apron bounds every
  // scenery producer. Part of the footprint also extends outside the
  // certified 0.4 m support square. This is an evidence probe, not admission.
  assert.equal(required.length,9);
  assert.equal(apron.size,121);
  assert.deepEqual([...groups.keys()],["terrain/1","terrain/28"]);
  for(const contact of groups.values()){
    assert.ok(contact.maxDistFromEndpointM<.002);
    assert.ok(contact.maxUp<.002);
  }
});


// The actual index.html game's streamed tile, captured as a read-only browser
// diagnostic. Never used to provide, spawn, or replace game terrain.
test("Chromium representation: observed real support tile is conservative and sweep-clear",async()=>{
  const {atlasProof}=await import("../src/eagle-native-atlas.generated.ts");
  const fixture=JSON.parse(await readFile(process.env.ADVISOR_EAGLE_SUPPORT_RECEIPT ?? new URL("../eagle-webgl2/actual-native-support.json",import.meta.url),"utf8"));
  const decode=(s:string)=>Uint8Array.from(Buffer.from(s,"base64"));
  const positions=new Float32Array(decode(fixture.positions).buffer),indices=new Uint32Array(decode(fixture.indices).buffer),
    {supportEncoding:enc}=atlasProof, tile:Tile=fixture.tile;
  assert.ok(fixture.kind==="detail"&&fixture.natural.replaced&&fixture.natural.leaves===enc.leaves&&fixture.natural.samples===enc.samples);
  assert.equal(tile.key,atlasProof.supportTile);
  assert.equal(positions.length,enc.positions);assert.equal(indices.length,enc.indices);
  const copy=positions.slice(), observed=copy[enc.floatIndex], rawDelta=Math.abs(observed-enc.sourceValue);
  assert.ok(enc.floatIndex%3===2 && rawDelta<=enc.maxDeltaSource);
  copy[enc.floatIndex]=enc.sourceValue;
  const hash=createHash("sha256").update(new Uint8Array(copy.buffer)).update(new Uint8Array(indices.buffer)).digest("hex");
  assert.equal(hash,atlasProof.supportHash);
  const datum=atlasProof.datumM, adjusted={...cliff,rim:{...cliff.rim,position:{...cliff.rim.position,elevation:cliff.rim.position.elevation+datum}}};
  assert.ok(inspectEmittedEagleRim(adjusted,[{tile,terrain:{positions,indices}}]).ok);
  const frame=new LocalRenderFrame(cliff.rim.x,cliff.rim.z),tr=frame.patchTransform(tile),yaw=tr.yawDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  const p=(i:number):P=>[(tr.x+c*positions[i*3]+s*positions[i*3+2])*SCALE,
      -(tr.z-s*positions[i*3]+c*positions[i*3+2])*SCALE,positions[i*3+1]*SCALE-cliff.rim.position.elevation];
  const route=eagleRidgeLoop(cliff.openBearing).map(q=>[q.east,q.north,q.up+datum] as P);
  // 10 nanometre XY expansion > 65 times the entire allowed representation
  // interval (0.153 nm); vertical data and full indexed topology are exact.
  const xy=1e-8;
  assert.ok(xy>enc.maxDeltaSource*SCALE);
  for(let j=0;j<indices.length;j+=3)for(let i=1;i<route.length;i++)
    assert.deepEqual(intersect(p(indices[j]),p(indices[j+1]),p(indices[j+2]),route[i-1],route[i],xy),[]);
  console.log("CHROMIUM_RECEIPT",JSON.stringify({rawDeltaM:rawDelta*SCALE,permittedM:enc.maxDeltaSource*SCALE,
    testedExpansionM:xy,legs:route.length-1,normalizedHash:hash,otherBitsExact:true}));
});
