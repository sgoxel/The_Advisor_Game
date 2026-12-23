import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {test} from "node:test";
import {isOakfieldGarden,OAKFIELD_GARDEN_CODE,OAKFIELD_GARDEN_OWNER,oakfieldGardenRowPalette,
 paintOakfieldGardenRowTop,oakfieldLeafClusters,GARDEN_CROP_CAP_M,GARDEN_CROP_WIDTH_M,GARDEN_CROP_FRACTION,STOCK_GARDEN_ROW_RGB} from "../src/stock-garden-rows.ts";

const host={kind:"garden",code:OAKFIELD_GARDEN_CODE,ownerId:OAKFIELD_GARDEN_OWNER,
 widthM:3.2977009397931396,depthM:3.7642636192962526,variant:1887302861};
test("crop tops fail closed for the wrong owner or unsupported stock top and show seed-selected planting vs soil",()=>{
 assert(isOakfieldGarden(host));
 for(const rejected of [{...host,kind:"park"},{...host,code:host.code+"-nearby"},
  {...host,ownerId:undefined},{...host,widthM:4.3},{...host,variant:NaN}])assert(!isOakfieldGarden(rejected));
 const p=[0,1,2].map(i=>oakfieldGardenRowPalette(host.variant,i)!);
 assert.equal(p.filter(row=>row.every(([r,g])=>r>g)).length,1,"one till-only bed");
 assert.equal(p.filter(row=>row.every(([r,g])=>g-r>=20)).length,2,"two deliberately different leafy palettes");
 assert.notDeepEqual(p,[0,1,2].map(i=>oakfieldGardenRowPalette(host.variant+32,i)));
 assert.deepEqual(p,[0,1,2].map(i=>oakfieldGardenRowPalette(host.variant,i)));
 for(const row of [-1,3,NaN])assert.equal(oakfieldGardenRowPalette(host.variant,row),undefined);
 const native={c:Array.from({length:30},()=>[...STOCK_GARDEN_ROW_RGB,255]).flat(),
  n:Array.from({length:30},(_,i)=>i>=24?[0,1,0]:[0,0,1]).flat(),i:Array.from({length:30},(_,i)=>i)};
 const badNormal={...native,n:[...native.n]};
 badNormal.n[24*3+1]=0;
 const untouched=[...native.c];
 assert(!paintOakfieldGardenRowTop(badNormal,0,host.variant,0));
 assert.deepEqual(native.c,untouched);
 assert(paintOakfieldGardenRowTop(native,0,host.variant,0));
 assert.deepEqual(native.c.slice(0,96),untouched.slice(0,96));
 assert.equal(native.c[24*4+3],255);
});

