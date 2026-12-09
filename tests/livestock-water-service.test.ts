import assert from "node:assert/strict";
import {test} from "node:test";
import {createLivestockWaterService,replayLivestockWaterService,type WaterDelivery,type WaterDeliveryProof,
  type WaterServiceAuthority,type WaterServiceCampaign} from "../src/livestock-water-service.ts";

// Explicit fixture only, not a production source/owned trough or NPC permission.
const seed="ADVISOR-0126-WATER-TEST", place=seed+"/TEST/VILLAGE/1", resident=place+"/RESIDENT/3",
  sourceId=place+"/FIXTURE/WELL", vesselId=resident+"/ITEM/1", troughId=place+"/FIXTURE/TROUGH";
const campaign={seed,campaignId:"fixture-campaign",createdAtMs:1780000000000,foundation:"fixture-foundation"};
const source={id:sourceId,capacityMl:25_000,stockMl:20_000};
const trough={id:troughId,placeCode:place,farmsteadId:place+"/PLOT/FARM/0",paddockId:place+"/PLOT/FIELD/0",ownerId:resident,capacityMl:14_000};
const fixed: WaterDelivery={journeyId:place+"/TRIP/0",sourceId,vesselId,troughId,residentId:resident,drawTick:100,arrivalTick:160,volumeMl:7_000};
function harness() {
  const proofs=new Map<string,WaterDeliveryProof>();
  const authorize=(delivery:WaterDelivery=fixed,status:WaterDeliveryProof["status"]="completed",epoch:WaterServiceCampaign=campaign) =>
    proofs.set(delivery.journeyId,{delivery,campaign:epoch,status});
  const authority: WaterServiceAuthority={
    journey:id=>proofs.get(id)??null,
    drawLimitMl:(r,s,t)=>r===resident&&s===sourceId&&t>=100?8_000:null,
    heldCapacityMl:(r,v)=>r===resident&&v===vesselId?8_000:null,
    mayDeliver:(r,a,t)=>r===a.ownerId&&a.id===troughId&&a.farmsteadId===trough.farmsteadId&&a.paddockId===trough.paddockId&&t>=160,
  };
  return {authorize,authority,open:(permissions=authority,budget=source,receiving=trough)=>
    createLivestockWaterService(campaign,[budget],[receiving],permissions)!};
}

test("one physically completed trip debits one finite source and credits one owned trough",()=>{
  const h=harness();h.authorize();
  const s=h.open();
  assert.equal(s.troughMl(troughId),0);
  assert.equal(s.apply(fixed,159),"invalid");
  assert.equal(s.sourceMl(sourceId),20_000);
  assert.equal(s.apply(fixed,160),"applied");
  assert.equal(s.sourceMl(sourceId),13_000);
  assert.equal(s.troughMl(troughId),7_000);
  assert.equal(s.sourceMl(sourceId)!+s.troughMl(troughId)!,20_000);
  assert.equal(s.apply({...fixed},200),"duplicate");
  assert.equal(s.apply({...fixed,volumeMl:1_000},200),"conflict");
  assert.equal(s.receiptLog().receipts.length,1);
  assert.equal(s.troughMl(place+"/ORNAMENT"),undefined);
});

test("closed, non-potable or unapproved draw; wrong owner; absent or swapped vessel; failed route are all no-ops",()=>{
  const h=harness();h.authorize();
  for(const p of [
    {...h.authority,drawLimitMl:()=>null},
    {...h.authority,drawLimitMl:()=>6_999},
    {...h.authority,heldCapacityMl:(_r:string,_v:string,t:number)=>t===100?8_000:null},
    {...h.authority,mayDeliver:()=>false},
    {...h.authority,journey:()=>null},
    {...h.authority,journey:()=>{throw new Error("unavailable authority");}},
  ]) {
    const s=h.open(p);
    assert.equal(s.apply(fixed,160),"unauthorized");
    assert.deepEqual([s.sourceMl(sourceId),s.troughMl(troughId),s.receiptLog().receipts.length],[20_000,0,0]);
  }
  const s=h.open();
  for(const d of [{...fixed,residentId:place+"/RESIDENT/4"},{...fixed,vesselId:resident+"/ITEM/2"},
    {...fixed,volumeMl:7_500},{...fixed,drawTick:101}]) {
    assert.equal(s.apply(d,161),"unauthorized","visitor must match the exact completed trip");
  }
  assert.equal(s.apply({...fixed,troughId:place+"/ORNAMENT"},160),"invalid");
  assert.equal(h.open(h.authority,source,{...trough,ownerId:place+"/RESIDENT/4"}).apply(fixed,160),"unauthorized");
  for (const status of ["blocked","in-progress"] as const) {
    h.authorize(fixed,status);assert.equal(s.apply(fixed,200),"unauthorized");
  }
  h.authorize(fixed,"completed",{...campaign,createdAtMs:campaign.createdAtMs+1});
  assert.equal(s.apply(fixed,200),"unauthorized");
  assert.equal(s.troughMl(troughId),0);
});

