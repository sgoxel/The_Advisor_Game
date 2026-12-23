import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import * as pc from "playcanvas";
import ts from "typescript";
import {PLASTER_ACTOR,PLASTER_HOME,PLASTER_OWNER,PLASTER_SEED,PLASTER_TILE,
 createPlasterResourceCache,currentPlasterStamp,hearthbrookPlasterGeometry,loadPlasterModuleIfCurrent} from "../src/residence-plaster-pilot.ts";
import {PLASTER_GL,PLASTER_WG,PLASTER_PC_VERSION,PLASTER_PC_REVISION,STOCK_GL,STOCK_WG,plasterStockShaderIsUnmodified} from "../src/residence-plaster-shader.ts";

test("exact physical Hearthbrook shell masks only its verified rear partition, never a leaf",async()=>{
 globalThis.__ADVISOR_SEED__=PLASTER_SEED;
 const {featuresFor,finalSurfaceAt}=await import("../src/world.ts");
 const {inspectionTile}=await import("../src/inspection-view.ts");
 const {buildTile}=await import("../src/geometry.ts");
 const {buildResidenceTileShell}=await import("../src/residence-tile-shell.ts");
 const {LazySimulation}=await import("../src/simulation.ts");
 const tile=inspectionTile(-48948.06200933019,11616.464628623502);
 const feature=featuresFor(tile).find(f=>f.name==="Hearthbrook House");
 assert.equal(feature.code,PLASTER_OWNER);assert.equal(tile.key,PLASTER_TILE);
 const source=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true}).residenceInteriorSources
  .find(s=>s.interiorId===feature.code);
 const ground=t=>finalSurfaceAt(source.entranceX-t*source.sinYaw*source.unitsPerMetreX,
  source.entranceZ-t*source.cosYaw*source.unitsPerMetreZ).surfaceHeight;
 const p=buildResidenceTileShell(tile,PLASTER_SEED,source,{outsideY:ground(-.2),insideY:ground(.2)},{groundFloorRenderLiftM:.035});
 const sim=new LazySimulation(),grant=sim.residenceCameraAccess(PLASTER_ACTOR,source);
 assert(grant.ok&&source.hasWindowOpenings);
 const stamp={seed:PLASTER_SEED,tileKey:tile.key,serial:21,owner:feature.code};
 const before=p.mesh.geometry,paint=hearthbrookPlasterGeometry(tile,source,p,stamp,stamp,grant);
 assert(paint);assert.equal(paint.indices.length/3,120);assert.equal(paint.positions.length/3,240);
 assert.deepEqual(paint,hearthbrookPlasterGeometry(tile,source,p,stamp,stamp,grant));
 for(const k of ["positions","normals","indices","colors"])assert.equal(paint[k],before[k],"render adapter must retain original buffer identity");
 assert.equal(before.uvs,undefined);
 const faces=[];
 for(let t=0;t<paint.indices.length;t+=3){
  const vertices=Array.from(paint.indices.subarray(t,t+3));
  const marked=vertices.map(j=>paint.uvs[j*2]>=0);
  assert(marked.every(m=>m===marked[0]),"never interpolate across mask boundaries");
  if(marked[0])faces.push(t);
  else assert(vertices.every(i=>paint.uvs[i*2]===-1&&paint.uvs[i*2+1]===-1));
 }
 assert.equal(faces.length,2);assert.equal(paint.uvs.filter((u,i)=>i%2===0&&u>=0).length,4);
 const partition=p.shell.roomPlan.partitions.find(q=>q.rooms[1]===PLASTER_OWNER+"/FLOOR/0/ROOM/2");
 const leaf=p.mesh.roomLeaves.find(r=>r.doorKey===partition.doorKey);
 assert(faces.every(i=>i<leaf.start));assert.deepEqual(faces,[276,279],"actual current face evidence, not an implementation offset");
 assert(p.mesh.roomLeaves.every(r=>before.indices.subarray(r.start,r.end).every(i=>paint.uvs[i*2]===-1)));
 for(const r of p.mesh.roomLeaves)assert(before.indices.subarray(r.start,r.end).every(i=>paint.uvs[i*2+1]===-1));
 for(const r of p.mesh.supports)assert(before.indices.subarray(r[0],r[1]).every(i=>paint.uvs[i*2]===-1));
 const stock=()=>hearthbrookPlasterGeometry(tile,source,p,stamp,stamp,grant);
 for(const changed of [{...stamp,serial:22},{...stamp,owner:"another house"},{...stamp,seed:"Kerran"},{...stamp,tileKey:"stale"}]){
  assert(!currentPlasterStamp(stamp,changed,grant));assert(!hearthbrookPlasterGeometry(tile,source,p,stamp,changed,grant));
 }
 assert(!hearthbrookPlasterGeometry(tile,source,p,stamp,stamp,sim.residenceCameraAccess(undefined,source)));
 assert(!hearthbrookPlasterGeometry(tile,source,p,stamp,stamp,{...grant,scope:"debug-only"}));
 assert(!hearthbrookPlasterGeometry(tile,{...source,ownerId:"not Rodwald"},p,stamp,stamp,grant));
 assert(!hearthbrookPlasterGeometry(tile,source,{...p,portalKey:"lost package"},stamp,stamp,grant));
 const i=before.indices[faces[0]],meshWith=geometry=>({...p,mesh:{...p.mesh,geometry}});
 const normals=before.normals.slice();normals[i*3+1]=1;
 assert(!hearthbrookPlasterGeometry(tile,source,meshWith({...before,normals}),stamp,stamp,grant));
 const positions=before.positions.slice();positions[i*3]*=.9;
 assert(!hearthbrookPlasterGeometry(tile,source,meshWith({...before,positions}),stamp,stamp,grant));
 const indices=before.indices.slice();indices[0]=i;
 assert(!hearthbrookPlasterGeometry(tile,source,meshWith({...before,indices}),stamp,stamp,grant));
 indices.set(before.indices);indices.set(indices.slice(faces[0],faces[0]+3),faces[1]);
 assert(!hearthbrookPlasterGeometry(tile,source,meshWith({...before,indices}),stamp,stamp,grant));
 assert.deepEqual(stock(),paint);
});