test("exact emitted Oakfield garden retains its 60 stock triangles, footprint and separate real owner approach",async()=>{
 const {buildTile}=await import("../src/geometry.ts");
 const {featuresFor,tileForPosition,finalSurfaceAt,WORLD_SEED}=await import("../src/world.ts");
 const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
 assert.equal(WORLD_SEED,"ADVISOR-0126-ALDERWICK");
 const centre={x:-48958.53346193479,z:11605.840719285383};
 const tile=tileForPosition(centre.x,centre.z);
 assert.equal(tile.key,WORLD_SEED+"/PLANET/v5/F1/L21/1488604/723852/PATCH");
 const features=featuresFor(tile);
 assert.equal(features.length,1,"isolated exact stock garden tile, not a made-up field");
 const [garden]=features;
 assert(isOakfieldGarden(garden));
 assert.equal(garden.variant,host.variant);assert.equal(garden.ownerId,host.ownerId);
 assert.equal(garden.widthM,host.widthM);assert.equal(garden.depthM,host.depthM);
 const g=buildTile(tile,{skipBaseTerrain:true,includeResidenceInteriorSources:true});
 const sha=(p:Float32Array|Uint32Array|Uint8Array)=>createHash("sha256").update(p).digest("hex");
 const baseline={
  structures:["f5a86fcd09f7fc2d00a3199a036de392f9929506373c06d211f8503631fe0fad","2c878e416dc08fe3362cab0c399b50a309c86e466f91a70d8b9a5e74ed5bb7e8","ee4af19c800863c0ae12bf6472df931ef7f9b630d086ce2372f0ab99d826a08e","f636dd66c5bff8d72ce1e71b45e49354dcdd5441bcd49f34b5e41d6571856423"],
  detail:["e6763fc96ae4e79be77c1a08d6ba47402e1b9a2e14c908d6ab85608c9e6f730f","48a1728c823204f17efe9ff2fa87878ac81593e4163a0051b51d6a95d93e759c","a6d2fe7f3a48b73fa4ab565e2d7df18df1d6e988b6f4e3afef23d884f54323b5","e2dd1b8154f0804ac4867c8f18a5077ec471f7c81cd2495e727383dc05755875"],
 } as const; // archived clean exact 6f6a4acd stock worker geometry before ENU conversion
 assert.deepEqual(g.inspectionGroundOverlays,[[30,174]]);
 assert.equal((g.detail.indices.length+g.structures.indices.length)/3,108);
 assert.equal(g.structures.indices.length/3-(174-30)/3+g.detail.indices.length/3,60);
 const restored=g.detail.colors.slice();
 for(let row=0;row<3;row++){
  const verts=[0,1,2,0,2,3],p=oakfieldGardenRowPalette(host.variant,row)!;
  for(let i=0;i<6;i++){
   const v=g.detail.indices[row*30+24+i];
   assert.deepEqual([...g.detail.colors.slice(v*4,v*4+4)],[...p[verts[i]],255]);
   restored.set(STOCK_GARDEN_ROW_RGB,v*4);
  }
 }
 for(const key of ["structures","detail"] as const){
  const b=g[key],stock=key==="structures";
  assert.deepEqual([b.positions.subarray(0,stock?90:450),b.normals.subarray(0,stock?90:450),
    b.indices.subarray(0,stock?30:150),stock?b.colors.subarray(0,120):restored].map(sha),baseline[key]);
 }
 const {x,z,y,yawRad:az}=garden,metric=sourceUnitsPerMetreAt(z),s=Math.sin(az!),c=Math.cos(az!);
 for(const i of [-.5,0,.5])for(const j of [-.5,0,.5]){
  const a=host.widthM*i,b=host.depthM*j,foot=finalSurfaceAt(x+(a*c+b*s)*metric.x,z+(-a*s+b*c)*metric.z);
  assert(foot.walkable&&foot.water.kind==="none"&&foot.deckHeight===null&&foot.traversal==="open");
  assert.equal(foot.groundHeight,y);assert.equal(foot.reservedUse,host.ownerId.replace("/RESIDENT/0",""));
 }
 const residenceTile=tileForPosition(-48958.6611101429,11606.306284732935),ownerRows=featuresFor(residenceTile);
 const home=ownerRows.find(f=>f.kind==="residence"&&f.ownerId===host.ownerId);
 const path=ownerRows.find(f=>f.kind==="path"&&f.ownerId===host.ownerId);
 assert(home?.code.endsWith("/RESIDENCE/0"));assert(path?.code.endsWith("/RESIDENCE/0"));
 assert.equal(home.entranceX,-48958.734760652354);assert.equal(home.entranceZ,11606.55847628944);
 assert.equal(path.x,-48958.78765034381);assert.equal(path.z,11606.767125990838);
 assert(![...features,...ownerRows].some(f=>f.kind==="path"&&f.code.endsWith("/GARDEN/0")));
});

