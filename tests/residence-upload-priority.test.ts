import assert from "node:assert/strict";
import {test} from "node:test";
import {offerReadyResidenceDrawFirst,STREAMING_BUDGETS} from "../src/streaming.ts";
test("only grounded, witnessed and not-yet-drawn residences get the early offer",()=>{
 for(const grounded of [false,true])for(const draw of [false,true])
 for(const witness of [false,true])for(const cave of [false,true]){
  assert.equal(offerReadyResidenceDrawFirst(grounded,draw,witness,cave),
   grounded&&!draw&&witness&&!cave);
 }
});
test("the early offer does not make another upload slot or interrupt deep cave priority",()=>{
 for(const budget of Object.values(STREAMING_BUDGETS)){
  assert.equal(budget.maxUploadsPerFrame,1);
  let used=0,draw=false,background=0;
  const attempt=(allowed:boolean)=>{
   if(allowed&&used<budget.maxUploadsPerFrame){used++;draw=true;}
  };
  for(let frame=0;frame<3;frame++){
   used=0;
   const early=offerReadyResidenceDrawFirst(true,draw,true,frame===0);
   if(early)attempt(true);
   if(used<budget.maxUploadsPerFrame){used++;background++;}
   if(!early)attempt(false);
   assert(used<=budget.maxUploadsPerFrame);
  }
  assert(draw&&background===2);
 }
});
