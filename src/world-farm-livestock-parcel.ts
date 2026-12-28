/** Optional World-foundation relation. As with a home's dependent garden,
 * the trough inherits the explicitly bound parent owner's identity. This
 * adapter reads canonical resolved/emitted assets; it does not edit plots,
 * terrain, reservations, campaign saves or water rights. */
export const FARM_LIVESTOCK_PARCEL_RULE = "farm-livestock-parcel-v1";
export type FarmPoint = Readonly<{x: number; z: number}>;
export type FarmLocal = Readonly<{eastM: number; forwardM: number}>;
type Foundation = Readonly<{seed: string; foundation: string; placeCode: string}>;
export type FarmParcelRule = Foundation & Readonly<{
  version: typeof FARM_LIVESTOCK_PARCEL_RULE;
  kind: "initial-livestock-parcel-right";
  farmsteadId: string; paddockId: string; ownerId: string;
}>;
type Feature = Readonly<{
  id: string; featureCode: string; placeCode: string; point: FarmPoint;
}>;
type Farm = Feature & Readonly<{kind: "farmstead"; ownerId: string}>;
type Field = Feature & Readonly<{
  kind: "field"; form: string; footprintShape: string; ownerId: string | null;
  yawRad: number; widthM: number; depthM: number;
}>;
export type FarmParcelPlacement = Farm | Field;
type Candidate = Readonly<{
  foundation: Foundation; farmsteadId: string; farmsteadFeatureCode: string;
  paddockId: string; paddockFeatureCode: string; troughId: string; ownerId: string;
  field: Field;
  /** Full oriented footprint plus distinct legal access stances, in paddock-local metres.
   * Enumerator must not search replacement positions. */
  footprint: Readonly<{centre: FarmLocal; widthM: number; depthM: number}>;
  depositStance: FarmLocal; animalStance: FarmLocal;
}>;
export type FarmParcelWorldAuthority = Readonly<{
  /** Exact World-owned queries. Duplicate matches, omission or partial lookups must fail closed. */
  emittedAt: (placeCode: string, exactPlotId: string) => readonly FarmParcelPlacement[] | null;
  /** Complete canonical rights and reservations, not a camera/tile occupancy list.
   * Query by farm, field and proposed trough ID to reject either competing title or footprint owner. */
  claimsFor: (placeCode: string, farmsteadId: string, paddockId: string, troughId: string) => readonly string[] | null;
  /** The same World geometry composer projects the canonical local points and
   * proves the entire footprint and approach clear from roads, walls, water,
   * fences and third-party reservations (the intended parent field is allowed).
   * Must certify dry legal soil plus a connected route to both required stances. */
  verifyLocalPlacement: (candidate: Candidate) => Readonly<{
    verdict: "clear" | "blocked"; featureCode: string; centre: FarmPoint;
    depositStance: FarmPoint; animalStance: FarmPoint;
  }> | null;
}>;
const id = (x: unknown): x is string => typeof x === "string" && /^[\x21-\x7e]{1,384}$/.test(x);
const point = (x: FarmPoint | null | undefined): x is FarmPoint =>
  !!x && Number.isFinite(x.x) && Number.isFinite(x.z);
const distinct = (a: FarmPoint, b: FarmPoint) => a.x !== b.x || a.z !== b.z;
const only = <T>(rows: readonly T[] | null): T | undefined => Array.isArray(rows) && rows.length===1 ? rows[0] : undefined;
const foundationKeys = ["seed","foundation","placeCode"] as const;

/** In a generated World a trusted initialization input supplies the optional
 * versioned rule. Do not call with mutable save data or use as a grant/transfer
 * API. null emits no parcel/trough and does not change the field's current owner. */