test("PlayCanvas pinned diffuse chunks leave the standard engine path intact outside the mask",async()=>{
 assert.equal(pc.version,PLASTER_PC_VERSION);assert.equal(pc.revision,PLASTER_PC_REVISION);
 for(const [lang,original,patch,stockLine] of [["glsl",STOCK_GL,PLASTER_GL,"dAlbedo *= albedoTexture;"],
  ["wgsl",STOCK_WG,PLASTER_WG,"dAlbedo = dAlbedo * albedoTexture;"]]){
   const f=await readFile(new URL("../node_modules/playcanvas/build/playcanvas/src/scene/shader-lib/"+lang+
     "/chunks/standard/frag/diffuse.js",import.meta.url),"utf8");
   assert.equal(f.split(String.fromCharCode(96))[1].replace(/\r\n/g,"\n"),original);
   const lines=patch.split("\n"),changed=lines.filter((v,i)=>v!==original.split("\n")[i]);
   assert.equal(changed.length,1);assert(changed[0].includes("step(0.0, {STD_DIFFUSE_TEXTURE_UV}.x)"));
   assert.equal(lines.map(v=>v===changed[0]?"\t\t"+stockLine:v).join("\n"),original);
 }
 const stock=new pc.StandardMaterial();stock.diffuseVertexColor=true;stock.vertexColorGamma=true;stock.shininess=4;
 stock.specular.set(.04,.04,.04);
 const clone=stock.clone();
 clone.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("diffusePS",PLASTER_GL);
 clone.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("diffusePS",PLASTER_WG);
 assert.equal(stock.hasShaderChunks,false);assert.equal(clone.diffuseVertexColor,stock.diffuseVertexColor);
 assert.equal(clone.vertexColorGamma,stock.vertexColorGamma);assert.equal(clone.shininess,4);
 assert.equal(clone.normalMap,stock.normalMap);assert.deepEqual(clone.specular,stock.specular);
 clone.destroy();stock.destroy();
 const image=await readFile(new URL("../src/hearthbrook-plaster-128.png",import.meta.url));
 assert.equal(image.length,7658);assert.equal(image.readUInt32BE(16),128);assert.equal(image.readUInt32BE(20),128);
 assert.equal(createHash("sha256").update(image).digest("hex"),"5d5dd0f8c1e8791640a3c31835394f72490443bf27dce794c0a184ecc3dba7be");
});

