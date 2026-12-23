import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {WORLD_SEED} from "../src/config.ts";
import type {Geometry,TileGeometry} from "../src/geometry.ts";
import {MEDIEVAL_POI_DRESSING_ART as ART,type MedievalPoiDressingKind} from "../src/medieval-poi-dressing-art.ts";
import {sourceUnitsPerMetreAt} from "../src/physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "../src/planet.ts";
import {planNativePoiDressing} from "../src/poi-dressing-native-adapter.ts";
import {ROAD_SHOULDER_M,roadWidthM} from "../src/road-dimensions.ts";
import {appendCriticalSiteGeometry} from "../src/site-geometry.ts";
import {criticalSites,siteAccessRoads} from "../src/sites.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition} from "../src/world-core.ts";

const empty=():Geometry=>({positions:new Float32Array(0),normals:new Float32Array(0),colors:new Uint8Array(0),indices:new Uint32Array(0)});
function fixture(key:string){
 const site=criticalSites.find(x=>x.code===WORLD_SEED+"/v4/CONT/0/"+key);assert(site);
 const tile=tileForPosition(site.x,site.z),accessRoad=siteAccessRoads.find(x=>x.code===site.access.branchCode);assert(accessRoad);
 const mesh:TileGeometry={structures:empty(),detail:empty(),nature:empty(),terrain:empty()};
 assert.deepEqual(appendCriticalSiteGeometry(tile,mesh).codes,[site.code]);
 const rows=mesh.poiDressing;assert(rows);
 return {site,tile,accessRoad,mesh,rows};
}
const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0,16);
function distance(x:number,z:number,a:readonly [number,number],b:readonly [number,number]){
 const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz,t=d?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/d)):0;
 return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}

test("new genuine fallen-keep and stone-circle owners have distinct bounded art beyond the two unchanged launches",()=>{
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 assert.equal(hash(fixture("COUNTRY/0/SITE/0").rows),"06420d7f7767ba60","deployed Aldermarch Oldwatch receipt bytes stay identical");
 assert.equal(hash(fixture("COUNTRY/1/SITE/1").rows),"75d574082985d162","deployed Briarhold Pilgrim Ring receipt bytes stay identical");
 for(const [key,name,kind,expected] of [
  ["COUNTRY/1/SITE/0","Briarhold Fallen Keep","fallen-keep",["keep-broken-parapet","keep-split-gate-jamb"]],
  ["COUNTRY/0/SITE/1","Aldermarch Beacon Stones","stone-circle",["circle-low-kerbstones","circle-split-standing-stone"]],
  ["COUNTRY/3/SITE/0","Oakward Ashen Court","fallen-keep",["keep-broken-parapet","keep-split-gate-jamb"]],
  ["COUNTRY/2/SITE/1","Greyvale Oathstone","stone-circle",["circle-low-kerbstones","circle-split-standing-stone"]],
 ] as const){
  const {site,tile,accessRoad,mesh,rows}=fixture(key),actual=fixture(key);
  assert.equal(site.name,name);assert.equal(site.archetype,kind);assert.equal(rows.length,4);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  assert.deepEqual([...new Set(rows.map(r=>r.model))].sort(),[...expected].sort());
  assert.deepEqual(actual.rows,rows);
  const u=sourceUnitsPerMetreAt(site.z),local=(x:number,z:number)=>[wrapSourceX(x-site.x)/u.x,(z-site.z)/u.z] as const;
  const path=accessRoad.centerline!.map(p=>local(p.x,p.z));
  const input={seed:WORLD_SEED,site,accessRoad,tile,
   structures:{mesh:mesh.structures,start:0,count:mesh.structures.indices.length},
   detail:{mesh:mesh.detail,start:0,count:mesh.detail.indices.length},
   readSurface:(x:number,z:number)=>({...finalSurfaceAt(x,z),slope:finalSurfaceLocalSlopeAt(x,z)})};
  assert.deepEqual(planNativePoiDressing(input),rows);
  const season=planNativePoiDressing({...input,season:"winter"});
  assert.deepEqual(season.map(r=>({...r,variant:r.variant^1})),rows);
  const swapped={...site,archetype:kind==="stone-circle"?"way-shrine" as const:"old-watch" as const};
  assert.deepEqual(planNativePoiDressing({...input,site:swapped}),[]);
  assert.deepEqual(planNativePoiDressing({...input,readSurface:()=>undefined}),[]);
  assert.deepEqual(planNativePoiDressing({...input,structures:{...input.structures,count:0}}),[]);
  for(const r of rows){
   const art=ART[r.model],[w,d]=art.footprintM,[x,z]=local(r.x,r.z),c=Math.cos(r.yaw),s=Math.sin(r.yaw);
   assert(r.owner===site.code&&art.anchor==="ground-foot");
   const pad=Math.hypot(Math.max(0,Math.abs(-x*c+z*s)-w/2),Math.max(0,Math.abs(-x*s-z*c)-d/2));
   assert(pad>=(kind==="stone-circle"?5.8:2.3));
   const routeGap=Math.min(...path.slice(1).map((p,i)=>distance(x,z,path[i],p)));
   assert(routeGap>roadWidthM(accessRoad)/2+ROAD_SHOULDER_M+art.minPathBufferM+Math.hypot(w,d)/2);
   const ys=[];
   for(const p of [-w/2,0,w/2])for(const q of [-d/2,0,d/2]){
    const ground=finalSurfaceAt(site.x+(x+p*c+q*s)*u.x,site.z+(z-p*s+q*c)*u.z);
    assert(ground.walkable&&ground.water.kind==="none"&&ground.reservedUse===site.code);
    ys.push(ground.groundHeight);
   }
   assert(Math.abs(r.y-art.heightM/2-Math.min(...ys))<1e-8);
   // Exact prior stock mesh extents; no overlaps with boxes or loose rubble.
   for(const g of [mesh.structures,mesh.detail])for(let j=0;j<g.positions.length;j+=90){
    const b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for(let i=j;i<j+90;i+=3){
     const [X,Z]=local(tile.minX+tile.size/2+g.positions[i],tile.minZ+tile.size/2+g.positions[i+2]),Y=g.positions[i+1]*M;
     const values=[X,Y,Z];
     for(let k=0;k<3;k++){b[k]=Math.min(b[k],values[k]);b[k+3]=Math.max(b[k+3],values[k]);}
    }
    const hx=(Math.abs(c)*w+Math.abs(s)*d)/2,hz=(Math.abs(s)*w+Math.abs(c)*d)/2;
    assert(x+hx<=b[0]||x-hx>=b[3]||z+hz<=b[2]||z-hz>=b[5]||r.y+art.heightM/2<=b[1]||r.y-art.heightM/2>=b[4]);
   }
  }
 }
});
test("four new atlas mesh types and their variants fit the shared renderer budget",()=>{
 for(const kind of ["keep-broken-parapet","keep-split-gate-jamb","circle-low-kerbstones","circle-split-standing-stone"] as const satisfies readonly MedievalPoiDressingKind[]){
  const variants=[0,1].map(variant=>themedArtGeometry({family:"poi",kind,variant}));
  for(const art of variants){
   assert(art&&art.triangles>0&&art.triangles<=240);
   assert.equal(art.uvs.length,art.positions.length*2/3);
   assert(art.uvs.every(Number.isFinite)&&art.normals.every(Number.isFinite)&&art.positions.every(p=>Math.abs(p)<=.50001));
  }
  assert.notDeepEqual(variants[0]?.positions,variants[1]?.positions);
 }
});

