import assert from "node:assert/strict";
import test from "node:test";
import type {Geometry} from "../src/geometry-core.ts";
import type {WallRect} from "../src/residence-window-plan.ts";
import {residenceFrontFacadeCoverage,uncoveredResidenceFrontSkin} from "../src/residence-facade-skin.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
import {residenceFacadeWallOwnership} from "../src/residence-interior-source.ts";
import {WORLD_SURFACE} from "../src/world-metal.ts";
const seed="ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const {featuresFor,finalSurfaceAt}=await import("../src/world.ts");
const {inspectionTile}=await import("../src/inspection-view.ts");
const {buildTile,buildPropForTest}=await import("../src/geometry.ts");
const {buildResidenceEntryPlan}=await import("../src/residence-entry-plan.ts");
const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
const {LocalRenderFrame}=await import("../src/render-frame.ts");
const {CANONICAL_METRES_PER_SOURCE_UNIT:M}=await import("../src/planet.ts");
const overlap=(a:WallRect,b:WallRect)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top,b.top)-Math.max(a.bottom,b.bottom));
const area=(q:WallRect)=>(q.right-q.left)*(q.top-q.bottom);
type Point=readonly[number,number,number];
const round=(n:number)=>Math.round(n*100000)/100000;
function planeRects(g:Geometry,local:(p:Point)=>Point,axis:0|2,plane:number,tag?:number):WallRect[]{
 const result:WallRect[]=[];
 for(let i=0;i+5<g.indices.length;i+=6){
   const ids=Array.from(g.indices.slice(i,i+6));
   if(tag!==undefined&&!ids.every(k=>g.colors[4*k+3]===tag))continue;
   const p=ids.map(k=>local([g.positions[k*3],g.positions[k*3+1],g.positions[k*3+2]]));
   if(!p.every(r=>Math.abs(r[axis]-plane)<1e-4))continue;
   const t=axis===0?2:0, left=round(Math.min(...p.map(r=>r[t]))),right=round(Math.max(...p.map(r=>r[t]))),
     bottom=round(Math.min(...p.map(r=>r[1]))),top=round(Math.max(...p.map(r=>r[1])));
   if(right-left>1e-5&&top-bottom>1e-5)result.push({left,right,bottom,top});
 }
 return result;
}
const pairOverlap=(rs:readonly WallRect[])=>rs.reduce((sum,a,i)=>sum+rs.slice(i+1).reduce((s,b)=>s+overlap(a,b),0),0);
const sites=[
 {name:"Ironley House",x:-48946.87182514745,z:11613.9552240047,windowed:true},
 {name:"Valefield House",x:-49732.28268025114,z:11624.458334327739,windowed:false},
 {name:"Fordhand House",x:-44894.77740784842,z:15107.964483363063,windowed:false},
] as const;
for(const site of sites)test("native "+site.name+" facade has sole ownership of the front slab skin",t=>{
 const tile=inspectionTile(site.x,site.z)!;
 const f=featuresFor(tile).find(x=>x.kind==="residence"&&x.name===site.name&&Math.hypot(x.x-site.x,x.z-site.z)<1e-6);assert(f&&f.house&&f.yawRad!==undefined);
 const native=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const source=native.residenceInteriorSources?.find(s=>s.interiorId===f.code);
 assert(source?.closedLeafDetailRange);assert.equal(!!source.hasWindowOpenings,site.windowed);
 const seam=(inward:number)=>finalSurfaceAt(source.entranceX-inward*source.sinYaw*source.unitsPerMetreX,
   source.entranceZ-inward*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const outsideY=seam(-.2),insideY=seam(.2);
 const plan=buildResidenceEntryPlan(seed,source);assert(plan);
 const packet=buildResidenceTileShell(tile,seed,source,{outsideY,insideY},{groundFloorRenderLiftM:.035});assert(packet,JSON.stringify({outsideY,insideY}));
 const coverage=residenceFrontFacadeCoverage(source,packet.floor.floorY);assert(coverage);
 assert.equal(residenceFrontFacadeCoverage({...source,entranceX:source.entranceX+.01*source.unitsPerMetreX},packet.floor.floorY),undefined,"off-plane threshold leaves stock skin intact");
 assert.equal(residenceFrontFacadeCoverage({...source,closedLeafDetailRange:undefined},packet.floor.floorY),undefined,"missing native leaf receipt leaves stock skin intact");
 const {shell,placement}=packet;const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 const project=(x:number,z:number,y:number)=>{const p=placement.toWorld(x,z,y);return frame.sourceToRender(p.x,p.z,p.y);};
 const raw=buildResidenceShellMesh(shell,project,.035,residenceFacadeWallOwnership(source),packet.livedIn,{floor:plan.floor.material,wall:plan.wallFinish});assert(raw);
 const toLocal=([x,y,z]:Point):Point=>{const pos=frame.renderToSource(x,z),p=placement.fromWorld({...pos,y:y*M});return [p.acrossM,p.aboveFloorM,p.inwardM];};
 const geometry=buildPropForTest(f,2),c=source.cosYaw,s=source.sinYaw,dy=source.centreY-packet.floor.floorY;
 const facadeLocal=([x,y,z]:Point):Point=>[c*x-s*z,y+dy,source.halfDepthM-s*x-c*z];
 const front=planeRects(geometry.structures,facadeLocal,2,0,WORLD_SURFACE.plaster);
 // Every claimed facade coverage rectangle is actual generated exterior geometry.
 for(const band of coverage)assert(front.some(a=>Math.abs(a.left-band.left)<1e-4&&Math.abs(a.right-band.right)<1e-4&&Math.abs(a.bottom-band.bottom)<1e-4&&Math.abs(a.top-band.top)<1e-4),JSON.stringify({band,front}));
 const bounds=[...shell.floors.flatMap(floor=>floor.panels.filter(p=>p[1]===0).map(p=>({left:p[0],right:p[2],bottom:floor.yM-shell.slabThicknessM,top:floor.yM+(floor.level===0?.035:0)}))),
   ...shell.ceiling.panels.filter(p=>p[1]===0).map(p=>({left:p[0],right:p[2],bottom:shell.ceiling.yM,top:shell.ceiling.yM+shell.slabThicknessM}))];
 const slabRects=(g:Geometry)=>planeRects(g,toLocal,2,0).filter(r=>bounds.some(b=>r.left>=b.left-1e-4&&r.right<=b.right+1e-4&&r.bottom>=b.bottom-1e-4&&r.top<=b.top+1e-4));
 const prior=slabRects(raw.geometry),next=slabRects(packet.mesh.geometry);
 const shared=(rs:readonly WallRect[])=>rs.reduce((sum,r)=>sum+coverage.reduce((a,b)=>a+overlap(r,b),0),0);
 assert(shared(prior)>.1,JSON.stringify({prior,coverage}));
 assert(shared(next)<1e-4,JSON.stringify({next,coverage,shared:shared(next)}));
 const exposed=bounds.flatMap(b=>uncoveredResidenceFrontSkin(b,coverage));
 assert(Math.abs(next.reduce((n,r)=>n+area(r),0)-exposed.reduce((n,r)=>n+area(r),0))<1e-3);
 assert(exposed.some(r=>r.bottom<coverage[0].bottom&&r.top<=coverage[0].bottom+1e-8),"exposed foundation preserved");
 assert(exposed.some(r=>r.left<=-source.openingWidthM*.5+1e-6&&r.right>=source.openingWidthM*.5-1e-6&&r.top>=.035-1e-6),"door threshold skin preserved");
 const triangles=(mesh:typeof raw,ranges:readonly (readonly[number,number])[])=>ranges.flatMap(([a,b])=>Array.from(mesh.geometry.indices.slice(a,b)).flatMap(k=>Array.from(mesh.geometry.positions.slice(3*k,3*k+3))));
 assert.deepEqual(triangles(raw,raw.supports),triangles(packet.mesh,packet.mesh.supports));
 assert.deepEqual(triangles(raw,raw.roomLeaves.map(r=>[r.start,r.end] as const)),triangles(packet.mesh,packet.mesh.roomLeaves.map(r=>[r.start,r.end] as const)));
 assert(packet.mesh.geometry.indices.length<=raw.geometry.indices.length+12,"bounded maximum four extra triangles");
 const far=buildPropForTest(f,32);
 assert.equal(far.structures.indices.length,60,"stock cheap wall and roof unchanged");
 assert.equal(geometry.detail.colors.filter((_,i)=>i%4===3&&geometry.detail.colors[i]===WORLD_SURFACE.doorWood).length,30,"closed native door geometry unchanged");
 if(!site.windowed){
   const all=[front,planeRects(geometry.structures,facadeLocal,2,source.halfDepthM*2,WORLD_SURFACE.plaster),
     planeRects(geometry.structures,facadeLocal,0,-source.halfWidthM,WORLD_SURFACE.plaster),
     planeRects(geometry.structures,facadeLocal,0,source.halfWidthM,WORLD_SURFACE.plaster)];
   assert(all.every(rs=>pairOverlap(rs)<1e-4),JSON.stringify(all.map(pairOverlap)));
 }
 t.diagnostic(JSON.stringify({site:site.name,seed,code:f.code,tile:tile.key,width:source.halfWidthM*2,depth:source.halfDepthM*2,wallH:source.authoredWallHeightM,dy,
  priorSlabOverlapM2:shared(prior),remainingSlabOverlapM2:shared(next),exposedSkinM2:next.reduce((n,r)=>n+area(r),0),triangles:[raw.geometry.indices.length/3,packet.mesh.geometry.indices.length/3],supports:packet.mesh.supports.length,front,prior,next}));
});
