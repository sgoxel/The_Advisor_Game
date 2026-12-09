import assert from "node:assert/strict";
import {appendFileSync,copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {tmpdir} from "node:os";
import test from "node:test";
import {eagleProofInputHash,eagleProofInputScope} from "../tools/eagle-proof-inputs.mjs";

test("native ownership permits unrelated changes but rejects producer, collider, transform and toolchain drift",t=>{
  const sandbox=mkdtempSync(join(tmpdir(),"eagle-native-ownership-test-"));
  t.after(()=>rmSync(sandbox,{recursive:true,force:true}));
  const scope=eagleProofInputScope();
  assert.ok(scope["src/tile-render-worker.ts"]&&scope["src/natural-surface-mesh.ts"]&&scope["src/world-core.ts"]);
  assert.ok(scope["src/main.ts::applyTileRenderTransform"]&&scope["src/main.ts::uploadGeometry"]);
  assert.ok(scope["src/models/cart.glb"]&&scope["package-lock.json::playcanvas"]);
  assert.equal(scope["src/main.ts"],undefined);
  assert.equal(scope["src/dog-stream-survey.ts"],undefined);
  for(const file of new Set(["src/main.ts","package-lock.json",...Object.keys(scope).filter(k=>!k.includes("::"))])){
    const dest=join(sandbox,file);
    mkdirSync(dirname(dest),{recursive:true});copyFileSync(file,dest);
  }
  const exact=eagleProofInputHash(), local=()=>eagleProofInputHash(sandbox);
  assert.equal(local(),exact);
  function put(file,body){
    const out=join(sandbox,file);
    mkdirSync(dirname(out),{recursive:true});writeFileSync(out,body);
  }
  put("public/unrelated-fps-theme.svg","<svg/>");
  put("src/independent-fps-hud.ts","export const cosmetic = true;");
  put("src/dog-stream-survey.ts","export const independentDogSurvey = true;");
  appendFileSync(join(sandbox,"src/main.ts"),'\nconst unrelatedHudTitle="UI: separate feature";\n');
  const lock=JSON.parse(readFileSync(join(sandbox,"package-lock.json"),"utf8"));
  lock.packages["node_modules/independent-ui-only"]={version:"2.0.0"};
  put("package-lock.json",JSON.stringify(lock));
  assert.equal(local(),exact);
  function mutation(file,transform){
    const p=join(sandbox,file),old=readFileSync(p);
    writeFileSync(p,transform(old));
    assert.notEqual(local(),exact,file+" is a proof input");
    writeFileSync(p,old);
    assert.equal(local(),exact);
  }
  mutation("src/natural-surface-mesh.ts",b=>b.toString()+"\nexport const changedGround=true;\n");
  mutation("src/models/cart.glb",b=>Buffer.concat([b,Buffer.from([1])]));
  mutation("src/main.ts",b=>b.toString().replace("mesh.setPositions(g.positions);","mesh.setPositions(g.positions.slice(0,3));"));
  mutation("package-lock.json",b=>b.toString().replace(/("node_modules\/playcanvas":\{"version":")[^"]+/, "$12.99.0"));
});
