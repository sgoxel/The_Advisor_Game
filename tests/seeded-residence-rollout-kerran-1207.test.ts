import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import test from "node:test";

// Native world modules bind the campaign seed on first import. A fresh
// process is needed to exercise a real different canonical settlement.
test("Kerran native rollout in two climate regions",{timeout:180000},t=>{
 const env={...process.env,AD_RESIDENCE_ROLLOUT_SEED:"ADVISOR-0126-KERRAN"};
 delete (env as NodeJS.ProcessEnv).NODE_TEST_CONTEXT;
 const init="data:text/javascript,"+encodeURIComponent('globalThis.__ADVISOR_SEED__="ADVISOR-0126-KERRAN"');
 const r=spawnSync(process.execPath,["--experimental-strip-types","--import",init,"--test",fileURLToPath(new URL("./seeded-residence-rollout-native-1207.test.ts",import.meta.url))],{env,encoding:"utf8",timeout:170000,windowsHide:true});
 if(r.error)throw r.error;
 assert.equal(r.status,0,r.stdout+"\n"+r.stderr);
 assert.match(r.stdout,/generic real native compact Valebrook House/);
 assert.match(r.stdout,/generic real native I Greywright House/);
 t.diagnostic(r.stdout);
});
