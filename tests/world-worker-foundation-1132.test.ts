import test from "node:test";
import assert from "node:assert/strict";
import {bootstrapHydratedWorldWorker,prepareWorldWorkerFoundation} from "../src/world-worker-foundation.ts";
test("early requests keep their original identity, order and typed arrays until the real handler is installed",async()=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,"self");
 const fake:{onmessage:((event:MessageEvent)=>void)|null}={onmessage:null};
 Object.defineProperty(globalThis,"self",{value:fake,configurable:true,writable:true});
 try{
  const received:MessageEvent[]=[];
  const first=new MessageEvent("message",{data:{id:1,buffer:new Uint32Array([4,5])}}),second=new MessageEvent("message",{data:{id:2}});
  let complete!:()=>void;const done=new Promise<void>(resolve=>{complete=resolve;});
  let release!:()=>void;const wait=new Promise<void>(resolve=>{release=resolve;});
  bootstrapHydratedWorldWorker(async()=>{
   await wait;fake.onmessage=event=>{received.push(event);if(received.length===2)complete();};
  });
  assert.equal(prepareWorldWorkerFoundation(),prepareWorldWorkerFoundation());
  fake.onmessage!(first);fake.onmessage!(second);assert.equal(received.length,0);
  release();await done;
  assert.deepEqual(received,[first,second]);assert(received[0].data.buffer instanceof Uint32Array);
  const third=new MessageEvent("message",{data:{id:3}});fake.onmessage!(third);assert.equal(received[2],third);
 }finally{if(saved)Object.defineProperty(globalThis,"self",saved);else Reflect.deleteProperty(globalThis,"self");}
});
