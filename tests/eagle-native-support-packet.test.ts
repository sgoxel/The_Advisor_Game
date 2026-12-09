import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import {highlandEagleModel} from "../src/highland-eagle-model.ts";
import {atlasProof} from "../src/eagle-native-atlas.generated.ts";
import {eagleSupportCertificateBytes} from "../src/eagle-native-support-packet.ts";

const raw=JSON.parse(readFileSync(process.env.ADVISOR_EAGLE_SUPPORT_RECEIPT ?? new URL("../eagle-webgl2/actual-native-support.json",import.meta.url),"utf8"));
const decode=(s:string)=>Uint8Array.from(Buffer.from(s,"base64"));
const packet=()=>({tile:{...raw.tile},kind:raw.kind,natural:{...raw.natural},data:{terrain:{
  positions:new Float32Array(decode(raw.positions).buffer),indices:new Uint32Array(decode(raw.indices).buffer)}}});
const matches=(p=packet())=>{
  const b=eagleSupportCertificateBytes(p);
  return !!b&&createHash("sha256").update(b).digest("hex")===atlasProof.supportHash;
};
test("accepts the real Chromium one-horizontal-coordinate representation only",()=>{
  // The box certificate only admits models which fit every possible yaw.
  // There is no interpolation between baked poses in the current renderer.
  for(const tier of ["hero","close"] as const)for(const pose of ["perch","launch","glide","bank","downstroke","brake"] as const){
    const {positions}=highlandEagleModel(tier,pose);
    for(let i=0;i<positions.length;i+=3)
      assert.ok(Math.hypot(positions[i],positions[i+2])<=1.25&&positions[i+1]>=0&&positions[i+1]<=.80,tier+"/"+pose);
  }
  const clean=packet(), caseIndex=atlasProof.supportEncoding.floatIndex;
  assert.ok(matches(clean));
  assert.notEqual(clean.data.terrain.positions[caseIndex],atlasProof.supportEncoding.sourceValue);
  for(const dirty of [
    (p:ReturnType<typeof packet>)=>p.data.terrain.positions[caseIndex]+=2e-11,
    (p:ReturnType<typeof packet>)=>p.data.terrain.positions[caseIndex-1]+=.01,
    (p:ReturnType<typeof packet>)=>p.data.terrain.positions[caseIndex-2]+=.000001,
    (p:ReturnType<typeof packet>)=>p.data.terrain.indices[1]+=1,
    (p:ReturnType<typeof packet>)=>p.natural.leaves-=1,
    (p:ReturnType<typeof packet>)=>{p.kind="coverage";},
    (p:ReturnType<typeof packet>)=>p.tile.minZ+=2,
  ]){
    const b=packet();dirty(b);assert.equal(matches(b),false);
  }
});
