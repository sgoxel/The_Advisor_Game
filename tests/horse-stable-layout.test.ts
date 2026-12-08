import { horseStockAt, recordHorseStock } from "../src/campaign-horse-stock.ts";
import { appendCampaignEvent, createCampaignEvent, emptyJournal, parseJournal, projectSiteVisits, serializeJournal } from "../src/campaign-journal.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { horseStableLayout } from "../src/horse-stable-layout.ts";
import { buildPropForTest } from "../src/geometry.ts";
import { villages, cities } from "../src/geography.ts";
import { horseHerdsFor, registerHorseStable } from "../src/domestic-horses.ts";
import { featuresFor, resolvedFarmHorseInfrastructureFor, resolvedHorsePaddocksFor, tileForPosition } from "../src/world.ts";
import { settlementExteriorFor } from "../src/settlement-exterior.ts";

const place = villages.find(v=>v.name==="Deep Sablewell")!;
const plot = settlementExteriorFor(place).plots.find(p=>p.service==="farmstead")!;

function nearestFrontZ(pos: Float32Array,x:number,y:number) {
  let nearest = -Infinity;
  for(let i=0;i<pos.length;i+=9){
    const [ax,ay,az,bx,by,bz,cx,cy,cz]=pos.subarray(i,i+9);
    const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
    if(Math.abs(den)<1e-8) continue;
    const a=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/den,
      b=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/den,c=1-a-b;
    if(Math.min(a,b,c)>-1e-6)nearest=Math.max(nearest,a*az+b*bz+c*cz);
  }
  return nearest;
}

test("actual emitted SEED farm records three open front bays within its original footprint",()=>{
  const [stable] = resolvedFarmHorseInfrastructureFor(place);
  assert.ok(stable);
  const feature = plot.candidates.flatMap(p=>featuresFor(tileForPosition(p.x,p.z)))
    .find(f=>f.horseStable?.id === stable.id);
  assert.ok(feature);
  assert.equal(feature.ownerId, plot.ownerId);
  assert.equal(stable.farmsteadId,plot.id);
  const layout=horseStableLayout(feature.widthM!,feature.depthM!)!;
  assert.equal(stable.stalls,layout.stalls);
  assert.equal(layout.stalls,3);
  assert.ok(layout.bayWidthM-layout.partitionM>2.9);
  // Identity orientation makes the +Z aperture measurable in emitted triangles.
  const metric={...feature,x:0,y:0,z:0,yawRad:0};
  for(const tier of [8,16]){
    const geom=buildPropForTest(metric,tier).structures.positions;
    for(const x of layout.bayCentresM){
      assert.ok(nearestFrontZ(geom,x,1.5)<-6,"horse-height ray reaches the rear wall through the bay");
      assert.ok(nearestFrontZ(geom,x,4.1)>7,"roof header stays in place above the aperture");
    }
    assert.ok(nearestFrontZ(geom,layout.bayStartM+layout.bayWidthM,1.5)>7,"divider separates bays");
    const old=buildPropForTest({...metric,horseStable:undefined},tier).structures.positions;
    assert.ok(nearestFrontZ(old,layout.bayCentresM[0],1.5)>7,"an ordinary farm remains the original solid shed");
  }
  assert.equal(horseStableLayout(16,15),null);
  assert.deepEqual(resolvedFarmHorseInfrastructureFor(cities[0]),[]);
});

test("real capacity is not stock or water authority",()=>{
  const [stable]=resolvedFarmHorseInfrastructureFor(place);
  assert.ok(stable);
  assert.ok(resolvedHorsePaddocksFor(place).some(p=>p.id===stable.paddockId&&p.ownerId===stable.ownerId));
  assert.equal(registerHorseStable(stable,null),null);
  const stock={stableId:stable.id,ownerId:stable.ownerId,horses:3};
  for(const bad of [{horses:4},{horses:2.5},{ownerId:"borrowed"},{stableId:"other"}])
    assert.equal(registerHorseStable(stable,{...stock,...bad}),null);
  const registered=registerHorseStable(stable,stock);
  assert.ok(registered);
  assert.equal(registered.horses,3);
  assert.deepEqual(horseHerdsFor(place,pad=>pad===stable.paddockId?registered:null),[],
    "real infrastructure and registered stock cannot turn the fixed dry paddock into a valid herd");
});

test("horse stock replay retains real owner and capacity without manufacturing water or horses in a dry paddock",()=>{
  const [stable]=resolvedFarmHorseInfrastructureFor(place);
  const prior=emptyJournal("controlled-horse-campaign");
  const stock={stableId:stable.id,ownerId:stable.ownerId,horses:3};
  assert.deepEqual(horseStockAt(prior,place,500),[]);
  for (const other of [{ownerId:"borrowed"},{stableId:"decoration"},{horses:4}])
    assert.equal(recordHorseStock(prior,place,{...stock,...other},720).applied,false);
  const receipt=recordHorseStock(prior,place,stock,720);
  assert.ok(receipt.applied);
  const repeated=recordHorseStock(receipt.journal,place,stock,720);
  assert.ok(!repeated.applied && repeated.duplicate);
  assert.equal(recordHorseStock(receipt.journal,place,{...stock,horses:1},721).applied,false);
  const bytes=serializeJournal(receipt.journal);
  assert.ok(bytes.ok);
  const restored=parseJournal(bytes.payload,prior.campaignId);
  assert.ok(restored.ok);
  assert.deepEqual(horseStockAt(restored.journal,place,719),[]);
  assert.deepEqual(horseStockAt(restored.journal,place,720),horseStockAt(restored.journal,place,900));
  const [persisted]=horseStockAt(restored.journal,place,720);
  assert.deepEqual(persisted,{...stable,horses:3});
  assert.deepEqual(horseHerdsFor(place,id=>id===persisted.paddockId?persisted:null),[]);
  assert.deepEqual(projectSiteVisits(restored.journal),[]);
  const wrong=parseJournal(bytes.payload,"other-campaign");
  assert.equal(wrong.ok,false);
  const dupe=createCampaignEvent(prior.campaignId,{...receipt.event,tick:721});
  assert.ok(dupe.ok);
  const ambiguous=appendCampaignEvent(receipt.journal,dupe.event);
  assert.ok(ambiguous.applied);
  assert.deepEqual(horseStockAt(ambiguous.journal,place,721),[]);
});
