import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "vite";

// Verify current actual physical worker output with one finite local witness,
// not a global source/palette hash. Missing inputs or blocked proofs build a
// stationary piloted rabbit, never an unchecked moving one.
const dir=mkdtempSync(join(tmpdir(),"advisor-rabbit-native-"));
const target=join(dir,"candidate.json");
let certificate=null;
try {
  execFileSync(process.execPath,["--experimental-strip-types","--test","tests/rabbit-forage-native.test.ts"],
    {env:{...process.env,ADVISOR_RABBIT_NATIVE_REPORT:target},timeout:45_000,stdio:"inherit"});
  const proof=JSON.parse(readFileSync(target,"utf8"));
  if(proof.noMovementOnFailedProof!==false||proof.physical.covered!==60||proof.physical.blocked!==0)
    throw new Error("Incomplete swept proof");
  certificate={seed:proof.seed,foundation:proof.foundation,code:proof.owner.code,route:proof.route};
}catch(err){
  console.warn("[rabbit] Native forage left stationary; rerun the bounded physical proof.",String(err));
}finally{
  rmSync(dir,{recursive:true,force:true});
}
await build({define:{__RABBIT_NATIVE_ROUTE__:JSON.stringify(certificate)}});
