import assert from "node:assert/strict";
import test from "node:test";
import type * as pc from "playcanvas";
import { createNatureWindMaterial, natureWindPhase, natureWindStrength, natureWindWeight } from "../src/nature-wind.ts";
import { tileForPosition } from "../src/world.ts";
import { buildVegetationGeometry } from "../src/vegetation-render.ts";
import { estimateGeometryBytes } from "../src/streaming.ts";

test("wind gains are quantized at stable plant phases and fade only within nearest zoom",()=>{
  assert.equal(natureWindWeight(.018,.022,.2,.044),0,"grass root cannot lift");
  assert.equal(natureWindWeight(.026,.035,.6,.05),0,"shrub base cannot move");
  assert.ok(natureWindWeight(.15,.022,.2,.044)>0);
  assert.equal(natureWindWeight(.222,.022,.2,.044),112);
  assert.ok(natureWindWeight(8,1,7,.08)<=204);
  assert.equal(natureWindPhase(2991163524),73);
  assert.equal(natureWindStrength(.18),1);
  assert.ok(natureWindStrength(.27)>0 && natureWindStrength(.27)<1);
  assert.equal(natureWindStrength(.36),0);
  assert.equal(natureWindStrength(NaN),0);
});

test("wind data matches every existing vertex, preserves static base and uses counted cache bytes",()=>{
  const tile=tileForPosition(-48893,11661);
  const a=buildVegetationGeometry(tile,true),b=buildVegetationGeometry(tile,true),wind=a.geometry.wind;
  assert.ok(wind);
  assert.equal(wind.length,a.geometry.positions.length/3*4);
  assert.deepEqual(a,b);
  assert.ok(wind.some((n,i)=>i%4===0&&n>0));
  assert.ok(wind.slice(0,30*4).every(n=>n===0),"first tree trunk remains rigid");
  assert.ok(wind.every((n,i)=>i%4===0?n<=204:i%4===1||n===0));
  assert.equal(estimateGeometryBytes({nature:a.geometry}),a.telemetry.estimatedBytes);
  assert.equal(a.telemetry.drawCalls,1);
  assert.equal(buildVegetationGeometry(tileForPosition(-48893,11661,16),true).geometry.wind,undefined);
});


test("an unverified backend keeps the shared static material, with no shader variant or breeze uniform",()=>{
  const untouched:unknown={clone:()=>assert.fail("a static backend must not clone a material")};
  const staticMaterial=untouched as pc.StandardMaterial;
  assert.equal(createNatureWindMaterial(staticMaterial,{} as typeof pc,"webgpu"),undefined);
  assert.equal(createNatureWindMaterial(staticMaterial,{} as typeof pc,"null"),undefined);
});

test("detail worker builds and transfers wind only when the renderer requests it",async t=>{
  const messages: { payload: { data?: { nature: ReturnType<typeof buildVegetationGeometry>["geometry"] };
    vegetation?: { estimatedBytes: number }; error?: string }; transfer: Transferable[] }[]=[];
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,"self");
  Object.defineProperty(globalThis,"self",{configurable:true,value:{
    postMessage(payload:typeof messages[number]["payload"],options?:{transfer:Transferable[]}){
      messages.push({payload,transfer:options?.transfer??[]});
    },
  }});
  t.after(()=>{
    if(descriptor)Object.defineProperty(globalThis,"self",descriptor);
    else Reflect.deleteProperty(globalThis,"self");
  });
  const {renderTileJob}=await import("../src/tile-render-worker.ts");
  const tile=tileForPosition(-48893,11661),job={tile,kind:"detail"} as const;
  await renderTileJob(job,performance.now());
  await renderTileJob({...job,natureWind:true},performance.now());
  assert.equal(messages.length,2);
  const [fixed,moving]=messages;
  assert.equal(fixed.payload.error,undefined);
  assert.equal(moving.payload.error,undefined);
  assert.ok(fixed.payload.data&&moving.payload.data);
  const {wind,...unchanged}=moving.payload.data.nature;
  assert.ok(wind?.byteLength);
  assert.equal(Object.hasOwn(fixed.payload.data.nature,"wind"),false);
  assert.deepEqual(fixed.payload.data.nature,unchanged);
  assert.equal(moving.transfer.length,fixed.transfer.length+1);
  assert.ok(moving.transfer.includes(wind.buffer));
  assert.equal(moving.payload.vegetation!.estimatedBytes-fixed.payload.vegetation!.estimatedBytes,wind.byteLength);
});