test("one guarded resource: dedup, stale disposal, terminal cleanup, failed no-retry until reset",async()=>{
 let loads=0,allowed=true,finish;
 const disposed=[];
 const c=createPlasterResourceCache(isLive=>{loads++;return new Promise(resolve=>
  finish=(item)=>{assert.equal(typeof isLive(),"boolean");resolve(item);});},item=>disposed.push(item));
 assert.equal(await c.get(()=>false),undefined);assert.equal(loads,0);
 const a=c.get(()=>allowed),b=c.get(()=>allowed);assert.equal(a,b);
 await Promise.resolve();assert.equal(loads,1);allowed=false;finish("stale");
 assert.equal(await a,undefined);assert.deepEqual(disposed,["stale"]);
 allowed=true;const d=c.get(()=>allowed);await Promise.resolve();finish("ready");
 assert.equal(await d,"ready");assert.equal(await c.get(()=>allowed),"ready");assert.equal(loads,2);
 c.reset(true);assert.equal(await c.get(()=>allowed),undefined);assert.deepEqual(disposed,["stale","ready"]);
 let errors=0;
 const f=createPlasterResourceCache(async()=>{errors++;throw new Error("bad texture");},()=>{});
 assert.equal(await f.get(()=>true),undefined);assert.equal(await f.get(()=>true),undefined);assert.equal(errors,1);
 f.reset();assert.equal(await f.get(()=>true),undefined);assert.equal(errors,2);
});
test("an old in-flight resource cannot replace a new renderer generation",async()=>{
 const finish=[],disposed=[];
 const cache=createPlasterResourceCache(()=>new Promise(resolve=>finish.push(resolve)),item=>disposed.push(item));
 const first=cache.get(()=>true);await Promise.resolve();
 cache.reset();
 const second=cache.get(()=>true);await Promise.resolve();
 assert.equal(finish.length,1,"the pending decode holds the single slot across reset");
 finish[0]("old");assert.equal(await first,undefined);await Promise.resolve();await Promise.resolve();
 finish[1]("new");assert.equal(await second,"new");
 assert.equal(await cache.get(()=>true),"new");assert.deepEqual(disposed,["old"]);
 cache.reset(true);assert.deepEqual(disposed,["old","new"]);
});

test("source startup graph cannot statically reach the inline plaster texture or its shader module",async()=>{
 const src=new URL("../src/",import.meta.url),seen=new Set(),queue=["bootstrap.ts","main.ts","npc-gallery.ts"];
 // main.ts is deliberately a root here: bootstrap's normal startup import
 // of main is async, but still counts as startup for this room-only asset.
 const banned=["residence-plaster-surface.ts","residence-plaster-shader.ts","hearthbrook-plaster-128.png"];
 while(queue.length){
  const url=new URL(queue.shift(),src);
  if(seen.has(url.href))continue;
  seen.add(url.href);
  assert(banned.every(p=>!url.pathname.endsWith("/"+p)),"plaster is in the source startup graph: "+url.pathname);
  const source=ts.createSourceFile(url.pathname,await readFile(url,"utf8"),ts.ScriptTarget.Latest,true);
  for(const n of source.statements){
   if(!(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))||!n.moduleSpecifier||!ts.isStringLiteral(n.moduleSpecifier))continue;
   if(n.isTypeOnly||n.importClause?.isTypeOnly)continue;
   const spec=n.moduleSpecifier.text;
   assert(banned.every(p=>!spec.includes(p)),"static texture/shader import "+spec+" from "+url.pathname);
   if(!spec.startsWith(".")||!/[.](?:ts|tsx|js|mjs)$/.test(spec))continue;
   const child=new URL(spec,url);
   if(child.href.startsWith(src.href)&&!seen.has(child.href))queue.push(child.href);
  }
 }
 assert(seen.size>60,"exercise the application graph, not an unused import layer");
 const main=ts.createSourceFile("main.ts",await readFile(new URL("main.ts",src),"utf8"),ts.ScriptTarget.Latest,true);
 const calls=[];
 function visit(n){
  if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&
     n.arguments[0]?.text==="./residence-plaster-surface.ts")calls.push(n);
  ts.forEachChild(n,visit);
 }
 visit(main);
 assert.equal(calls.length,1);
 const loader=calls[0].parent.parent;
 assert(ts.isCallExpression(loader)&&loader.expression.getText(main)==="loadPlasterModuleIfCurrent"&&loader.arguments[0].getText(main)==="eligible");
 const target=main.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="tryResidenceOpen").body.getText(main);
 assert.match(target,/residenceOpenDraw=\{[^\n]+\};\s+shell\.activatePlaster\?\.\(\);/);
 const draw=main.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="syncResidenceDraw").body.getText(main);
 assert(draw.indexOf('uploadGeometry(geometry,owner.entity,name,material)')<draw.indexOf("draw.activatePlaster="));
 assert.match(draw,/if\(!opened\|\|opened\.debugOnly\|\|opened\.key!==key\|\|opened\.serial!==stamp\.serial/);
 assert.match(draw,/residenceDraw===draw&&residenceOpenDraw===opened&&current===inspection/);
});

