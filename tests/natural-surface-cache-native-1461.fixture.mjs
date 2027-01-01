/** Actual native SEED witness; select a mixed lake boundary from generated macro lakes. */
import fs from 'node:fs';
const seed=process.argv[2];
if(!['ADVISOR-0126-ALDERWICK','ADVISOR-0126-KERRAN'].includes(seed))throw Error('Expected one of the two actual test SEEDs');
const destination=process.argv[3];if(!destination)throw Error('Pass fixture output path');
globalThis.__ADVISOR_SEED__=seed;
const {WORLD_SEED,tileForPosition}=await import('../src/world-core.ts');
const {macroLakes}=await import('../src/macro-geography.ts');
const {lonLatToSource}=await import('../src/planet.ts');
const {sparseNaturalWildernessWaterKindAt,rebuildNaturalSurface}=await import('../src/natural-surface-mesh.ts');
if(WORLD_SEED!==seed)throw Error('wrong seed');
const seen=new Set(); let dry;
for(const lake of macroLakes.slice(0,8)){
 const {x,z}=lonLatToSource(lake.center.lon,lake.center.lat);
 for(const [dx,dz] of [[0,0],[1024,0],[-1024,0],[0,1024],[0,-1024],[1024,1024],[-1024,-1024]]){
  const tile=tileForPosition(x+dx,z+dz,8);if(seen.has(tile.key))continue;seen.add(tile.key);
  let wet=0,other=0;
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){const w=sparseNaturalWildernessWaterKindAt(tile.minX+128*i,tile.minZ+128*j);if(w==='lake'||w==='ocean')wet++;else other++;}
  if(!wet&&!dry)dry=tile;
  if(wet&&other){
   const result=rebuildNaturalSurface(tile,{positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),indices:new Uint32Array()});
   if(result.replaced){const out={seed,lake:lake.code,tile,dry,wet,other,vertices:result.surfaceVertices,leaves:result.leaves,samples:result.samples};console.log(JSON.stringify(out));fs.writeFileSync(destination,JSON.stringify(out));process.exit(0);}
  }
 }
}
throw Error('no genuine mixed native tile from bounded generated lake candidate set');
