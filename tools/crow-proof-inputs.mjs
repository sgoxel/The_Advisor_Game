import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {eagleProofInputHash} from "./eagle-proof-inputs.mjs";
const OWN=["src/tile-worker.ts","src/conifer-crow-atlas.generated.ts","src/conifer-crow-atlas.ts",
 "src/conifer-crow-model.ts","src/conifer-crow-receipt.ts","src/conifer-crow-scene.ts",
 "src/conifer-crow-activity.ts","tools/crow-proof-inputs.mjs"];
export function crowProofInputHash(root=process.cwd()){
 // The established native input graph owns worker geometry/assets, compositor
 // coordinate transforms, exact lock entries and their release settings.
 const h=createHash("sha256").update("native-crow-proof:v1\0").update(eagleProofInputHash(root));
 for(const path of OWN)h.update("\0"+path+"\0").update(createHash("sha256").update(readFileSync(join(root,path))).digest("hex"));
 return h.digest("hex");
}
export function crowProofReady(root=process.cwd()){
 try {
  const hash=readFileSync(join(root,"crow-proof-inputs.sha256"),"utf8").trim();
  return /^[a-f0-9]{64}$/.test(hash)&&hash===crowProofInputHash(root);
 }catch{return false;}
}
