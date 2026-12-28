import assert from "node:assert/strict";
import {test} from "node:test";
import {createLivestockWaterService,replayLivestockWaterService,type WaterDraw,type WaterDrawProof,type WaterDelivery,
  type WaterDeliveryProof,type WaterServiceAuthority,type WaterServiceCampaign} from "../src/livestock-water-service.ts";

// Controlled authority only: none of these are live source/permission or route records.
const seed="ADVISOR-0126-WATER-TEST",place=seed+"/TEST/VILLAGE/1",
  resident=place+"/RESIDENT/3",residentB=place+"/RESIDENT/4",sourceId=place+"/FIXTURE/WELL",
  vesselId=resident+"/ITEM/1",vesselB=residentB+"/ITEM/1",troughId=place+"/FIXTURE/TROUGH";
const campaign={seed,campaignId:"fixture-campaign",createdAtMs:1780000000000,foundation:"fixture-foundation"};
const source={id:sourceId,capacityMl:25_000,stockMl:20_000};
const trough={id:troughId,placeCode:place,farmsteadId:place+"/PLOT/FARM/0",paddockId:place+"/PLOT/FIELD/0",ownerId:resident,capacityMl:14_000};
const A:WaterDraw={journeyId:place+"/TRIP/A",sourceId,vesselId,troughId,residentId:resident,drawTick:100,volumeMl:7_000};
const B:WaterDraw={journeyId:place+"/TRIP/B",sourceId,vesselId:vesselB,troughId,residentId:residentB,drawTick:110,volumeMl:7_000};
const endA:WaterDelivery={...A,arrivalTick:180},endB:WaterDelivery={...B,arrivalTick:160};
function harness() {
  const starts=new Map<string,WaterDrawProof>(),ends=new Map<string,WaterDeliveryProof>();
  const physicalDraw=(draw:WaterDraw=A,status:WaterDrawProof["status"]="drawn",epoch:WaterServiceCampaign=campaign)=>
    starts.set(draw.journeyId,{draw,campaign:epoch,status});
  const journey=(delivery:WaterDelivery=endA,status:WaterDeliveryProof["status"]="completed",epoch:WaterServiceCampaign=campaign)=>
    ends.set(delivery.journeyId,{delivery,campaign:epoch,status});
  const authority:WaterServiceAuthority={
    draw:id=>starts.get(id)??null,journey:id=>ends.get(id)??null,
    drawLimitMl:(r,s,t)=>(r===resident||r===residentB)&&s===sourceId&&t>=100?8_000:null,
    heldCapacityMl:(r,v)=>(r===resident&&v===vesselId)||(r===residentB&&v===vesselB)?8_000:null,
    mayDeliver:(r,a,t)=>(r===resident||r===residentB)&&a.ownerId===resident&&a.id===troughId&&
      a.farmsteadId===trough.farmsteadId&&a.paddockId===trough.paddockId&&t>=160,
  };
  return {physicalDraw,journey,authority,open:(permissions=authority,budget=source,receiving=trough)=>
    createLivestockWaterService(campaign,[budget],[receiving],permissions)!};
}
function balances(s:ReturnType<ReturnType<typeof harness>["open"]>,...trips:string[]) {
  return [s.sourceMl(sourceId),s.troughMl(troughId),...trips.map(id=>s.carriedMl(id))];
}

test("finite 10L follows physical draw order, not completion order, even across an in-flight replay",()=>{
  const h=harness();h.physicalDraw(A);h.physicalDraw(B);h.journey(endA);h.journey(endB);
  const budget={...source,stockMl:10_000},s=h.open(h.authority,budget);
  assert.equal(s.draw(A,99),"invalid");
  assert.deepEqual(balances(s,A.journeyId,B.journeyId),[10_000,0,0,0]);
  assert.equal(s.draw(A,100),"applied");
  assert.deepEqual(balances(s,A.journeyId,B.journeyId),[3_000,0,7_000,0]);
  assert.equal(s.draw(B,110),"insufficient");
  assert.equal(s.arrive(endB,160),"no-draw");
  assert.deepEqual(balances(s,A.journeyId,B.journeyId),[3_000,0,7_000,0]);
  const reopened=replayLivestockWaterService(campaign,[budget],[trough],h.authority,JSON.parse(JSON.stringify(s.receiptLog())),125);
  assert.ok(reopened);
  assert.deepEqual(balances(reopened,A.journeyId,B.journeyId),[3_000,0,7_000,0]);
  assert.equal(reopened.draw(A,125),"duplicate");
  assert.equal(reopened.draw(B,125),"insufficient");
  assert.equal(reopened.arrive(endB,160),"no-draw");
  assert.equal(reopened.arrive(endA,179),"invalid");
  assert.equal(reopened.arrive(endA,180),"applied");
  assert.equal(reopened.arrive(endA,200),"duplicate");
  assert.equal(reopened.draw(A,200),"duplicate");
  assert.deepEqual(balances(reopened,A.journeyId,B.journeyId),[3_000,7_000,0,0]);
  assert.deepEqual(reopened.receiptLog().receipts.map(r=>r.kind),["draw","arrival"]);
});

