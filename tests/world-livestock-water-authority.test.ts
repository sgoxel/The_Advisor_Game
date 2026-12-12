import assert from "node:assert/strict";
import {test} from "node:test";
import {resolveWorldLivestockWaterAuthority,type WorldWaterInputs,type WaterPlacement,type WaterDesignation,
  type WellService,type ResidentDrawGrant,type TroughWorkspace} from "../src/world-livestock-water-authority.ts";

// Exact previously emitted Deep Sablewell well ID, exact farm / FIELD/0 plot IDs.
// This test does not claim the World emits a matching farm trough, delivers
// potable water, or authorizes a resident. Those records below are staged only.
const placeCode="ADVISOR-0126-ALDERWICK/v4/CONT/2/COUNTRY/11/SETTLEMENT/v2/CITY/1/VILLAGE/8",
  ownerId=placeCode+"/RESIDENT/3", prefix="ADVISOR-0126-ALDERWICK/v5/F/2/11/1/8/",
  wellId=placeCode+"/PLOT/WELL", farmsteadId=placeCode+"/PLOT/FARMSTEAD", paddockId=placeCode+"/PLOT/FIELD/0",
  troughId=prefix+placeCode+"/FIXTURE/FARM-TROUGH", residentId=placeCode+"/RESIDENT/4";
const request:WaterDesignation={campaignId:"TEST-ONLY-campaign",placeCode,wellId,farmsteadId,paddockId,troughId,residentId};
const well={id:wellId,featureCode:prefix+wellId,placeCode,kind:"well",
  point:{x:-126780.92985376471,z:-27749.030490020108}} as const;
const farm={id:farmsteadId,featureCode:prefix+farmsteadId,placeCode,kind:"farmstead",ownerId,point:{x:3,z:4}} as const;
const paddock={id:paddockId,featureCode:prefix+paddockId,placeCode,kind:"paddock",farmsteadId,ownerId,
  point:{x:-126792.0166821438,z:-27760.292532643347}} as const;
const trough={id:troughId,featureCode:troughId,placeCode,kind:"trough",farmsteadId,paddockId,ownerId,capacityMl:14_000,
  point:{x:6,z:7}} as const;
const svc:WellService={campaignId:request.campaignId,placeCode,wellId,enabled:true,potable:true,capacityMl:25_000,
  openingStockMl:20_000,drawPoint:{x:-126780.76,z:-27749.03},fromTick:100,untilTick:201};
const explicit:ResidentDrawGrant={...request,enabled:true,allowHumanDraw:true,perTripMl:9_000,fromTick:90,untilTick:200};
const stand:TroughWorkspace={placeCode,troughId,deliveryPoint:{x:6,z:8}};
const assets:readonly WaterPlacement[]=[well,farm,paddock,trough];
const calls=(xs:readonly WaterPlacement[]=assets):WorldWaterInputs["placements"] =>
  (p,id)=>xs.filter(a=>a.placeCode===p&&a.id===id);
const provider:WorldWaterInputs={
  placements:calls(),wellServiceAt:()=>[svc],grantAt:()=>[explicit],troughWorkspace:()=>[stand],
  workspaceLegal:({featureCode,placeCode:p,role,point})=>p===placeCode&&(
    role==="human-draw"?featureCode===well.featureCode&&point.x===svc.drawPoint.x&&point.z===svc.drawPoint.z:
      featureCode===troughId&&point.x===stand.deliveryPoint.x&&point.z===stand.deliveryPoint.z),
};

test("only the exact staged well service, explicit human grant, same-owner attachments and two workspaces bind",()=>{
  const queried:string[]=[];
  const found=resolveWorldLivestockWaterAuthority(request,100,{...provider,placements:(p,id)=>{
    queried.push(id);return provider.placements(p,id);
  }});
  assert.ok(found);
  assert.deepEqual(queried,[wellId,farmsteadId,paddockId,troughId]);
  assert.deepEqual(found.source,{id:well.featureCode,capacityMl:25_000,stockMl:20_000});
  assert.deepEqual(found.trough,{id:troughId,placeCode,farmsteadId,paddockId,ownerId,capacityMl:14_000});
  assert.notEqual(found.residentId,found.trough.ownerId,"a named authorized human may serve the owner's trough");
  assert.equal(found.perTripMl,9_000);
  assert.equal(found.authorityExpiresTick,200);
  assert.deepEqual([found.drawPoint,found.depositPoint],[svc.drawPoint,stand.deliveryPoint]);
  assert.ok(Object.isFrozen(found.source)&&Object.isFrozen(found.drawPoint));
  assert.notEqual(found.drawPoint,svc.drawPoint);
  assert.equal(resolveWorldLivestockWaterAuthority(request,199,provider)?.perTripMl,9_000);
});

