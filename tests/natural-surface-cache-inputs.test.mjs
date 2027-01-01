import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {NATURAL_SURFACE_INPUTS,naturalSurfaceCacheInputHash} from "../tools/natural-surface-cache-inputs.mjs";

test("native terrain revision includes actual geometry, material, SEED and road inputs, excludes unrelated UI and room cache",()=>{
 const original=naturalSurfaceCacheInputHash();
 assert.match(original,/^[a-f0-9]{64}$/);
 for(const file of ["src/config.ts","src/world-core.ts","src/natural-surface-mesh.ts","src/geometry-core.ts","src/forest-texture.ts","src/hydrology.ts","src/generated/road-network.json","src/generated/transport-extensions.json"]){
  assert.ok(NATURAL_SURFACE_INPUTS.includes(file));
  assert.notEqual(naturalSurfaceCacheInputHash(process.cwd(),f=>readFileSync(f,"utf8")+(f===file?"changed":"")),original);
 }
 for(const file of ["src/main.ts","src/residence-dressing-foundation.ts","README.md"]){
  assert.ok(!NATURAL_SURFACE_INPUTS.includes(file));
  assert.equal(naturalSurfaceCacheInputHash(process.cwd(),f=>readFileSync(f,"utf8")+(f===file?"changed":"")),original);
 }
 assert.equal(naturalSurfaceCacheInputHash(process.cwd(),f=>readFileSync(f,"utf8").replace(/\r?\n/g,"\r\n")),original);
});