test("blocked, disabled, wrong asset/epoch and failed arrival are not free deposit, refund or repeat draw",()=>{
  const h=harness();h.physicalDraw();
  for(const p of [
    {...h.authority,drawLimitMl:()=>null},{...h.authority,drawLimitMl:()=>6_999},
    {...h.authority,heldCapacityMl:()=>null},{...h.authority,draw:()=>null},
    {...h.authority,draw:()=>{throw Error("unavailable");}},
  ]) {
    const s=h.open(p);
    assert.equal(s.draw(A,100),"unauthorized");
    assert.deepEqual(balances(s,A.journeyId),[20_000,0,0]);
  }
  const base=h.open();
  assert.equal(base.draw({...A,sourceId:"invention"},100),"invalid");
  assert.equal(base.draw({...A,troughId:place+"/ORNAMENT"},100),"invalid");
  for(const changed of [{...A,residentId:residentB},{...A,vesselId:vesselB},{...A,volumeMl:6_000},
    {...A,drawTick:101}])assert.equal(base.draw(changed,101),"unauthorized");
  h.physicalDraw(A,"not-drawn");assert.equal(base.draw(A,100),"unauthorized");
  h.physicalDraw(A,"drawn",{...campaign,createdAtMs:campaign.createdAtMs+1});assert.equal(base.draw(A,100),"unauthorized");
  h.physicalDraw();
  assert.equal(base.draw(A,100),"applied");
  for(const status of ["blocked","in-progress"] as const) {
    h.journey(endA,status);
    assert.equal(base.arrive(endA,180),"unauthorized");
    assert.deepEqual(balances(base,A.journeyId),[13_000,0,7_000]);
  }
  h.journey(endA,"completed",{...campaign,seed:"other"});
  assert.equal(base.arrive(endA,180),"unauthorized");
  h.journey();
  assert.equal(base.arrive({...endA,arrivalTick:181},181),"unauthorized");
  assert.equal(base.arrive({...endA,volumeMl:1_000},181),"conflict");
  const shadow={...A,journeyId:place+"/SHADOW",drawTick:181};
  h.physicalDraw(shadow);
  assert.equal(base.draw(shadow,181),"conflict","both the holder and the in-transit vessel stay committed");
  assert.deepEqual(balances(base,A.journeyId),[13_000,0,7_000]);
});

test("a second job cannot borrow the held vessel or occupy its already committed resident independently",()=>{
  const h=harness();h.physicalDraw();
  const s=h.open({...h.authority,heldCapacityMl:()=>8_000});
  assert.equal(s.draw(A,100),"applied");
  const sameResident={...B,residentId:resident},sameVessel={...B,vesselId};
  h.physicalDraw(sameResident);
  assert.equal(s.draw(sameResident,110),"conflict");
  h.physicalDraw(sameVessel);
  assert.equal(s.draw(sameVessel,110),"conflict");
  assert.deepEqual(balances(s,A.journeyId,B.journeyId),[13_000,0,7_000,0]);
});

test("completion verifies the original vessel, permission and exact amount; full trough preserves carried water",()=>{
  const h=harness();h.physicalDraw();h.physicalDraw(B);h.journey();h.journey(endB);
  for(const permissions of [
    {...h.authority,mayDeliver:()=>false},
    {...h.authority,heldCapacityMl:(r:string,v:string,t:number)=>t>=160?null:h.authority.heldCapacityMl(r,v,t)},
  ]) {
    const s=h.open(permissions);
    assert.equal(s.draw(A,100),"applied");
    assert.equal(s.arrive(endA,180),"unauthorized");
    assert.deepEqual(balances(s,A.journeyId),[13_000,0,7_000]);
  }
  const s=h.open(h.authority,source,{...trough,capacityMl:10_000});
  assert.equal(s.draw(A,100),"applied");assert.equal(s.draw(B,110),"applied");
  assert.deepEqual(balances(s,A.journeyId,B.journeyId),[6_000,0,7_000,7_000]);
  assert.equal(s.arrive(endB,160),"applied");
  assert.equal(s.arrive(endA,180),"insufficient");
  assert.deepEqual(balances(s,A.journeyId,B.journeyId),[6_000,7_000,7_000,0]);
  const noFit=h.open(h.authority,source,{...trough,capacityMl:6_999});
  assert.equal(noFit.draw(A,100),"insufficient");
  assert.deepEqual(balances(noFit,A.journeyId),[20_000,0,0]);
  const dry=h.open(h.authority,{...source,stockMl:0});
  assert.equal(dry.draw(A,100),"insufficient");
  assert.deepEqual(balances(dry,A.journeyId),[0,0,0]);
});

