/** Pure Simulation water service. World assets and historical action proofs
 * come from Simulation, never renderer/advice/UI/save data. Volumes are integer ml.
 *
 * Finite opening stock is debited on authorized physical draw, becomes water
 * held in the exact carried vessel, and enters a linked trough only on a
 * separately authorized completed arrival. A blocked, cancelled or otherwise
 * failed post-draw trip keeps its allocation and vessel commitment: no automatic
 * refund, free refill, deposit or replacement vessel. Explicit reconciliation
 * is a future action type. No game registration, writer or source is created here. */
export const WATER_SERVICE_VERSION = "livestock-water-service-v2";
const MAX_TRIPS=256, MAX_EVENTS=2*MAX_TRIPS, MAX_ASSETS=64, MAX_ID_LENGTH=384;
const id=(v:unknown):v is string=>typeof v==="string"&&v.length<=MAX_ID_LENGTH&&/^[\x21-\x7e]+$/.test(v);
const tick=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const amount=(v:unknown):v is number=>tick(v)&&v>0;
const ownsKeys=<K extends string>(v:unknown,fields:readonly K[]):v is Record<K,unknown>=>
  !!v&&typeof v==="object"&&Object.keys(v).length===fields.length&&fields.every(f=>Object.hasOwn(v,f));
const compare=(a:string,b:string)=>a===b?0:a<b?-1:1;

export type WaterServiceCampaign=Readonly<{seed:string;campaignId:string;createdAtMs:number;foundation:string}>;
export type WaterOpeningSource=Readonly<{id:string;capacityMl:number;stockMl:number}>;
export type WaterOwnedTrough=Readonly<{
  id:string;placeCode:string;farmsteadId:string;paddockId:string;ownerId:string;capacityMl:number;
}>;
export type WaterDraw=Readonly<{
  journeyId:string;residentId:string;sourceId:string;vesselId:string;troughId:string;drawTick:number;volumeMl:number;
}>;
export type WaterDelivery=WaterDraw&Readonly<{arrivalTick:number}>;
export type WaterDrawProof=Readonly<{
  campaign:WaterServiceCampaign;draw:WaterDraw;status:"drawn"|"not-drawn";
}>;
export type WaterDeliveryProof=Readonly<{
  campaign:WaterServiceCampaign;delivery:WaterDelivery;status:"completed"|"blocked"|"in-progress";
}>;
export type WaterServiceAuthority=Readonly<{
  /** Historical evidence of a physical draw at the correct source stance, irrespective of later journey failure. */
  draw: (journeyId:string)=>WaterDrawProof|null;
  /** Simulation's exact completed-route record, including uninterrupted carry in the same vessel and actual arrival tick. */
  journey: (journeyId:string)=>WaterDeliveryProof|null;
  /** Historical human potable draw right for this resident and source. */
  drawLimitMl: (residentId:string,sourceId:string,tick:number)=>number|null;
  /** Historical held potable-safe vessel identity and usable capacity at this moment. */
  heldCapacityMl: (residentId:string,vesselId:string,tick:number)=>number|null;
  /** This exact linked trough exists and the resident has delivery permission at this historical tick. */
  mayDeliver: (residentId:string,asset:WaterOwnedTrough,tick:number)=>boolean;
}>;
export type WaterReceipt=Readonly<{id:string;kind:"draw";draw:WaterDraw}>|
  Readonly<{id:string;kind:"arrival";delivery:WaterDelivery}>;
export type WaterServiceReceiptLog=Readonly<{
  version:typeof WATER_SERVICE_VERSION;campaign:WaterServiceCampaign;openingKey:string;receipts:readonly WaterReceipt[];
}>;
type Outcome="applied"|"duplicate"|"invalid"|"unauthorized"|"out-of-order"|"conflict"|"insufficient"|"limit"|"no-draw";
const campaignFields=["seed","campaignId","createdAtMs","foundation"] as const;
const drawFields=["journeyId","residentId","sourceId","vesselId","troughId","drawTick","volumeMl"] as const;
const deliveryFields=[...drawFields,"arrivalTick"] as const;
const goodCampaign=(v:unknown):v is WaterServiceCampaign=>ownsKeys(v,campaignFields)&&
  id(v.seed)&&id(v.campaignId)&&tick(v.createdAtMs)&&id(v.foundation);
type DrawValues=Record<(typeof drawFields)[number],unknown>;
const goodDrawFields=(v:DrawValues)=>id(v.journeyId)&&id(v.residentId)&&id(v.sourceId)&&id(v.vesselId)&&
  id(v.troughId)&&tick(v.drawTick)&&amount(v.volumeMl);