export function resolveInitialFarmLivestockParcel(
  world: Foundation, rule: FarmParcelRule | null, authority: FarmParcelWorldAuthority,
) {
  if (!world || !rule || !foundationKeys.every(k=>id(world[k])&&rule[k]===world[k]) ||
    rule.version!==FARM_LIVESTOCK_PARCEL_RULE || rule.kind!=="initial-livestock-parcel-right" ||
    !world.placeCode.startsWith(world.seed+"/") || rule.farmsteadId!==world.placeCode+"/PLOT/FARMSTEAD" ||
    rule.ownerId!==world.placeCode+"/RESIDENT/3" || !id(rule.paddockId) ||
    !rule.paddockId.startsWith(world.placeCode+"/PLOT/FIELD/") ||
    !/^\d+$/.test(rule.paddockId.slice((world.placeCode+"/PLOT/FIELD/").length))) return null;
  const {placeCode}=world, {farmsteadId,paddockId,ownerId}=rule, troughId=paddockId+"/LIVESTOCK-TROUGH";
  if (!id(troughId)) return null;
  try {
    const farm=only(authority.emittedAt(placeCode,farmsteadId)), field=only(authority.emittedAt(placeCode,paddockId));
    if (!farm || farm.kind!=="farmstead" || farm.id!==farmsteadId || farm.placeCode!==placeCode ||
      farm.ownerId!==ownerId || !id(farm.featureCode) || !farm.featureCode.endsWith("/"+farmsteadId) || !point(farm.point) ||
      !field || field.kind!=="field" || field.id!==paddockId || field.placeCode!==placeCode ||
      !id(field.featureCode) || !field.featureCode.endsWith("/"+paddockId) || !point(field.point) ||
      field.ownerId!==null || field.form!=="paddock" || field.footprintShape!=="rectangle" ||
      !Number.isFinite(field.yawRad) || !Number.isFinite(field.widthM) || !Number.isFinite(field.depthM) ||
      field.widthM<4.2 || field.depthM<6 || field.widthM>80 || field.depthM>80) return null;
    const claims=authority.claimsFor(placeCode,farmsteadId,paddockId,troughId);
    if (!Array.isArray(claims) || claims.length!==0) return null;

    // Existing trough dimensions, symmetric inside the paddock. One fixed
    // layout slot; if it conflicts, reject no matter what other fields exist.
    const troughZ=-field.depthM/2+1.4;
    const candidate:Candidate=Object.freeze({
      foundation:Object.freeze({...world}),farmsteadId,farmsteadFeatureCode:farm.featureCode,paddockId,
      paddockFeatureCode:field.featureCode,troughId,ownerId,
      field:Object.freeze({...field,point:Object.freeze({...field.point})}),
      footprint:Object.freeze({centre:Object.freeze({eastM:0,forwardM:troughZ}),widthM:1.9,depthM:.8}),
      depositStance:Object.freeze({eastM:-1.45,forwardM:troughZ+.8}),
      animalStance:Object.freeze({eastM:0,forwardM:troughZ+1.95}),
    });
    const proof=authority.verifyLocalPlacement(candidate);
    if (!proof || proof.verdict!=="clear" || !id(proof.featureCode) || !proof.featureCode.endsWith("/"+troughId) ||
      !point(proof.centre) || !point(proof.depositStance) || !point(proof.animalStance) ||
      !distinct(proof.centre,proof.depositStance) || !distinct(proof.centre,proof.animalStance) ||
      !distinct(proof.depositStance,proof.animalStance)) return null;
    return Object.freeze({
      version:FARM_LIVESTOCK_PARCEL_RULE,foundation:candidate.foundation,
      id:paddockId+"/LIVESTOCK-PARCEL",farmsteadId,farmsteadFeatureCode:farm.featureCode,
      paddockId,paddockFeatureCode:field.featureCode,ownerId,
      trough:Object.freeze({
        id:proof.featureCode,parcelAssetId:troughId,model:"trough" as const,
        footprint:candidate.footprint,centre:Object.freeze({...proof.centre}),
        depositStance:Object.freeze({...proof.depositStance}),animalStance:Object.freeze({...proof.animalStance}),
      }),
    });
  } catch { return null; }
}