test("gated module never requests for closed or denied entry and stale completion never reaches the material factory",async()=>{
 let admitted=false,calls=0,unblock;
 const module={create(){throw new Error("stale module must not touch renderer");}};
 const load=()=>{calls++;return new Promise(resolve=>{unblock=resolve;});};
 assert.equal(await loadPlasterModuleIfCurrent(()=>admitted,load),undefined);assert.equal(calls,0);
 admitted=true;
 const pending=loadPlasterModuleIfCurrent(()=>admitted,load);
 assert.equal(calls,1,"only an admitted caller starts the request");
 admitted=false;unblock(module);
 assert.equal(await pending,undefined);assert.equal(calls,1);
 admitted=true;
 const exact={create(){}};
 assert.equal(await loadPlasterModuleIfCurrent(()=>admitted,async()=>exact),exact);
});


test("already-rendered stock can lazily bind plaster; real shader overrides still fail closed",async()=>{
 const base=new pc.StandardMaterial();base.diffuseVertexColor=true;base.shininess=4;
 assert.equal(base.hasShaderChunks,false);
 assert(plasterStockShaderIsUnmodified(base));
 assert.equal(base.hasShaderChunks,false,"the guard must not create a container itself");
 const {StandardMaterialOptionsBuilder}=await import(new URL(
  "../node_modules/playcanvas/build/playcanvas/src/scene/materials/standard-material-options-builder.js",import.meta.url));
 const options={litOptions:{}};
 // This is the installed SDK's actual common shader options path; use no GPU,
 // shader compile, browser, or surrogate definition of hasShaderChunks.
 new StandardMaterialOptionsBuilder()._updateSharedOptions(options,{clusteredLightingEnabled:false},base,0,0);
 assert.equal(base.hasShaderChunks,true,"ordinary stock rendering now trips the old factory predicate");
 assert.equal(options.litOptions.shaderChunks,base.shaderChunks);
 assert(plasterStockShaderIsUnmodified(base),"an empty stock container is not a custom shader");
 const clone=base.clone();
 clone.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("diffusePS",PLASTER_GL);
 assert(!plasterStockShaderIsUnmodified(clone));
 assert(plasterStockShaderIsUnmodified(base),"clone never edits the shared stock maps");
 clone.getShaderChunks(pc.SHADERLANGUAGE_GLSL).delete("diffusePS");
 clone.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("normalMapPS","custom");
 assert(!plasterStockShaderIsUnmodified(clone),"block unrelated custom chunks as well");
 clone.getShaderChunks(pc.SHADERLANGUAGE_WGSL).clear();
 clone.shaderChunksVersion="2.23";
 assert(!plasterStockShaderIsUnmodified(clone),"do not assume nonstock shader ABI");
 assert(plasterStockShaderIsUnmodified(base));
 clone.destroy();base.destroy();
});