test("capacity, a finite source and non-overlapping trips are enforced without overflowing or leaking",()=>{
  const h=harness();h.authorize();
  const smallSource=h.open(h.authority,{...source,stockMl:6_000});
  assert.equal(smallSource.apply(fixed,160),"insufficient");
  assert.equal(smallSource.sourceMl(sourceId),6_000);
  assert.equal(smallSource.troughMl(troughId),0);
  const s=h.open();
  assert.equal(s.apply(fixed,160),"applied");
  const overlap={...fixed,journeyId:place+"/TRIP/1",drawTick:150,arrivalTick:200,volumeMl:2_000};
  h.authorize(overlap);
  assert.equal(s.apply(overlap,200),"conflict");
  const second={...overlap,drawTick:160,volumeMl:7_000};
  h.authorize(second);
  assert.equal(s.apply(second,200),"applied");
  const third={...second,journeyId:place+"/TRIP/2",drawTick:200,arrivalTick:300,volumeMl:1};
  h.authorize(third);
  assert.equal(s.apply(third,300),"insufficient");
  assert.deepEqual([s.sourceMl(sourceId),s.troughMl(troughId),s.receiptLog().receipts.length],[6_000,14_000,2]);
  assert.equal(s.apply({...third,volumeMl:1.5},300),"invalid");
  assert.equal(s.apply({...third,volumeMl:-100},300),"invalid");
});

test("save/reopen is exact for same campaign and tick, while forged, reordered or unproven receipts fail closed",()=>{
  const h=harness(); h.authorize();
  const second={...fixed,journeyId:place+"/TRIP/1",drawTick:160,arrivalTick:200,volumeMl:3_000};
  h.authorize(second);
  const s=h.open();s.apply(fixed,160);s.apply(second,200);
  const raw=JSON.stringify(s.receiptLog()), parse=()=>JSON.parse(raw),
    reopen=(state:unknown,t=200,c=campaign,proof=h.authority)=>replayLivestockWaterService(c,[source],[trough],proof,state,t);
  const reopened=reopen(parse())!;
  assert.ok(reopened);
  assert.deepEqual([reopened.sourceMl(sourceId),reopened.troughMl(troughId)],[10_000,10_000]);
  assert.equal(reopened.apply(second,200),"duplicate");
  assert.equal(JSON.stringify(reopened.receiptLog()),raw);
  assert.equal(reopen(parse(),199),null);
  for(const c of [{...campaign,seed:"other"},{...campaign,campaignId:"other"},{...campaign,createdAtMs:0},{...campaign,foundation:"other"}])
    assert.equal(reopen(parse(),200,c),null);
  assert.equal(reopen(parse(),200,campaign,{...h.authority,journey:()=>null}),null);
  const wrongPayload=parse();wrongPayload.receipts[0].delivery.volumeMl=1;
  assert.equal(reopen(wrongPayload),null);
  const wrongId=parse();wrongId.receipts[0].id+="!";
  assert.equal(reopen(wrongId),null);
  const wrongOrder=parse();wrongOrder.receipts.reverse();
  assert.equal(reopen(wrongOrder),null);
  const repeated=parse();repeated.receipts.push(repeated.receipts[1]);
  assert.equal(reopen(repeated),null);
  const oversized=parse();oversized.receipts=Array(257).fill(oversized.receipts[0]);
  assert.equal(reopen(oversized),null);
});

test("authority cannot reenter a pending debit; live receipts have a stable same-tick order",()=>{
  const h=harness();h.authorize();
  let reentry: string | undefined;
  const s=h.open({...h.authority,journey:id=>{
    reentry=s.apply(fixed,160);
    return h.authority.journey(id);
  }});
  assert.equal(s.apply(fixed,160),"applied");
  assert.equal(reentry,"conflict");
  assert.deepEqual([s.troughMl(troughId),s.receiptLog().receipts.length],[7_000,1]);
  const first={...fixed,journeyId:place+"/TRIP/A"}, late={...fixed,journeyId:place+"/TRIP/B"};
  h.authorize(first);h.authorize(late);
  const order=h.open();
  assert.equal(order.apply(late,160),"applied");
  assert.equal(order.apply(first,160),"out-of-order");
  assert.equal(order.sourceMl(sourceId),13_000);
});
