import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {emergencyTerrainRootVisible} from "../src/inspection-terrain-streaming.ts";
test("412x839 touch FPS cannot submit the depth-free map root when new coverage is incomplete",()=>{
  // Public Kerran 06:32 witness: same camera 320/844/915 had root=false,
  // but incomplete portrait 412 coverage left root=true through the desktop-only gate.
  for(const touch of [true,false]){
    const inspection={touch};
    for(const complete of [false,true])assert.equal(emergencyTerrainRootVisible(complete,Boolean(inspection)),false);
  }
  assert.equal(emergencyTerrainRootVisible(false,false),true,"orthographic retained fallback remains");
  assert.equal(emergencyTerrainRootVisible(true,false),false);
  const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
  assert.match(main,/const retainCoverage = Boolean\(inspection&&!inspection.touch\);/,"existing terrain scheduling not changed");
  assert.match(main,/if\(record.kind==='coverage'\)record.entity.enabled=\(retainCoverage \|\| !complete \|\| Boolean\(lodTransition\)\) && background.has\(key\);/,"bounded terrain coverage remains available");
  assert.match(main,/else if\(key===root.key\)record.entity.enabled=emergencyTerrainRootVisible\(complete,Boolean\(inspection\)\);/);
  const presentation=main.slice(main.indexOf("function applyPresentation()"),main.indexOf("function updateCamera()"));
  const retire=presentation.indexOf("if(emergencyRoot)emergencyRoot.entity.enabled=false;");
  const perspective=presentation.indexOf("lens.projection=pc.PROJECTION_PERSPECTIVE");
  assert(retire>=0&&perspective>retire,"retire prior emergency draw before first perspective camera or resize");
  // This gate alone does not claim actual sky pixels; root native browser must
  // validate actual first and settled frame colour in portrait and landscape.
  assert.match(main,/nightStars.update\(camera,projectionTransition<=\.001,/);
});