test("debit order is authoritative and stable, including a released vessel at the same fantasy tick",()=>{
  const h=harness();h.physicalDraw();h.physicalDraw(B);h.journey();
  const reversed=h.open();assert.equal(reversed.draw(B,110),"applied");
  assert.equal(reversed.draw(A,110),"out-of-order");
  const s=h.open();assert.equal(s.draw(A,100),"applied");
  const repeat={...A,journeyId:place+"/TRIP/C",drawTick:180};
  h.physicalDraw(repeat);
  assert.equal(s.draw(repeat,180),"conflict");
  assert.equal(s.arrive(endA,180),"applied");
  assert.equal(s.draw(repeat,180),"applied");
  assert.deepEqual(balances(s,A.journeyId,repeat.journeyId),[6_000,7_000,0,7_000]);
  const first={...A,drawTick:110},ordered=h.open();
  h.physicalDraw(first);
  assert.equal(ordered.draw(B,110),"applied");
  assert.equal(ordered.draw(first,110),"out-of-order");
  assert.equal(s.draw({...repeat,volumeMl:1.2},180),"invalid");
  assert.equal(s.draw({...repeat,volumeMl:-1},180),"invalid");
});

test("replay needs exact opening assets and archived proofs; old or forged journals fail without changing originals",()=>{
  const h=harness();h.physicalDraw();h.journey();
  const s=h.open();s.draw(A,100);s.arrive(endA,180);
  const raw=JSON.stringify(s.receiptLog()),parse=()=>JSON.parse(raw),
    resume=(saved:unknown,t=180,epoch=campaign,auth=h.authority,budget=source)=>
      replayLivestockWaterService(epoch,[budget],[trough],auth,saved,t);
  const reopened=resume(parse())!;
  assert.ok(reopened);
  assert.equal(JSON.stringify(reopened.receiptLog()),raw);
  assert.equal(resume(parse(),179),null);
  for(const epoch of [{...campaign,seed:"other"},{...campaign,foundation:"other"},{...campaign,createdAtMs:1},{...campaign,campaignId:"other"}])
    assert.equal(resume(parse(),180,epoch),null);
  assert.equal(resume(parse(),180,campaign,{...h.authority,draw:()=>null}),null);
  assert.equal(resume(parse(),180,campaign,{...h.authority,journey:()=>null}),null);
  assert.equal(resume(parse(),180,campaign,h.authority,{...source,stockMl:21_000}),null);
  const changedKey=parse();changedKey.openingKey+="!";
  assert.equal(resume(changedKey),null);
  const old=parse();old.version="livestock-water-service-v1";
  assert.equal(resume(old),null);
  const forged=parse();forged.receipts[0].draw.volumeMl=1;
  assert.equal(resume(forged),null);
  const forgedId=parse();forgedId.receipts[1].id+="!";
  assert.equal(resume(forgedId),null);
  const missingDraw=parse();missingDraw.receipts.shift();
  assert.equal(resume(missingDraw),null);
  const duplicate=parse();duplicate.receipts.push(duplicate.receipts[1]);
  assert.equal(resume(duplicate),null);
  const wrongOrder=parse();wrongOrder.receipts.reverse();
  assert.equal(resume(wrongOrder),null);
  const oversized=parse();oversized.receipts=Array(513).fill(oversized.receipts[0]);
  assert.equal(resume(oversized),null);
  assert.equal(JSON.stringify(s.receiptLog()),raw);
});

test("authority reentry cannot double spend a pending draw or double credit at arrival",()=>{
  const h=harness();h.physicalDraw();h.journey();
  let reentryDraw:string|undefined,reentryArrival:string|undefined;
  const s=h.open({...h.authority,draw:id=>{reentryDraw=s.draw(A,100);return h.authority.draw(id);},
    journey:id=>{reentryArrival=s.arrive(endA,180);return h.authority.journey(id);}});
  assert.equal(s.draw(A,100),"applied");
  assert.equal(s.arrive(endA,180),"applied");
  assert.deepEqual([reentryDraw,reentryArrival],["conflict","conflict"]);
  assert.deepEqual(balances(s,A.journeyId),[13_000,7_000,0]);
});
