import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_SEED } from "../src/config.ts";
import type { Geometry, TileGeometry } from "../src/geometry.ts";
import { MEDIEVAL_POI_DRESSING_ART as ART } from "../src/medieval-poi-dressing-art.ts";
import { CANONICAL_METRES_PER_SOURCE_UNIT, wrapSourceX } from "../src/planet.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { POI_DRESSING_OWNER_CAP, planPoiThemedDressing, type PoiDressingInput,
  type PoiDressingKeepout, type PoiDressingSupport } from "../src/poi-themed-dressing.ts";
import { ROAD_SHOULDER_M, roadWidthM } from "../src/road-dimensions.ts";
import { appendCriticalSiteGeometry } from "../src/site-geometry.ts";
import { criticalSites, siteAccessRoads } from "../src/sites.ts";
import { finalSurfaceAt, finalSurfaceLocalSlopeAt, tileForPosition } from "../src/world-core.ts";

const empty=():Geometry=>({positions:new Float32Array(0),normals:new Float32Array(0),colors:new Uint8Array(0),indices:new Uint32Array(0)});

function fixture(kind:"ruin"|"critical-place"):PoiDressingInput{
  const site=criticalSites.find(s=>s.kind===kind&&(kind==="ruin"||s.archetype==="way-shrine"))!;
  const accessRoad=siteAccessRoads.find(r=>r.code===site.access.branchCode)!;
  const metric=sourceUnitsPerMetreAt(site.z),tile=tileForPosition(site.x,site.z);
  const owned:TileGeometry={terrain:empty(),structures:empty(),detail:empty(),nature:empty()};
  const exported=appendCriticalSiteGeometry(tile,owned);
  assert.deepEqual(exported.codes,[site.code],"use the real owner tile and actual emitted landmark");
  assert.ok(exported.details>0,"the existing loose decoration also contributes a keepout");
  const unit=CANONICAL_METRES_PER_SOURCE_UNIT,keepouts:PoiDressingKeepout[]=[];
  const tx=wrapSourceX(tile.minX+tile.size/2-site.x),tz=tile.minZ+tile.size/2-site.z;
  for(const [mesh,type] of [[owned.structures,"landmark"],[owned.detail,"detail"]] as const){
    // SiteBuilder.box emits five exactly ordered unindexed faces (30 single
    // vertices); this test decodes actual stock geometry, not custom slots.
    assert.equal(mesh.positions.length%90,0);
    for(let start=0;start<mesh.positions.length;start+=90){
      const x:number[]=[],y:number[]=[],z:number[]=[];
      for(let i=start;i<start+90;i+=3){
        x.push((mesh.positions[i]+tx)/metric.x); y.push(mesh.positions[i+1]*unit);z.push((mesh.positions[i+2]+tz)/metric.z);
      }
      keepouts.push({id:type+"/"+start/90,kind:type,x0:Math.min(...x),x1:Math.max(...x),
        y0:Math.min(...y),y1:Math.max(...y),z0:Math.min(...z),z1:Math.max(...z)});
    }
  }
  return {seed:WORLD_SEED,site,accessRoad,native:{siteCode:site.code,complete:true,keepouts},
    readSurface(x,z){return {...finalSurfaceAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)};}};
}
const ruin=fixture("ruin"),shrine=fixture("critical-place");
const all=[ruin,shrine];

function segmentDistance(x:number,z:number,ax:number,az:number,bx:number,bz:number){
 const dx=bx-ax,dz=bz-az,d2=dx*dx+dz*dz;
 const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/d2));
 return Math.hypot(x-ax-t*dx,z-az-t*dz);
}

test("existing ruin and shrine owner tiles get disjoint seeded themes clear of the real route, feet and native geometry",()=>{
 for(const input of all){
  const props=planPoiThemedDressing(input),staleOrder={...input,native:{...input.native,keepouts:[...input.native.keepouts].reverse()}};
  assert.deepEqual(planPoiThemedDressing(staleOrder),props,"owner witnesses can arrive in any order");
  const themed=input.site.kind==="ruin"?"ruined-structure":"used-shrine";
  const cap=input.site.kind==="ruin"?POI_DRESSING_OWNER_CAP.ruin:POI_DRESSING_OWNER_CAP.shrine;
  assert.ok(props.length>0&&props.length<=cap,input.site.code);
  assert.equal(new Set(props.map(p=>p.id)).size,props.length);
  const metric=sourceUnitsPerMetreAt(input.site.z);
  const toLocal=(x:number,z:number)=>[wrapSourceX(x-input.site.x)/metric.x,(z-input.site.z)/metric.z] as const;
  const path=input.accessRoad.centerline!.map(p=>toLocal(p.x,p.z));
  for(const prop of props){
   const a=ART[prop.model],[x,z]=toLocal(prop.x,prop.z),b=prop.boundsM;
   assert.equal(prop.owner,input.site.code);assert.equal(a.context,themed);assert.equal(a.anchor,"ground-foot");
   assert.equal(prop.supportId,input.site.code+"/PAD");assert.ok(prop.variant===0||prop.variant===1);
   const s=input.readSurface(prop.x,prop.z)!;
   assert.equal(s.reservedUse,input.site.code);assert.equal(s.water.kind,"none");
   assert.ok(prop.anchorYM<=s.groundHeight+.000001&&s.groundHeight-prop.anchorYM<=.034001);
   assert.ok(Math.abs(b.y0-prop.anchorYM)<.000001,"physical mesh foot contacts exact anchor");
   const gap=Math.min(...path.slice(1).map(([bx,bz],i)=>segmentDistance(x,z,...path[i],bx,bz)));
   assert.ok(gap>roadWidthM(input.accessRoad)/2+ROAD_SHOULDER_M+a.minPathBufferM+Math.hypot(...a.footprintM)/2);
   for(const q of input.native.keepouts){
    const xy=b.x0<q.x1+a.minLandmarkBufferM&&b.x1>q.x0-a.minLandmarkBufferM&&b.z0<q.z1+a.minLandmarkBufferM&&b.z1>q.z0-a.minLandmarkBufferM;
    assert.ok(!xy||b.y0>=q.y1+.1-.00002||b.y1<=q.y0-.1+.00002,"no intersection with installed landmark or existing detail");
   }
  }
 }
});