test("missing, dry, expired, disabled, nonpotable or ambiguous source/grant return no authority",()=>{
  for(const next of [[],[svc,svc],[{...svc,potable:false}],[{...svc,enabled:false}],
    [{...svc,openingStockMl:0}],[{...svc,openingStockMl:26_000}],
    [{...svc,wellId:placeCode+"/PLOT/WELL/2"}],[{...svc,campaignId:"other"}]]) {
    assert.equal(resolveWorldLivestockWaterAuthority(request,150,{...provider,wellServiceAt:()=>next}),null);
  }
  for(const next of [[],[explicit,explicit],[{...explicit,enabled:false}],[{...explicit,allowHumanDraw:false}],
    [{...explicit,perTripMl:0}],[{...explicit,residentId:ownerId}],[{...explicit,troughId:"other"}],
    [{...explicit,untilTick:150}]]) {
    assert.equal(resolveWorldLivestockWaterAuthority(request,150,{...provider,grantAt:()=>next}),null);
  }
  assert.equal(resolveWorldLivestockWaterAuthority(request,99,provider),null);
  assert.equal(resolveWorldLivestockWaterAuthority(request,200,provider),null);
});
test("wrong ID, decoration, foreign owner, absent farm association or ambiguous placements fail closed",()=>{
  const wrongAssets:WaterPlacement[][]=[
    [well,farm,paddock],
    [well,well,farm,paddock,trough],
    [{...well,featureCode:prefix+wellId+"/ORNAMENT"},farm,paddock,trough],
    [well,{...farm,ownerId:""},paddock,trough],
    [well,farm,{...paddock,farmsteadId:"other"},trough],
    [well,farm,paddock,{...trough,paddockId:"other"}],
    [well,farm,paddock,{...trough,ownerId:residentId}],
    [well,farm,paddock,{...trough,featureCode:"other trough"}],
    [well,farm,paddock,{...trough,capacityMl:0}],
  ];
  for(const rows of wrongAssets)
    assert.equal(resolveWorldLivestockWaterAuthority(request,150,{...provider,placements:calls(rows)}),null);
  assert.equal(resolveWorldLivestockWaterAuthority({...request,wellId:"nearby"},150,provider),null);
  assert.equal(resolveWorldLivestockWaterAuthority({...request,paddockId:placeCode+"/PLOT/FIELD/1"},150,provider),null);
  assert.equal(resolveWorldLivestockWaterAuthority({...request,campaignId:"other"},150,provider),null);
});
test("both original asset-bound human workspaces must be legal; no nearest substitute or side effects",()=>{
  for(const role of ["human-draw","human-deposit"] as const)
    assert.equal(resolveWorldLivestockWaterAuthority(request,150,{...provider,workspaceLegal:check=>check.role!==role}),null);
  assert.equal(resolveWorldLivestockWaterAuthority(request,150,{...provider,troughWorkspace:()=>[stand,stand]}),null);
  const noStance={...provider,troughWorkspace:()=>[{...stand,deliveryPoint:{x:NaN,z:8}}]};
  assert.equal(resolveWorldLivestockWaterAuthority(request,150,noStance),null);
  assert.equal(resolveWorldLivestockWaterAuthority(request,150,{...provider,workspaceLegal:()=>{throw Error("missing World authority");}}),null);
  const before=JSON.stringify([assets,svc,explicit,stand]);
  for(let i=0;i<2;i++) assert.ok(resolveWorldLivestockWaterAuthority(request,150,provider));
  assert.equal(JSON.stringify([assets,svc,explicit,stand]),before);
});
