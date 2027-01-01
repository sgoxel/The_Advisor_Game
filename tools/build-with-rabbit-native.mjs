import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "vite";
import {crowProofReady} from "./crow-proof-inputs.mjs";
import {livingNativeProofInputHash} from "./living-native-proof-inputs.mjs";

// Certify each exact route against current native geometry independently,
// without propagating a failure to an already-certified sibling.
const dir=mkdtempSync(join(tmpdir(),"advisor-rabbit-native-"));
const certificates={};
let kFocusCertificate=null;
try {
  for(const sibling of [false,true]){
    const target=join(dir,sibling?"sibling.json":"primary.json");
    try{
      execFileSync(process.execPath,["--experimental-strip-types","--test","tests/rabbit-forage-native.test.ts"],
        {env:{...process.env,ADVISOR_RABBIT_NATIVE_REPORT:target,ADVISOR_RABBIT_NATIVE_KERRAN:"0",ADVISOR_RABBIT_NATIVE_SIBLING:sibling?"1":"0"},
          timeout:45_000,stdio:"inherit"});
      const proof=JSON.parse(readFileSync(target,"utf8"));
      if(proof.noMovementOnFailedProof!==false||proof.physical.covered!==60||proof.physical.blocked!==0)
        throw new Error("Incomplete swept proof");
      certificates[proof.owner.code]={seed:proof.seed,foundation:proof.foundation,code:proof.owner.code,route:proof.route};
    }catch(err){
      console.warn("[rabbit] One native forage route left stationary; rerun its bounded proof.",String(err));
    }
  }
  // Kerran opt-in only: prove the already-existing owner's safe route against
  // this build's emitted geometry. Never replace the normal seed certificates.
  try {
    const target=join(dir,"kerran-focus.json");
    execFileSync(process.execPath,["--import",'data:text/javascript,globalThis.__ADVISOR_SEED__%3D%22ADVISOR-0126-KERRAN%22',
      "--experimental-strip-types","--test","tests/rabbit-forage-native.test.ts"],
      {env:{...process.env,ADVISOR_RABBIT_NATIVE_REPORT:target,ADVISOR_RABBIT_NATIVE_KERRAN:"1",
        ADVISOR_RABBIT_NATIVE_SIBLING:"0"},timeout:95_000,stdio:"inherit"});
    const proof=JSON.parse(readFileSync(target,"utf8"));
    if(proof.seed!=="ADVISOR-0126-KERRAN"||proof.noMovementOnFailedProof!==false
      ||proof.physical.covered!==60||proof.physical.blocked!==0)throw Error("Incomplete Kerran swept proof");
    kFocusCertificate={seed:proof.seed,foundation:proof.foundation,code:proof.owner.code,route:proof.route};
  } catch(err) {
    console.warn("[rabbit] Kerran opt-in route left stationary; native proof did not pass.",String(err));
  }
}finally{
  rmSync(dir,{recursive:true,force:true});
}
const crowReady=crowProofReady();
if(!crowReady)console.warn("[crow] Native proof missing or stale: no fixed conifer flock in this build.");
else console.info("[crow] Verified native conifer proof fingerprint.");
const rabbitNativeRevision=livingNativeProofInputHash("rabbit");
console.info("[rabbit] Durable native revision "+rabbitNativeRevision);
await build({define:{__LIVING_RABBIT_NATIVE_REVISION__:JSON.stringify(rabbitNativeRevision),__RABBIT_NATIVE_ROUTES__:JSON.stringify(certificates),__CROW_NATIVE_INPUTS_AGREE__:JSON.stringify(crowReady),__KERRAN_RABBIT_FOCUS_ROUTE__:JSON.stringify(kFocusCertificate)}});
