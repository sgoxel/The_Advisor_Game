/**
 * Pure Simulation contract for one completed human delivery. World IDs and
 * historical authorizations come from the authoritative caller, never the
 * renderer/advice/UI/save data. All volumes are integer millilitres.
 *
 * The input source budget is a finite opening allocation, not an automatically
 * refreshed well. A successful trip debits and credits atomically at arrival;
 * an invalid or incomplete trip never changes stock. No calendar refill,
 * drinking/consumption, provider, persistence writer or game binding here.
 */
export const WATER_SERVICE_VERSION = "livestock-water-service-v1";
const MAX_DELIVERIES = 256, MAX_ASSETS = 64, MAX_ID_LENGTH = 384;
const key = (v: unknown): v is string =>
  typeof v === "string" && v.length <= MAX_ID_LENGTH && /^[\x21-\x7e]+$/.test(v);
const tick = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const amount = (v: unknown): v is number => tick(v) && v > 0;
const ownsKeys = <K extends string>(v: unknown, fields: readonly K[]): v is Record<K, unknown> =>
  !!v && typeof v === "object" && Object.keys(v).length === fields.length &&
  fields.every(f => Object.hasOwn(v, f));

export type WaterServiceCampaign = Readonly<{seed: string; campaignId: string; createdAtMs: number; foundation: string}>;
export type WaterOpeningSource = Readonly<{id: string; capacityMl: number; stockMl: number}>;
export type WaterOwnedTrough = Readonly<{
  id: string; placeCode: string; farmsteadId: string; paddockId: string; ownerId: string; capacityMl: number;
}>;
export type WaterDelivery = Readonly<{
  journeyId: string; residentId: string; sourceId: string; vesselId: string; troughId: string;
  drawTick: number; arrivalTick: number; volumeMl: number;
}>;
export type WaterDeliveryProof = Readonly<{
  delivery: WaterDelivery;
  campaign: WaterServiceCampaign;
  status: "completed" | "blocked" | "in-progress";
}>;
export type WaterServiceAuthority = Readonly<{
  /** Simulation's canonical completed-route record, including exact allotted load, uninterrupted vessel carry and endpoints. */
  journey: (journeyId: string) => WaterDeliveryProof | null;
  /** World source identity, potability and the resident's per-trip human draw right at the actual draw tick. */
  drawLimitMl: (residentId: string, sourceId: string, tick: number) => number | null;
  /** Current (at historical tick) grounded resident's held, potable-safe vessel and its usable capacity. */
  heldCapacityMl: (residentId: string, vesselId: string, tick: number) => number | null;
  /** The exact owned, linked farm/paddock trough exists and this resident can deliver to it at tick. */
  mayDeliver: (residentId: string, asset: WaterOwnedTrough, tick: number) => boolean;
}>;
export type WaterReceipt = Readonly<{id: string; delivery: WaterDelivery}>;
export type WaterServiceReceiptLog = Readonly<{
  version: typeof WATER_SERVICE_VERSION; campaign: WaterServiceCampaign; receipts: readonly WaterReceipt[];
}>;
type Outcome = "applied" | "duplicate" | "invalid" | "unauthorized" | "out-of-order" | "conflict" | "insufficient" | "limit";

const campaignFields = ["seed","campaignId","createdAtMs","foundation"] as const;
const deliveryFields = ["journeyId","residentId","sourceId","vesselId","troughId","drawTick","arrivalTick","volumeMl"] as const;
const goodCampaign = (v: unknown): v is WaterServiceCampaign =>
  ownsKeys(v,campaignFields) && key(v.seed) && key(v.campaignId) && tick(v.createdAtMs) && key(v.foundation);
const goodDelivery = (d: unknown): d is WaterDelivery =>
  ownsKeys(d,deliveryFields) && key(d.journeyId) && key(d.residentId) && key(d.sourceId) && key(d.vesselId) &&
  key(d.troughId) && tick(d.drawTick) && tick(d.arrivalTick) && d.drawTick < d.arrivalTick && amount(d.volumeMl);
const sameCampaign = (a: WaterServiceCampaign,b: WaterServiceCampaign) =>
  campaignFields.every(field=>a[field]===b[field]);
const sameDelivery = (a: WaterDelivery,b: WaterDelivery) =>
  deliveryFields.every(field=>a[field]===b[field]);

/** Same Simulation journey gets one identity, even if a conflicting load is submitted. */
function receiptId(c: WaterServiceCampaign, journeyId: string) {
  return JSON.stringify([WATER_SERVICE_VERSION,c.seed,c.campaignId,c.createdAtMs,c.foundation,journeyId]);
}

