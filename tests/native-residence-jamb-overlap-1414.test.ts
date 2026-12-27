import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {WORLD_SEED,featuresFor} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {buildTile,buildPropForTest} from "../src/geometry.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";
import type {Geometry} from "../src/geometry-core.ts";
import {LocalRenderFrame,convertTileGeometryToEnu} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M} from "../src/planet.ts";
import {captureInspectionTileSource} from "../src/inspection-detail-cache.ts";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {rebuildNaturalSurface} from "../src/natural-surface-mesh.ts";
const fixtures={
 "ADVISOR-0126-ALDERWICK":[{name:"Millhand House",x:-48950.319009474035,z:11607.001667196415,suffix:"/RESIDENCE/22",windowed:true},{name:"Valefield House",x:-49732.28268025114,z:11624.458334327739,suffix:"/RESIDENCE/1456",windowed:false}],
 "ADVISOR-0126-KERRAN":[{name:"Millwell House",x:-30818.430299504722,z:14953.6824095376,suffix:"/RESIDENCE/1",windowed:true}],
};
// Actual unchanged layer digests measured on canonical 8f04055e, whose
// geometry.ts blob is byte-identical to the 2df386a source base.
const stock={
 "Millhand House":{tri:242,delta:4,detail:"fe204bfc85a14f94a471a6c8cfc7167a17c1ed88e3e42abea02a177d61bcf693",close:"f1f1a1d9c2c5c940a398bc5c7bfb186c3f292c49556e4b4d92647327771d603b",glass:"b39e18002b39fb3d996c862920efbbc62e9437ec150be79830408e7bdf2e5bfa",far:"3d947af2d7671fe148df18605e16238881141b7b798a667dc0b844786602e2f9"},
 "Millwell House":{tri:242,delta:4,detail:"278ccd837a0d81b00f2a92de1fa3a7889d73be5182c6ffa352cf9b5c3f928f7d",close:"f5952e3b4b9b635143e8d00bf7f91b97277fd4903a1f97e9a652519ed4fd100f",glass:"befcc19ebc44a706d5f798cb3c08db200735c3e62abf758485ea06690cd53920",far:"2e6caf7f34639805d752fd74dd4672f35bb9f735abd778acbae241ec92084562"},
 "Valefield House":{tri:102,delta:12,detail:"c35503b5bad01e5a8ea0a21f55ded3e01b13a6ebaac6f90342a24921cf5b3603",close:"0327ba387326a501a706405071e4d8c818b3346f64784440c86f82998e22a5b5",glass:"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",far:"016d369c4569b4ea93da1658afa122583d732fbe2cf69f56de7b9a7759475bc1"},
};
function hash(g:Geometry){const h=createHash("sha256");for(const k of ["positions","normals","colors","indices"] as const)h.update(Buffer.from(g[k].buffer,g[k].byteOffset,g[k].byteLength));return h.digest("hex");}
type Point=readonly[number,number,number];
type Rect={d0:number;d1:number;y0:number;y1:number};
const shared=(a:Rect,b:Rect)=>Math.max(0,Math.min(a.d1,b.d1)-Math.max(a.d0,b.d0))*Math.max(0,Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0));
const overlap=(a:readonly Rect[],b:readonly Rect[])=>a.reduce((n,r)=>n+b.reduce((s,q)=>s+shared(r,q),0),0);
for(const f0 of fixtures[WORLD_SEED as keyof typeof fixtures])test(`actual ${f0.name} native aperture gives wooden jamb sole covered reveal and preserves physical contact`,t=>{
 const tile=inspectionTile(f0.x,f0.z)!;
 const f=featuresFor(tile,true).find(q=>q.kind==="residence"&&q.name===f0.name&&q.code.endsWith(f0.suffix));assert(f);
 const empty:Geometry={positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()};
 const n=rebuildNaturalSurface(tile,empty),native=buildTile(tile,{skipBaseTerrain:n.replaced,includeResidenceInteriorSources:true});if(n.replaced)native.terrain=n.geometry;
 const s=native.residenceInteriorSources?.find(v=>v.interiorId===f.code);assert(s?.closedLeafDetailRange&&s.authoredStoreys===1);assert.equal(!!s.hasWindowOpenings,f0.windowed);
 const g=buildPropForTest(f,2),far=buildPropForTest(f,32),c=s.cosYaw,sn=s.sinYaw,half=s.openingWidthM*.5,h=s.openingHeightM;
 const local=([x,y,z]:Point):Point=>[c*x-sn*z,y,s.halfDepthM-sn*x-c*z];
 const rectangles=(geom:Geometry,plane:number,tag:number)=>{
  const found:Rect[]=[];
  for(let i=0;i+5<geom.indices.length;i+=6){
   const ks=Array.from(geom.indices.slice(i,i+6));if(!ks.every(k=>geom.colors[k*4+3]===tag))continue;
   const p=ks.map(k=>local([geom.positions[k*3],geom.positions[k*3+1],geom.positions[k*3+2]]));
   if(!p.every(r=>Math.abs(r[0]-plane)<1e-4))continue;
   const d0=Math.min(...p.map(r=>r[2])),d1=Math.max(...p.map(r=>r[2])),y0=Math.min(...p.map(r=>r[1])),y1=Math.max(...p.map(r=>r[1]));
   if(d1-d0>1e-4&&y1-y0>1e-4&&d1<.5&&d0>-.1)found.push({d0,d1,y0,y1});
  }return found;
 };
 const rows=[];
 for(const sign of [-1,1]){
  const plaster=rectangles(g.structures,sign*half,WORLD_SURFACE.plaster),wood=rectangles(g.detail,sign*half,WORLD_SURFACE.wood);
  assert.equal(wood.length,1);assert(Math.abs(wood[0].d1-.0275)<1e-4&&Math.abs(wood[0].d0+.0575)<1e-4&&Math.abs(wood[0].y1-(h+.07))<1e-4);
  assert(overlap(plaster,wood)<1e-5,JSON.stringify({plaster,wood}));
  const area={d0:0,d1:.3,y0:-.05,y1:h};
  assert(Math.abs(overlap(plaster,[area])+overlap(wood,[area])-.3*(h+.05))<1e-4,"sole ownership of entire original aperture reveal including bottom sliver");
  // Wood owns the original 27.5mm overlap, plaster still owns every sample
  // behind it and below it. No hidden face removal may become a hole.
  for(const yy of [-.025,.01,h*.5,h-.02])for(const dd of [.01,.04,.15,.29]){
   const hits=[...plaster,...wood].filter(r=>dd>r.d0&&dd<r.d1&&yy>r.y0&&yy<r.y1);assert.equal(hits.length,1,JSON.stringify({dd,yy,hits}));
  }
  rows.push({side:sign,coveredM2:overlap(wood,[area]),remainingPlasterM2:overlap(plaster,[area]),overlapM2:overlap(plaster,wood)});
 }
 assert.equal(s.closedLeafDetailRange[1]-s.closedLeafDetailRange[0],30,"native leaf range unchanged");
 assert.equal(g.detail.colors.filter((_,i)=>i%4===3&&g.detail.colors[i]===WORLD_SURFACE.doorWood).length,30);
 assert.equal(g.residenceGlass.indices.length>0,f0.windowed);assert.equal(far.structures.indices.length,60,"far stock geometry unchanged");
 const original=stock[f0.name as keyof typeof stock];
 assert.equal(g.structures.indices.length/3,original.tri+original.delta,"only bounded split triangles");
 assert.deepEqual([hash(g.detail),hash(g.closeDetail),hash(g.residenceGlass),hash(far.structures)],[original.detail,original.close,original.glass,original.far],"exact unaffected leaf, wooden trim, windows and far stock buffers");
 // Real native tile positions and contact index, not a mock reveal collider.
 // The doorway's detail layer (wood and closed leaf) shares native physics.
 convertTileGeometryToEnu(tile,native);
 const cap=captureInspectionTileSource(n.replaced?n.surfaceVertices:native.terrain.positions.length/3,native);assert(cap);
 const idx=buildInspectionNativeIndex(...cap.layerArgs);assert(idx);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const world=(a:number,d:number,y:number)=>{const q=frame.sourceToRender(s.entranceX+(a*c-d*sn)*s.unitsPerMetreX,s.entranceZ+(-a*sn-d*c)*s.unitsPerMetreZ,s.centreY+y);return {x:q.x*M,y:q.y*M,z:q.z*M};};
 const ray={...INSPECTION_BODY,radiusM:.01,heightM:.02};
 const collide=(open:boolean)=>inspectionCollision({supports:(x,z)=>idx.support(x,z),solids:b=>idx.obstacles(b)?.filter(q=>!open||q.residenceLeafId!==s.interiorId)});
 for(const sign of [-1,1])for(const d of [.013,.15,.29])assert.equal(collide(true).clear(world(sign*(half-.06),d,1),world(sign*(half+.06),d,1),ray),false,"actual retained wall/wood collision");
 assert.equal(collide(false).clear(world(0,.15,1),world(0,.48,1),ray),false,"actual closed native leaf blocks");
 assert.equal(collide(true).clear(world(0,.15,1),world(0,.48,1),ray),true,"same doorway free only after actual leaf range excluded");
 t.diagnostic(JSON.stringify({seed:WORLD_SEED,home:f.code,tile:tile.key,rows,structureTris:g.structures.indices.length/3,detailTris:g.detail.indices.length/3,glassTris:g.residenceGlass.indices.length/3,actualContactSamples:8}));
});