test("native leaf span is twelve rooted clusters and changes neither solids nor footing",async t=>{
 const {readFile}=await import("node:fs/promises");
 const {LocalRenderFrame}=await import("../src/render-frame.ts");
 const {sourceUnitsPerMetreAt}=await import("../src/physical-scale.ts");
 const {CANONICAL_METRES_PER_SOURCE_UNIT:M,wrapSourceX}=await import("../src/planet.ts");
 const {captureInspectionTileSource}=await import("../src/inspection-detail-cache.ts");
 const {buildInspectionNativeIndex}=await import("../src/inspection-native-index.ts");
 const {tileForPosition,featuresFor}=await import("../src/world.ts");
 const tile=tileForPosition(-48958.53346193479,11605.840719285383),[g]=featuresFor(tile);
 assert(isOakfieldGarden(g));
 const leaves=oakfieldLeafClusters(g.variant,host.widthM,host.depthM);
 assert.equal(leaves.length,12);
 assert.deepEqual(leaves,oakfieldLeafClusters(g.variant,host.widthM,host.depthM));
 assert.notDeepEqual(leaves,oakfieldLeafClusters(g.variant+32,host.widthM,host.depthM));
 assert.deepEqual(oakfieldLeafClusters(g.variant,2.99,host.depthM),[]);
 for(const row of [0,1,2])assert.equal(leaves.filter(l=>l.row===row).length,row===1?0:6);
 for(const {faces,row} of leaves){
  assert.equal(faces.length,4);
  const [stem,...blades]=faces,node=stem.points[2];
  assert(stem.points[0][1]===GARDEN_CROP_CAP_M&&stem.points[1][1]===GARDEN_CROP_CAP_M);
  assert(blades.every(f=>f.points[0]===node),"all leaf faces meet the actual stem");
  assert(new Set(blades.map(f=>f.points.map(v=>v.join(",")).join("|"))).size===3);
  const p=faces.flatMap(f=>f.points),roof=Math.max(...p.map(q=>q[1]));
  assert(roof-GARDEN_CROP_CAP_M>=.15&&roof-GARDEN_CROP_CAP_M<=.20);
  assert(p.every(([x,y,z])=>y>=GARDEN_CROP_CAP_M&&Math.abs(x-(row-1)*host.widthM*.28)<GARDEN_CROP_WIDTH_M/2-.015&&
    Math.abs(z)<host.depthM*GARDEN_CROP_FRACTION/2-.015));
 }
 const before=Object.getOwnPropertyDescriptor(globalThis,"self"),fetch=globalThis.fetch;
 let packet:any;
 Object.defineProperty(globalThis,"self",{value:{postMessage(p:unknown){packet=p;}},configurable:true});
 globalThis.fetch=async(input,init)=>{
  const url=typeof input==="string"?new URL(input):input instanceof URL?input:new URL(input.url);
  return url.protocol==="file:"?new Response(await readFile(url)):fetch(input,init);
 };
 t.after(()=>{globalThis.fetch=fetch;if(before)Object.defineProperty(globalThis,"self",before);else Reflect.deleteProperty(globalThis,"self");});
 const {renderTileJob}=await import("../src/tile-render-worker.ts");
 await renderTileJob({tile,kind:"detail",includeResidenceInteriorSources:true},performance.now());
 assert.equal(packet?.tile.key,tile.key);
 assert(!packet.error&&packet.data&&packet.natural.surfaceVertices);
 assert.equal(packet.data.residenceInteriorSources,undefined,"this tile has no residence/road-overlay ownership");
 assert.deepEqual(packet.data.inspectionGroundOverlays,[[30,174]],"tag survives actual stock worker refinement and ENU");
 const raw=captureInspectionTileSource(packet.natural.surfaceVertices,packet.data);assert(raw);
 const [terrain,count,layers,scale]=raw.layerArgs;
 const full=buildInspectionNativeIndex(...raw.layerArgs),
  stock=buildInspectionNativeIndex(terrain,count,[{...layers[0],indices:layers[0].indices.slice(0,30),groundOverlays:undefined},...layers.slice(1)],scale),
  unsafe=buildInspectionNativeIndex(terrain,count,[{...layers[0],groundOverlays:undefined},...layers.slice(1)],scale);
 assert(full&&stock&&unsafe);
 const F=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),u=sourceUnitsPerMetreAt(g.z),
  c=Math.cos(g.yawRad!),s=Math.sin(g.yawRad!);
 const convert=([x,h,z]:readonly [number,number,number])=>F.sourceToRender(wrapSourceX(g.x+(x*c+z*s)*u.x),g.z+(-x*s+z*c)*u.z,g.y+h);
 for(const {faces} of leaves){
  const vertices=faces.flatMap(f=>f.points).map(convert),a=vertices[0];
  const bounds={minX:Math.min(...vertices.map(p=>p.x*M))-.04,maxX:Math.max(...vertices.map(p=>p.x*M))+.04,
   minZ:Math.min(...vertices.map(p=>p.z*M))-.04,maxZ:Math.max(...vertices.map(p=>p.z*M))+.04,
   minY:g.y+.38,maxY:g.y+.67};
  const old=stock.obstacles(bounds),now=full.obstacles(bounds),worse=unsafe.obstacles(bounds);
  assert(old&&now&&worse);assert.deepEqual(now,old,"leaf silhouettes are not new solids");
  assert(worse.length>now.length,"without the tag the same geometry would collide");
  assert.deepEqual(full.support(a.x*M,a.z*M),stock.support(a.x*M,a.z*M));
 }
 assert.equal(full.hasTreads,stock.hasTreads);
 assert.equal(full.hasDecks,stock.hasDecks);
});
