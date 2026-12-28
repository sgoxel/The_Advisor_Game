/** Exact-identity World adapter. Nothing here creates water, claims potability,
 * places assets, alters ownership or authorizes animal use. The caller must
 * supply complete exact-ID lookups of emitted/resolved World assets, canonical
 * physical workspace evidence, and explicit historical Simulation service data.
 * null/missing/ambiguous records fail closed, without any nearest-asset search. */
export type SourcePoint = Readonly<{x: number; z: number}>;
type IdentifiedPlacement = Readonly<{id: string; featureCode: string; placeCode: string; point: SourcePoint}>;
type Well = IdentifiedPlacement & Readonly<{kind: "well"}>;
type Farm = IdentifiedPlacement & Readonly<{kind: "farmstead"; ownerId: string}>;
type Paddock = IdentifiedPlacement & Readonly<{kind: "paddock"; farmsteadId: string; ownerId: string}>;
type Trough = IdentifiedPlacement & Readonly<{kind: "trough"; farmsteadId: string; paddockId: string; ownerId: string; capacityMl: number}>;
export type WaterPlacement = Well | Farm | Paddock | Trough;
export type WaterDesignation = Readonly<{
  campaignId: string; placeCode: string; wellId: string; farmsteadId: string; paddockId: string; troughId: string; residentId: string;
}>;
type Interval = Readonly<{fromTick: number; untilTick: number}>;
export type WellService = Interval & Readonly<{
  campaignId: string; placeCode: string; wellId: string; enabled: boolean; potable: boolean;
  /** Conservative allocated opening volume, not future stock or unlimited well yield. */
  capacityMl: number; openingStockMl: number; drawPoint: SourcePoint;
}>;
export type ResidentDrawGrant = Interval & WaterDesignation & Readonly<{
  enabled: boolean; allowHumanDraw: boolean; perTripMl: number;
}>;
export type TroughWorkspace = Readonly<{
  placeCode: string; troughId: string; deliveryPoint: SourcePoint;
}>;
export type WorkspaceCheck = Readonly<{
  placeCode: string; featureCode: string; role: "human-draw" | "human-deposit"; point: SourcePoint;
}>;
export type WorldWaterInputs = Readonly<{
  /** Return complete matching canonical records (may include duplicates); max one accepted. */
  placements: (placeCode: string, exactId: string) => readonly WaterPlacement[] | null;
  wellServiceAt: (designation: WaterDesignation, tick: number) => readonly WellService[] | null;
  grantAt: (designation: WaterDesignation, tick: number) => readonly ResidentDrawGrant[] | null;
  troughWorkspace: (placeCode: string, exactTroughId: string) => readonly TroughWorkspace[] | null;
  /** Bind the stance to this actual feature, within normal reach and collision-clear, dry, deck-free, legal. */
  workspaceLegal: (check: WorkspaceCheck) => boolean;
}>;
const identity = (v: unknown): v is string => typeof v === "string" && /^[\x21-\x7e]{1,384}$/.test(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const positive = (v: unknown): v is number => whole(v) && v > 0;
const point = (v: SourcePoint | null | undefined): v is SourcePoint =>
  !!v && Number.isFinite(v.x) && Number.isFinite(v.z);
const active = (v: Interval, tick: number) => whole(v.fromTick) && whole(v.untilTick) &&
  v.fromTick <= tick && tick < v.untilTick;
const only = <T>(data: readonly T[] | null) => Array.isArray(data) && data.length === 1 ? data[0] : undefined;
const designationKeys = ["campaignId","placeCode","wellId","farmsteadId","paddockId","troughId","residentId"] as const;

export function resolveWorldLivestockWaterAuthority(request: WaterDesignation, tick: number, world: WorldWaterInputs) {
  if (!request || !whole(tick) || !designationKeys.every(k=>identity(request[k]))) return null;
  const d = Object.freeze({...request}), {placeCode,wellId,farmsteadId,paddockId,troughId,residentId} = d;
  if (wellId!==placeCode+"/PLOT/WELL" || farmsteadId!==placeCode+"/PLOT/FARMSTEAD" ||
    !paddockId.startsWith(placeCode+"/PLOT/FIELD/") || !/^\d+$/.test(paddockId.slice((placeCode+"/PLOT/FIELD/").length)) ||
    !residentId.startsWith(placeCode+"/RESIDENT/") || !/^\d+$/.test(residentId.slice((placeCode+"/RESIDENT/").length)) ||
    new Set([wellId,farmsteadId,paddockId,troughId]).size!==4) return null;
  try {
    function get<K extends WaterPlacement["kind"]>(id: string, kind: K) {
      const a = only(world.placements(placeCode,id));
      return a && a.id===id && a.kind===kind && a.placeCode===placeCode && identity(a.featureCode) && point(a.point) ?
        a as Extract<WaterPlacement,{kind:K}> : undefined;
    }
    const well=get(wellId,"well"), farm=get(farmsteadId,"farmstead"), paddock=get(paddockId,"paddock"), trough=get(troughId,"trough");
    if (!well || !farm || !paddock || !trough ||
      !well.featureCode.endsWith("/"+wellId) || !farm.featureCode.endsWith("/"+farmsteadId) || !paddock.featureCode.endsWith("/"+paddockId) ||
      trough.featureCode!==troughId || new Set([well.featureCode,farm.featureCode,paddock.featureCode,trough.featureCode]).size!==4 ||
      !identity(farm.ownerId) || !farm.ownerId.startsWith(placeCode+"/RESIDENT/") ||
      !/^\d+$/.test(farm.ownerId.slice((placeCode+"/RESIDENT/").length)) ||
      paddock.ownerId!==farm.ownerId || trough.ownerId!==farm.ownerId ||
      paddock.farmsteadId!==farm.id || trough.farmsteadId!==farm.id || trough.paddockId!==paddock.id ||
      !positive(trough.capacityMl)) return null;

    const service=only(world.wellServiceAt(d,tick)), grant=only(world.grantAt(d,tick)),
      workspace=only(world.troughWorkspace(placeCode,troughId));
    if (!service || service.campaignId!==d.campaignId || service.placeCode!==placeCode ||
      service.wellId!==well.id || !active(service,tick) || service.enabled!==true || service.potable!==true ||
      !positive(service.capacityMl) || !positive(service.openingStockMl) || service.openingStockMl>service.capacityMl ||
      !grant || !designationKeys.every(k=>grant[k]===d[k]) || !active(grant,tick) ||
      grant.enabled!==true || grant.allowHumanDraw!==true || !positive(grant.perTripMl) ||
      !workspace || workspace.placeCode!==placeCode || workspace.troughId!==trough.id ||
      !point(service.drawPoint) || !point(workspace.deliveryPoint)) return null;

    const drawPoint=Object.freeze({...service.drawPoint}), depositPoint=Object.freeze({...workspace.deliveryPoint});
    if (world.workspaceLegal({placeCode,featureCode:well.featureCode,role:"human-draw",point:drawPoint})!==true ||
      world.workspaceLegal({placeCode,featureCode:trough.featureCode,role:"human-deposit",point:depositPoint})!==true) return null;
    return Object.freeze({
      residentId, checkedAtTick:tick,
      source:Object.freeze({id:well.featureCode,capacityMl:service.capacityMl,stockMl:service.openingStockMl}),
      trough:Object.freeze({id:trough.featureCode,placeCode,farmsteadId,paddockId,ownerId:farm.ownerId,capacityMl:trough.capacityMl}),
      drawPoint, depositPoint, perTripMl:Math.min(grant.perTripMl,service.openingStockMl,trough.capacityMl),
      authorityExpiresTick:Math.min(service.untilTick,grant.untilTick),
    });
  } catch { return null; }
}