test("untrusted, incomplete, wet, steep or occupied inputs fail closed and cannot invent a seasonal layout",()=>{
 const produce=()=>planPoiThemedDressing(shrine);
 const original=produce(),winter=planPoiThemedDressing({...shrine,season:"winter"});
 assert.ok(original.length>0);
 assert.deepEqual(winter.map(p=>({...p,season:null,variant:p.variant^1})),original);
 assert.deepEqual(planPoiThemedDressing({...shrine,limit:1}),original.slice(0,1));
 assert.deepEqual(planPoiThemedDressing({...shrine,native:{...shrine.native,complete:false}}),[]);
 assert.deepEqual(planPoiThemedDressing({...shrine,native:{...shrine.native,siteCode:ruin.site.code}}),[]);
 assert.deepEqual(planPoiThemedDressing({...shrine,accessRoad:ruin.accessRoad}),[]);
 assert.deepEqual(planPoiThemedDressing({...shrine,site:{...shrine.site,archetype:"fallen-keep"}}),[]);
 assert.deepEqual(planPoiThemedDressing({...shrine,site:{...shrine.site,canonicalPosition:ruin.site.canonicalPosition}}),[]);
 assert.deepEqual(planPoiThemedDressing({...shrine,readSurface(){return undefined;}}),[]);
 for(const patch of [{slope:1},{reservedUse:"not-the-site"},{traversal:"road"}] as const)
  assert.deepEqual(planPoiThemedDressing({...shrine,readSurface:(x,z)=>({...shrine.readSurface(x,z)!,...patch})}),[]);
 assert.deepEqual(planPoiThemedDressing({...shrine,readSurface:(x,z)=>{
  const s=shrine.readSurface(x,z)!;return {...s,water:{...s.water,kind:"river"}};
 }}),[]);
 const landmark=shrine.native.keepouts.find(p=>p.kind==="landmark")!;
 assert.deepEqual(planPoiThemedDressing({...shrine,native:{...shrine.native,keepouts:[...shrine.native.keepouts,landmark]}}),[]);
});

test("offerings may rest on the real plinth's exposed side, but are never guessed without an installed surface",()=>{
 const boxes=shrine.native.keepouts,base=boxes.find(q=>q.kind==="landmark"&&Math.abs(q.x1-q.x0-3.1)<.002&&Math.abs(q.z1-q.z0-2.6)<.002)!;
 assert.ok(base,"actual site geometry emitted the primary plinth");
 assert.equal(planPoiThemedDressing(shrine).some(p=>ART[p.model].anchor!=="ground-foot"),false);
 const sides=[base.x0+(base.x1-base.x0)*.15,base.x1-(base.x1-base.x0)*.15],ends=[base.z0+(base.z1-base.z0)*.19,base.z1-(base.z1-base.z0)*.19];
 // Contact witnesses are near the emitted side of the stone slab, complete
 // before/after the exact main pedestal exclusion; no fictional pedestal.
 const supports=sides.flatMap((x,i)=>ends.map((z,j):PoiDressingSupport=>({
  kind:"existing-offering-surface",id:"exposed-plinth-side/"+i+"/"+j,obstacleId:base.id,x,z,y:base.y1,yaw:0,contact:base,
 })));
 const authored={...shrine,native:{...shrine.native,supports}};
 const result=planPoiThemedDressing(authored),offerings=result.filter(p=>ART[p.model].anchor==="existing-offering-surface");
 assert.ok(offerings.length>=1&&offerings.length<=2);
 for(const p of offerings){
  assert.ok(p.model==="offering-vessel"||p.model==="votive-incense-dish");
  assert.ok(supports.some(s=>s.id===p.supportId&&s.y===p.anchorYM));
  assert.equal(p.anchorYM,base.y1);
  assert.ok(Math.abs(p.boundsM.y0-base.y1)<.000001);
 }
 assert.ok(result.every(p=>p.model!=="hanging-lantern"));
 assert.deepEqual(planPoiThemedDressing({...authored,native:{...authored.native,
  supports:[{...supports[0],y:supports[0].y+.5}]} }),[]);
});