/** Bounded session service; recreate from identical canonical records plus replay, never patch a total from a save. */
export function createLivestockWaterService(campaign: WaterServiceCampaign, sources: readonly WaterOpeningSource[],
  troughs: readonly WaterOwnedTrough[], authority: WaterServiceAuthority) {
  if (!goodCampaign(campaign) || !Array.isArray(sources) || !Array.isArray(troughs) ||
    sources.length > MAX_ASSETS || troughs.length > MAX_ASSETS) return null;
  const fixedCampaign = Object.freeze({...campaign});
  const sourceStock = new Map<string,number>();
  const troughStock = new Map<string,number>();
  const troughById = new Map<string,WaterOwnedTrough>();
  for (const s of sources) {
    if (!s || !key(s.id) || sourceStock.has(s.id) || !amount(s.capacityMl) || !tick(s.stockMl) || s.stockMl>s.capacityMl) return null;
    sourceStock.set(s.id,s.stockMl);
  }
  for (const a of troughs) {
    if (!a || !key(a.id) || troughById.has(a.id) || sourceStock.has(a.id) || !key(a.placeCode) ||
      !key(a.farmsteadId) || !key(a.paddockId) || !key(a.ownerId) || !amount(a.capacityMl)) return null;
    troughById.set(a.id,Object.freeze({...a})); troughStock.set(a.id,0);
  }
  const receipts: WaterReceipt[] = [], byId = new Map<string,WaterReceipt>();
  let applying = false;
  function apply(input: WaterDelivery, atTick: number): Outcome {
    if (applying) return "conflict";
    applying = true;
    try { return applyOnce(input,atTick); } finally { applying = false; }
  }
  function applyOnce(input: WaterDelivery, atTick: number): Outcome {
    if (!goodDelivery(input) || !tick(atTick) || input.arrivalTick > atTick) return "invalid";
    const d = Object.freeze({...input});
    const id = receiptId(fixedCampaign,d.journeyId), existing = byId.get(id);
    if (existing) return sameDelivery(existing.delivery,d) ? "duplicate" : "conflict";
    if (receipts.length >= MAX_DELIVERIES) return "limit";
    const last = receipts.at(-1);
    // Same fantasy tick is ordered by stable journey ID. Simulation owns batching.
    if (last && (last.delivery.arrivalTick > d.arrivalTick ||
      (last.delivery.arrivalTick === d.arrivalTick && last.delivery.journeyId >= d.journeyId))) return "out-of-order";
    const trough = troughById.get(d.troughId), available = sourceStock.get(d.sourceId), stored = troughStock.get(d.troughId);
    if (!trough || available === undefined || stored === undefined) return "invalid";
    try {
      const proof = authority.journey(d.journeyId);
      if (!proof || proof.status !== "completed" || !goodCampaign(proof.campaign) || !sameCampaign(proof.campaign,fixedCampaign) ||
        !goodDelivery(proof.delivery) || !sameDelivery(proof.delivery,d)) return "unauthorized";
      const quota = authority.drawLimitMl(d.residentId,d.sourceId,d.drawTick);
      const drawCapacity = authority.heldCapacityMl(d.residentId,d.vesselId,d.drawTick);
      const arrivalCapacity = authority.heldCapacityMl(d.residentId,d.vesselId,d.arrivalTick);
      if (!amount(quota) || !amount(drawCapacity) || !amount(arrivalCapacity) ||
        d.volumeMl > Math.min(quota,drawCapacity,arrivalCapacity) ||
        authority.mayDeliver(d.residentId,trough,d.arrivalTick) !== true) return "unauthorized";
    } catch { return "unauthorized"; }
    if (receipts.some(({delivery:p}) => (p.vesselId===d.vesselId || p.residentId===d.residentId) &&
        p.drawTick < d.arrivalTick && d.drawTick < p.arrivalTick)) return "conflict";
    if (available < d.volumeMl || trough.capacityMl-stored < d.volumeMl) return "insufficient";
    const entry = Object.freeze({id,delivery:d});
    sourceStock.set(d.sourceId,available-d.volumeMl); troughStock.set(d.troughId,stored+d.volumeMl);
    byId.set(id,entry); receipts.push(entry);
    return "applied";
  }
  function receiptLog(): WaterServiceReceiptLog {
    return Object.freeze({version:WATER_SERVICE_VERSION,campaign:fixedCampaign,receipts:Object.freeze([...receipts])});
  }
  return Object.freeze({apply,receiptLog,sourceMl:(id:string)=>sourceStock.get(id),troughMl:(id:string)=>troughStock.get(id)});
}

/** All-or-nothing import for the current campaign. Historical authority must still
 * corroborate each receipt: the save itself is not evidence of permission or travel. */
export function replayLivestockWaterService(
  campaign: WaterServiceCampaign, sources: readonly WaterOpeningSource[], troughs: readonly WaterOwnedTrough[],
  authority: WaterServiceAuthority, saved: unknown, atTick: number,
) {
  if (!tick(atTick) || !goodCampaign(campaign) || !ownsKeys(saved,["version","campaign","receipts"] as const) ||
    saved.version!==WATER_SERVICE_VERSION || !goodCampaign(saved.campaign) || !sameCampaign(saved.campaign,campaign) ||
    !Array.isArray(saved.receipts) || saved.receipts.length>MAX_DELIVERIES) return null;
  const service=createLivestockWaterService(campaign,sources,troughs,authority);
  if (!service) return null;
  for (const r of saved.receipts) {
    if (!ownsKeys(r,["id","delivery"] as const) || !goodDelivery(r.delivery) ||
      r.id!==receiptId(campaign,r.delivery.journeyId) || service.apply(r.delivery,atTick)!=="applied") return null;
  }
  return service;
}