const goodDraw=(d:unknown):d is WaterDraw=>ownsKeys(d,drawFields)&&goodDrawFields(d);
const goodDelivery=(d:unknown):d is WaterDelivery=>ownsKeys(d,deliveryFields)&&goodDrawFields(d)&&
  tick(d.drawTick)&&tick(d.arrivalTick)&&d.arrivalTick>d.drawTick;
const sameCampaign=(a:WaterServiceCampaign,b:WaterServiceCampaign)=>campaignFields.every(k=>a[k]===b[k]);
const sameDraw=(a:WaterDraw,b:WaterDraw)=>drawFields.every(k=>a[k]===b[k]);
const sameDelivery=(a:WaterDelivery,b:WaterDelivery)=>sameDraw(a,b)&&a.arrivalTick===b.arrivalTick;

function receiptId(c:WaterServiceCampaign,kind:WaterReceipt["kind"],journeyId:string) {
  return JSON.stringify([WATER_SERVICE_VERSION,c.seed,c.campaignId,c.createdAtMs,c.foundation,kind,journeyId]);
}
function point(r:WaterReceipt):readonly [tick:number,phase:number,journeyId:string] {
  // At one fantasy tick unload/release precedes any same-tick draws. Order
  // within each phase is canonical journey id; Simulation owns event batching.
  return r.kind==="draw"?[r.draw.drawTick,1,r.draw.journeyId]:[r.delivery.arrivalTick,0,r.delivery.journeyId];
}
function before(a:WaterReceipt,b:WaterReceipt) {
  const p=point(a),q=point(b);return (p[0]-q[0]||p[1]-q[1]||compare(p[2],q[2]))<0;
}

/** Bounded session service. Rebuild from identical authoritative opening assets
 * plus replay; never update account balances from caller-provided totals. */
