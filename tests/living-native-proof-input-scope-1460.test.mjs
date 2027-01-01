import assert from 'node:assert/strict';
import {appendFileSync,copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {eagleProofInputScope} from '../tools/eagle-proof-inputs.mjs';
import {livingNativeProofInputHash,livingNativeProofInputScope} from '../tools/living-native-proof-inputs.mjs';
test('native route revision follows its actual geometry and recipe, not bird manifests, UI or other scheduler code',t=>{
 const sandbox=mkdtempSync(join(tmpdir(),'living-native-scope-'));t.after(()=>rmSync(sandbox,{recursive:true,force:true}));
 const scope=livingNativeProofInputScope('rabbit'),bird=eagleProofInputScope();
 assert.ok(scope['src/tile-render-worker.ts']&&scope['src/world-rabbit-residency.ts']&&scope['src/native-land-corridor.ts']);
 assert.ok(scope['src/models/rabbit_hero.glb']&&scope['src/models/rabbit_close.glb']&&scope['src/tile-worker.ts::native-rabbit-dispatch']);
 assert.equal(scope['src/eagle-native-atlas.generated.ts'],undefined);assert.equal(scope['src/conifer-crow-atlas.generated.ts'],undefined);
 for(const file of new Set(['src/main.ts','src/tile-worker.ts','package-lock.json',...Object.keys({...scope,...bird}).filter(k=>!k.includes('::'))])){
  const dest=join(sandbox,file);mkdirSync(dirname(dest),{recursive:true});copyFileSync(file,dest);
 }
 const exact=livingNativeProofInputHash('rabbit'),local=()=>livingNativeProofInputHash('rabbit',sandbox);assert.equal(local(),exact);
 appendFileSync(join(sandbox,'src/main.ts'),'\nconst newUi=1;\n');appendFileSync(join(sandbox,'src/tile-worker.ts'),'\nconst unrelatedResidentDiagnostic=1;\n');
 appendFileSync(join(sandbox,'src/eagle-native-atlas.generated.ts'),'\nconst birdOnlyMetadata=1;\n');assert.equal(local(),exact);
 function mutate(file,fn){const name=join(sandbox,file),old=readFileSync(name);writeFileSync(name,fn(old));assert.notEqual(local(),exact,file);writeFileSync(name,old);assert.equal(local(),exact);}
 mutate('src/natural-surface-mesh.ts',b=>Buffer.concat([b,Buffer.from('\nconst changedGround=true;\n')]));
 mutate('src/models/rabbit_hero.glb',b=>Buffer.concat([b,Buffer.from([1])]));
 mutate('src/world-rabbit-residency.ts',b=>b.toString().replace('const RADIUS=.65','const RADIUS=.66'));
 mutate('src/tile-worker.ts',b=>b.toString().replace('await (await tileRendererReady).renderTileJob(job, started);','await (await tileRendererReady).renderTileJob(job, started);\nconst nativeGeometryChange=1;'));
});
