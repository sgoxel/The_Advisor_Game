import test from "node:test";
import assert from "node:assert/strict";
import {buildInspectionNativeIndex} from "../src/inspection-native-index.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {buildResidenceEntryFloor} from "../src/residence-entry-floor.ts";
import {buildResidenceEntryPlan} from "../src/residence-entry-plan.ts";
import {placeResidenceEntry,type ResidenceEntryWorldPoint} from "../src/residence-entry-placement.ts";
import {residenceInteriorSource} from "../src/residence-interior-source.ts";

const seed="ADVISOR-0126-KERRAN";
const source=residenceInteriorSource({
  kind:"residence",code:"Millwell",x:-30818.430299504722,z:14953.6824095376,
  y:22.172753280550335,yawRad:-1.9883954415055953,widthM:6,depthM:9,house:{wallHeightM:3},
  entranceX:-30818.717943948617,entranceZ:14953.562893101353,
},8)!;
const insideY=22.17275172153711;
const seam={outsideY:insideY,insideY};
const plan=buildResidenceEntryPlan(seed,source)!;
const placement=placeResidenceEntry(seed,source,plan,insideY)!;
const project=(p:ResidenceEntryWorldPoint)=>{
  const w=placement.fromWorld(p);
  return {x:w.acrossM,y:p.y,z:w.inwardM};
};
test("prepared slab is deterministic and bounded by the true doorway plane and inner walls",()=>{
  const a=buildResidenceEntryFloor(seed,source,seam,project);
  assert.ok(a);
  assert.deepEqual(a,buildResidenceEntryFloor(seed,source,seam,project));
  assert.equal(a.portalKey,plan.portalKey);
  assert.equal(a.material,plan.floor.material);
  assert.equal(a.floorY,insideY);
  assert.equal(a.positions.length,12);
  assert.equal(a.indices.length,6);
  for(let i=0;i<4;i++){
    const x=a.positions[3*i],y=a.positions[3*i+1],z=a.positions[3*i+2];
    assert.ok(Math.abs(Math.abs(x)-plan.floor.halfWidthM)<1e-6);
    assert.ok(Math.abs(y-insideY)<1e-6);
    assert.ok(Math.abs(z-(i<2?0:plan.floor.depthM))<1e-6);
  }
});
test("upward winding for both orientations, native inside support and no floor past the envelope",()=>{
  for(const flip of [1,-1]){
    const a=buildResidenceEntryFloor(seed,source,seam,p=>({...project(p),z:flip*project(p).z}));
    assert.ok(a);
    for(let k=0;k<a.indices.length;k+=3){
      const [u,v,w]=Array.from(a.indices.slice(k,k+3),i=>i*3),p=a.positions;
      assert.ok((p[v]-p[u])*(p[w+2]-p[u+2])-(p[v+2]-p[u+2])*(p[w]-p[u])<0);
    }
    const idx=buildInspectionNativeIndex(a,a.topVertexCount,[],1);
    assert.ok(idx);
    const world=inspectionCollision({supports:idx.support,solids:idx.obstacles});
    assert.ok(world.ground(0,flip*.6,INSPECTION_BODY.radiusM)?.walkable);
    assert.ok(world.ground(0,flip*(plan.floor.depthM-.4),INSPECTION_BODY.radiusM)?.walkable);
    assert.equal(idx.support(0,flip*-.01),undefined);
    assert.equal(idx.support(plan.floor.halfWidthM+.01,flip*.6),undefined);
    assert.equal(idx.support(0,flip*(plan.floor.depthM+.01)),undefined);
  }
});
test("invalid support, discontinuous threshold and collapsed projections fail closed",()=>{
  assert.equal(buildResidenceEntryFloor(seed,source,{...seam,outsideY:NaN},project),undefined);
  assert.equal(buildResidenceEntryFloor(seed,source,{...seam,outsideY:insideY+.02},project),undefined);
  assert.equal(buildResidenceEntryFloor(seed,source,seam,()=>({x:0,y:0,z:0})),undefined);
  assert.equal(buildResidenceEntryFloor(seed,{...source,halfWidthM:64},seam,project),undefined);
});

test("residence shell and doorway seam use the same owner tile frame across camera rebases",async()=>{
  const [{buildResidenceTileShell},{LocalRenderFrame},{CANONICAL_METRES_PER_SOURCE_UNIT},{tileForPosition}]=await Promise.all([
    import("../src/residence-tile-shell.ts"),import("../src/render-frame.ts"),import("../src/planet.ts"),import("../src/world.ts"),
  ]);
  const tile=tileForPosition(source.centreX,source.centreZ,15);
  const packet=buildResidenceTileShell(tile,seed,source,seam);
  assert.ok(packet);
  assert.equal(packet.tileKey,tile.key);
  assert.equal(packet.portalKey,plan.portalKey);
  const point=packet.placement.toWorld(-plan.floor.halfWidthM,0);
  const viewer=new LocalRenderFrame(source.centreX,source.centreZ);
  const before=Array.from(packet.mesh.geometry.positions);
  for(const [dx,dz] of [[0,0],[16,-12],[-24,20]]){
    viewer.rebase(source.centreX+dx,source.centreZ+dz);
    const t=viewer.patchTransform(tile),p=viewer.sourceToRender(point.x,point.z,point.y);
    const yaw=t.yawDegrees*Math.PI/180;
    const [x,y,z]=packet.floor.positions;
    const xWorld=t.x+x*Math.cos(yaw)+z*Math.sin(yaw);
    const zWorld=t.z-x*Math.sin(yaw)+z*Math.cos(yaw);
    assert.ok(Math.hypot(p.x-xWorld,p.y-y,p.z-zWorld)*CANONICAL_METRES_PER_SOURCE_UNIT<.012);
    assert.deepEqual(Array.from(packet.mesh.geometry.positions),before,"camera moves do not rebuild or move tile-local vertices");
  }
  assert.equal(buildResidenceTileShell(tile,seed,source,{...seam,outsideY:insideY+.02}),undefined);
});