export function createLivestockWaterService(campaign:WaterServiceCampaign,sources:readonly WaterOpeningSource[],
  troughs:readonly WaterOwnedTrough[],authority:WaterServiceAuthority) {
  if(!goodCampaign(campaign)||!Array.isArray(sources)||!Array.isArray(troughs)||
    sources.length>MAX_ASSETS||troughs.length>MAX_ASSETS)return null;
  const fixed=Object.freeze({...campaign}),sourceStock=new Map<string,number>(),troughStock=new Map<string,number>(),
    troughById=new Map<string,WaterOwnedTrough>(),sourceRows:[string,number,number][]=[];
  for(const s of sources) {
    if(!s||!id(s.id)||sourceStock.has(s.id)||!amount(s.capacityMl)||!tick(s.stockMl)||s.stockMl>s.capacityMl)return null;
    sourceRows.push([s.id,s.capacityMl,s.stockMl]);sourceStock.set(s.id,s.stockMl);
  }
  for(const a of troughs) {
    if(!a||!id(a.id)||troughById.has(a.id)||sourceStock.has(a.id)||!id(a.placeCode)||!id(a.farmsteadId)||
      !id(a.paddockId)||!id(a.ownerId)||!amount(a.capacityMl))return null;
    troughById.set(a.id,Object.freeze({...a}));troughStock.set(a.id,0);
  }
  const openingKey=JSON.stringify([sourceRows.sort((a,b)=>compare(a[0],b[0])),
    [...troughById.values()].sort((a,b)=>compare(a.id,b.id)).map(a=>[a.id,a.placeCode,a.farmsteadId,a.paddockId,a.ownerId,a.capacityMl])]);
  const receipts:WaterReceipt[]=[],drawn=new Map<string,WaterDraw>(),arrived=new Map<string,WaterDelivery>(),
    carried=new Map<string,WaterDraw>(),activeVessel=new Set<string>(),activeResident=new Set<string>();
  let applying=false;
  function guard(action:()=>Outcome):Outcome {
    if(applying)return "conflict";
    applying=true;
    try{return action();}catch{return "unauthorized";}finally{applying=false;}
  }
  function draw(input:WaterDraw,atTick:number):Outcome {
    return guard(()=>{
      if(!goodDraw(input)||!tick(atTick)||input.drawTick>atTick)return "invalid";
      const d=Object.freeze({...input}), prior=drawn.get(d.journeyId);
      if(prior)return sameDraw(prior,d)?"duplicate":"conflict";
      if(drawn.size>=MAX_TRIPS)return "limit";
      const record:WaterReceipt=Object.freeze({id:receiptId(fixed,"draw",d.journeyId),kind:"draw",draw:d});
      const last=receipts.at(-1);
      if(last&&!before(last,record))return "out-of-order";
      const available=sourceStock.get(d.sourceId),trough=troughById.get(d.troughId);
      if(available===undefined||!trough)return "invalid";
      const proof=authority.draw(d.journeyId);
      if(!proof||proof.status!=="drawn"||!goodCampaign(proof.campaign)||!sameCampaign(proof.campaign,fixed)||
        !goodDraw(proof.draw)||!sameDraw(proof.draw,d))return "unauthorized";
      const quota=authority.drawLimitMl(d.residentId,d.sourceId,d.drawTick),
        capacity=authority.heldCapacityMl(d.residentId,d.vesselId,d.drawTick);
      if(!amount(quota)||!amount(capacity)||d.volumeMl>Math.min(quota,capacity))return "unauthorized";
      if(activeVessel.has(d.vesselId)||activeResident.has(d.residentId))return "conflict";
      if(available<d.volumeMl||trough.capacityMl<d.volumeMl)return "insufficient";
      sourceStock.set(d.sourceId,available-d.volumeMl);
      drawn.set(d.journeyId,d);carried.set(d.journeyId,d);
      activeResident.add(d.residentId);activeVessel.add(d.vesselId);receipts.push(record);
      return "applied";
    });
  }
  function arrive(input:WaterDelivery,atTick:number):Outcome {
    return guard(()=>{
      if(!goodDelivery(input)||!tick(atTick)||input.arrivalTick>atTick)return "invalid";
      const d=Object.freeze({...input}),prior=arrived.get(d.journeyId);
      if(prior)return sameDelivery(prior,d)?"duplicate":"conflict";
      const start=carried.get(d.journeyId);
      if(!start)return "no-draw";
      if(!sameDraw(start,d))return "conflict";
      const record:WaterReceipt=Object.freeze({id:receiptId(fixed,"arrival",d.journeyId),kind:"arrival",delivery:d});
      const last=receipts.at(-1);
      if(last&&!before(last,record))return "out-of-order";
      const trough=troughById.get(d.troughId), stored=troughStock.get(d.troughId);
      if(!trough||stored===undefined)return "invalid";
      const proof=authority.journey(d.journeyId),capacity=authority.heldCapacityMl(d.residentId,d.vesselId,d.arrivalTick);
      if(!proof||proof.status!=="completed"||!goodCampaign(proof.campaign)||!sameCampaign(proof.campaign,fixed)||
        !goodDelivery(proof.delivery)||!sameDelivery(proof.delivery,d)||!amount(capacity)||d.volumeMl>capacity||
        authority.mayDeliver(d.residentId,trough,d.arrivalTick)!==true)return "unauthorized";
      if(trough.capacityMl-stored<d.volumeMl)return "insufficient";
      troughStock.set(d.troughId,stored+d.volumeMl);
      carried.delete(d.journeyId);arrived.set(d.journeyId,d);
      activeResident.delete(d.residentId);activeVessel.delete(d.vesselId);receipts.push(record);
      return "applied";
    });
  }
  function receiptLog():WaterServiceReceiptLog {
    return Object.freeze({version:WATER_SERVICE_VERSION,campaign:fixed,openingKey,receipts:Object.freeze([...receipts])});
  }
  return Object.freeze({draw,arrive,receiptLog,sourceMl:(key:string)=>sourceStock.get(key),
    troughMl:(key:string)=>troughStock.get(key),carriedMl:(journeyId:string)=>carried.get(journeyId)?.volumeMl??0});
}

/** v1 was a draft and is intentionally unsupported. Replay v2 only against
 * the same authoritative opening assets and historical proofs. No receipt
 * claims future actions or creates a refund from a discarded save. */
export function replayLivestockWaterService(campaign:WaterServiceCampaign,sources:readonly WaterOpeningSource[],
  troughs:readonly WaterOwnedTrough[],authority:WaterServiceAuthority,saved:unknown,atTick:number) {
  if(!tick(atTick)||!goodCampaign(campaign)||!ownsKeys(saved,["version","campaign","openingKey","receipts"] as const)||
    saved.version!==WATER_SERVICE_VERSION||!goodCampaign(saved.campaign)||!sameCampaign(saved.campaign,campaign)||
    !Array.isArray(saved.receipts)||saved.receipts.length>MAX_EVENTS)return null;
  const service=createLivestockWaterService(campaign,sources,troughs,authority);
  if(!service||saved.openingKey!==service.receiptLog().openingKey)return null;
  for(const r of saved.receipts) {
    if(ownsKeys(r,["id","kind","draw"] as const)&&r.kind==="draw"&&goodDraw(r.draw)&&
      r.id===receiptId(campaign,"draw",r.draw.journeyId)&&service.draw(r.draw,atTick)==="applied")continue;
    if(ownsKeys(r,["id","kind","delivery"] as const)&&r.kind==="arrival"&&goodDelivery(r.delivery)&&
      r.id===receiptId(campaign,"arrival",r.delivery.journeyId)&&service.arrive(r.delivery,atTick)==="applied")continue;
    return null;
  }
  return service;
}
