import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import type {Geometry} from "../src/geometry-core.ts";
import {WORLD_SURFACE,WORLD_METAL} from "../src/world-metal.ts";
import {litSurfaceKind,SURFACE_KIND as K,surfaceDetailChunks,LIT_NORMAL_GLSL,LIT_NORMAL_WGSL} from "../src/surface-detail.ts";
import {buildResidenceShellMesh} from "../src/residence-shell-mesh.ts";
const seed="ADVISOR-0126-ALDERWICK";
Object.assign(globalThis,{__ADVISOR_SEED__:seed});
const alpha=(g:Geometry)=>Array.from(g.colors.filter((_,i)=>i%4===3));
const triangleTag=(g:Geometry,i:number)=>g.colors[g.indices[i]*4+3];
const tags=(g:Geometry)=>new Set(alpha(g));
test("explicit opaque home identities precede hue, use existing diffuse plus normal and leave terrain unchanged",()=>{
  for(const rgb of [[108,72,49],[178,172,149],[153,120,83],[149,140,122]] as const)
    for(const ny of [0,1]){
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.plaster),K.plaster);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.stone),K.ashlar);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.wood),K.wood);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.doorWood),K.wood);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.floorPlank),K.floorPlank);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.flagstone),K.flagstone);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.ceilingStone),K.ceilingStone);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.ceilingPlaster),K.ceilingPlaster);
      assert.equal(litSurfaceKind(rgb,ny,WORLD_SURFACE.ceilingWood),K.ceilingWood);
    }
  for(const tag of Object.values(WORLD_SURFACE))assert(tag/255>.75&&tag<WORLD_METAL.none);
  assert.equal(new Set(Object.values(WORLD_SURFACE)).size,Object.keys(WORLD_SURFACE).length);
  const chunks=surfaceDetailChunks("lit"),terrain=surfaceDetailChunks("terrain");
  assert.equal(createHash("sha256").update(JSON.stringify(terrain)).digest("hex"),"5f416557876734da993287f5b60191f87e6e20bdb2ccab98019d8ab43b7dd0fd","terrain shader and protected #550 response remain byte-identical to prior source");
  for(const text of [chunks.glslDeclaration,chunks.wgslDeclaration]){
    for(const [tag,kind] of [[232,9],[236,13],[228,10],[244,23],[248,24],[246,25],[252,26],[242,27]])assert(new RegExp(`abs\\(tag \\* 255.0 - ${tag}.0\\) < 0.5\\).*return ${kind}.0`).test(text));
  }
  for(const text of [chunks.glslMainStart,chunks.wgslMainStart]){
    assert(text.includes("sdWallUv.yx")&&text.includes("232.0")&&text.includes("1.65")&&text.includes("sdFp < 0.45"));
    assert(!text.includes("textureSample")&&!text.includes("texture2D"));
  }
  for(const text of [terrain.glslMainStart,terrain.wgslMainStart])assert(!text.includes("sdWallUv.yx")&&!text.includes("232.0"));
  for(const text of [LIT_NORMAL_GLSL,LIT_NORMAL_WGSL])assert(text.includes("dVertexNormalW - sdGrad"));
  const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
  assert(main.includes("witness=lastResidencePrewarm,material=homeInteriorSurfaceMaterial"));
  assert(main.includes("material=homeInteriorSurfaceMaterial,range=draw.roomLeaves"));
  assert(main.includes("homeInteriorSurfaceMaterial=makeWorldMaterial();"));
  assert(main.includes("residenceInteriorMaterial=makeWorldMaterial(false);"));
  assert(main.includes("pending=pendingCaveDoor,material=residenceInteriorMaterial;"));
});
test("exact native Ironley facade, actual shell plan and closed hinge retain opaque semantic tags",async t=>{
  const {featuresFor}=await import("../src/world.ts");
  const {inspectionTile}=await import("../src/inspection-view.ts");
  const {buildTile,buildPropForTest}=await import("../src/geometry.ts");
  const {buildResidenceEntryPlan}=await import("../src/residence-entry-plan.ts");
  const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
  const {retainResidenceLeaf}=await import("../src/residence-detail-leaf.ts");
  const x=-48946.87182514745,z=11613.9552240047,tile=inspectionTile(x,z);assert(tile);
  const f=featuresFor(tile).find(f=>f.name==="Ironley House"&&f.kind==="residence");assert(f);
  const native=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
  const source=native.residenceInteriorSources?.find(s=>s.interiorId===f.code);assert(source?.closedLeafDetailRange);
  const facade=buildPropForTest(f,2);
  for(const [geometry,flag] of [[facade.structures,WORLD_SURFACE.plaster],[facade.structures,WORLD_SURFACE.stone],[facade.closeDetail,WORLD_SURFACE.wood],[facade.detail,WORLD_SURFACE.doorWood]] as const)
    assert(tags(geometry).has(flag));
  // Translucent/emissive channels never share the opaque semantic alpha.
  for(const g of [facade.residenceGlass,facade.nightGlow,facade.lampPools,facade.windowSpill])assert(alpha(g).every(a=>a===255));
  const leaf=retainResidenceLeaf(native.detail,source.closedLeafDetailRange);assert(leaf);
  assert.deepEqual(tags(leaf),new Set([WORLD_SURFACE.doorWood]));
  assert.equal(leaf.indices.length,30);
  const plan=buildResidenceEntryPlan(seed,source);assert(plan);
  const y=36.535915790972986;
  const packet=buildResidenceTileShell(tile,seed,source,{outsideY:y,insideY:y},{groundFloorRenderLiftM:.035});assert(packet);
  const {mesh,shell}=packet;
  const {geometry:g}=mesh,expectedFloor=plan.floor.material==="plank"?WORLD_SURFACE.floorPlank:WORLD_SURFACE.flagstone;
  for(const [a,b] of mesh.supports)for(let i=a;i<b;i++)assert.equal(triangleTag(g,i),expectedFloor);
  for(const r of mesh.roomLeaves){assert.equal(r.end-r.start,36);for(let i=r.start;i<r.end;i++)assert.equal(triangleTag(g,i),WORLD_SURFACE.doorWood);}
  assert(mesh.roomLeaves.length>0);
  const allowed=new Set<number>([WORLD_SURFACE.plaster,WORLD_SURFACE.wood,WORLD_SURFACE.stone,WORLD_SURFACE.doorWood,WORLD_SURFACE.floorPlank,WORLD_SURFACE.flagstone,WORLD_SURFACE.ceilingPlaster,WORLD_SURFACE.ceilingWood]);
  assert(alpha(g).every(a=>allowed.has(a)));
  const project=(x:number,z:number,y:number)=>({x,y,z:-z});
  const a=buildResidenceShellMesh(shell,project,.035,true,undefined,{floor:"plank",wall:"timber"});
  const b=buildResidenceShellMesh(shell,project,.035,true,undefined,{floor:"flagstone",wall:"limewash"});assert(a&&b);
  for(const k of ["positions","normals","indices"] as const)assert.deepEqual(a.geometry[k],b.geometry[k]);
  assert.equal(a.geometry.colors.byteLength,b.geometry.colors.byteLength);
  assert.deepEqual(a.supports,b.supports);assert.deepEqual(a.roomLeaves,b.roomLeaves);
  assert(tags(a.geometry).has(WORLD_SURFACE.wood));assert(tags(a.geometry).has(WORLD_SURFACE.floorPlank));assert(tags(a.geometry).has(WORLD_SURFACE.ceilingWood));
  assert(tags(b.geometry).has(WORLD_SURFACE.flagstone));assert(tags(b.geometry).has(WORLD_SURFACE.plaster));assert(tags(b.geometry).has(WORLD_SURFACE.ceilingPlaster));
  t.diagnostic(JSON.stringify({code:f.code,tile:tile.key,finish:plan.floor.material,wall:plan.wallFinish,vertices:g.positions.length/3,triangles:g.indices.length/3,leafCount:mesh.roomLeaves.length,facadeTags:[...tags(facade.structures)],shellTags:[...tags(g)],sameMaterialBytes:g.colors.byteLength}));
});

