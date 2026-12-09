// Produce the fixed-site manifest only after the bounded native replay passed.
// Browser encoding exception is separately verified against the actual packet
// and is never broadened or inferred from a passing hash alone.
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import {eagleProofInputHash} from "./eagle-proof-inputs.mjs";
const base=process.argv[2], log=process.argv[3]??"eagle-native-replay.log";
assert.match(base,/^[a-f0-9]{40}$/);
const text=readFileSync(log,"utf8"),lines=text.split("\n");
const line=key=>JSON.parse(lines.find(l=>l.startsWith(key+" ")).slice(key.length+1));
assert.match(text,/ℹ tests 6\s/);
assert.match(text,/ℹ pass 6\s/);
assert.match(text,/ℹ fail 0/);
assert.match(text,/EAGLE ROAD 28 canonical legs safe/);
const {cliff,support}=line("NATIVE_COUNTS"),{groundHashes,solidGeometryHash}=line("NATIVE_CERT_HASHES"),
 {datumM,apex,rawVerticalFloatStepM,signedGaps,adjustedHits}=line("NATIVE_CONTACT_DATUM"), bounds=line("NATIVE_OWNER_BOUNDS");
assert.ok(support.ok&&adjustedHits.length===0&&bounds.minimumApronM>bounds.physicalNonSettlementMaxM);
assert.equal(cliff.cliffId,"ADVISOR-0126-ALDERWICK/COUNTRYSIDE/-192/43/0");
const supportTile=Object.keys(groundHashes).find(k=>k.endsWith("/1488013/736319/PATCH"));
const raw=JSON.parse(readFileSync(process.env.ADVISOR_EAGLE_SUPPORT_RECEIPT??"eagle-webgl2/actual-native-support.json","utf8")),
 u8=s=>Uint8Array.from(Buffer.from(s,"base64")),pos=new Float32Array(u8(raw.positions).buffer),ind=new Uint32Array(u8(raw.indices).buffer);
const encoding={floatIndex:476,sourceValue:4.303929301840981e-7,maxDeltaSource:1e-11,positions:1455,indices:2328,leaves:256,samples:545};
assert.equal(raw.tile.key,supportTile);assert.equal(raw.kind,"detail");
assert.ok(raw.natural.replaced&&raw.natural.leaves===encoding.leaves&&raw.natural.samples===encoding.samples);
assert.equal(pos.length,encoding.positions);assert.equal(ind.length,encoding.indices);
assert.ok(Math.abs(pos[encoding.floatIndex]-encoding.sourceValue)<=encoding.maxDeltaSource);
pos[encoding.floatIndex]=encoding.sourceValue;
const known=createHash("sha256").update(new Uint8Array(pos.buffer)).update(new Uint8Array(ind.buffer)).digest("hex");
assert.equal(groundHashes[supportTile],known,"reject if the prior captured representation differs from new canonical geometry");
const proof={baseline:base,seed:"ADVISOR-0126-ALDERWICK",generation:"v5",cliffId:cliff.cliffId,
  x:cliff.rim.x,z:cliff.rim.z,baseM:cliff.rim.position.elevation,bearing:cliff.openBearing,
  datumM,apex,rawVerticalFloatStepM,signedGaps,supportTile,supportEncoding:encoding,supportHash:known,solidGeometryHash};
writeFileSync("src/eagle-native-atlas.generated.ts","/** Offline exact-build worker certificate; no manual datum. */\nexport const atlasProof = Object.freeze("+JSON.stringify(proof,null,2)+" as const);\n");
writeFileSync("eagle-proof-inputs.sha256",eagleProofInputHash()+"\n");
console.log(JSON.stringify({baseline:base,groundHash:known,solidGeometryHash,inputHash:eagleProofInputHash()}));