test("keep parapet v1 is staggered and broken on top within its original support and render budget",()=>{
 const kind="keep-broken-parapet";
 const art=themedArtGeometry({family:"poi",kind,variant:1});assert(art);
 assert(art.triangles<=160);
 assert.deepEqual(art.sizeM,[.93,.33,.51]);
 const bounds=[0,1,2].map(axis=>{
  const coords=art.positions.filter((_,i)=>i%3===axis);
  return [Math.min(...coords),Math.max(...coords)];
 });
 assert.deepEqual(bounds,[[-.4653505021348208,.45969893434602543],[-.5,.399],[-.3826314680379489,.3993584015267143]]);
 assert(art.uvs.filter((_,i)=>i%2===0).every(u=>u>=2/3&&u<=1),"still uses the existing stone atlas band");

 // Trace x/y silhouette against triangles on each longitudinal wall face.
 // The two narrow lower seams must stagger, while both faces have a visibly
 // open top break above them and different-height standing ends.
 function faceAt(x:number,y:number,sign:1|-1){
  let found=false;
  for(let i=0;i<art!.positions.length;i+=9){
   const p=art!.positions;
   if(sign*art!.normals[i+2]<.95||![2,5,8].every(j=>sign*p[i+j]>.22))continue;
   const cross=[0,3,6].map(j=>{
    const k=(j+3)%9;
    return (p[i+k]-p[i+j])*(y-p[i+j+1])-(p[i+k+1]-p[i+j+1])*(x-p[i+j]);
   });
   if(cross.every(c=>c>=-1e-9)||cross.every(c=>c<=1e-9))found=true;
  }
  return found;
 }
 for(const side of [-1,1] as const){
  assert(faceAt(-.27,.29,side)&&faceAt(.25,.145,side));
  assert(!faceAt(.25,.26,side),"broken right crest must stay lower");
  assert(!faceAt(.02,.132,side)&&faceAt(.02,-.09,side),"open notch closes into bonded masonry underneath");
  assert(!faceAt(.071,-.32,side)&&faceAt(.071,-.10,side),"upper course spans lower joint");
  assert(faceAt(-.148,-.32,side)&&!faceAt(-.148,-.10,side),"lower course spans upper joint");
 }
 for(const [key,variant,baseline] of [
  [kind,0,"ab95664367d990e7"],["keep-split-gate-jamb",0,"7e41ee5fedcecf00"],
  ["keep-split-gate-jamb",1,"510e6bfa83d314d0"],["circle-low-kerbstones",0,"53372ea1b91d99a1"],
  ["circle-low-kerbstones",1,"381b322b87d23582"],["circle-split-standing-stone",0,"88f0ed2acf7f1644"],
  ["circle-split-standing-stone",1,"e9b81cae183b94f7"],
 ] as const)assert.equal(hash(themedArtGeometry({family:"poi",kind:key,variant})),baseline);
 assert.equal(hash(fixture("COUNTRY/3/SITE/0").rows),"1ff99f02e1ab295f","Ashen Court receipt identity, art keys and pose unchanged");
 assert.equal(hash(fixture("COUNTRY/1/SITE/0").rows),"712590a135db4728","Briarhold receipt identity, art keys and pose unchanged");
});
