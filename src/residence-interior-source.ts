import {innPortalEligible,INN_CLEAR_SHELL_HEIGHT} from "./inn-portal.ts";
import {butcherPortalEligible,BUTCHER_CLEAR_SHELL_HEIGHT} from "./butcher-portal.ts";
import {forgePortalEligible,FORGE_CLEAR_SHELL_HEIGHT} from "./forge-portal.ts";
import {residenceEntranceWidthM} from "./residence-dimensions.ts";
import {watchhousePortalEligible,WATCHHOUSE_HEIGHT,watchhouseFront} from "./watchhouse-portal.ts";
import {farmsteadPortalFrame} from "./farmstead-portal.ts";
import type {ServiceEntrance} from "./settlement-service-entrance.ts";
import {buildWindowWallFaces,residenceWindowPlan,stockUpperLeftResidenceWindowPlan} from "./residence-window-plan.ts";
import { INTERIOR_PREWARM_RADIUS_M, rectangularInteriorDistanceSquaredM, type InteriorPrewarmSource } from "./interior-prewarm.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

type ResidenceFeature = Readonly<{
  kind: string;
  code: string;
  ownerId?:string;
  x: number;
  y: number;
  z: number;
  widthM?: number;
  depthM?: number;
  yawRad?: number;
  entranceX?: number;
  entranceZ?: number;
  house?: { wallHeightM: number; storeys?:number; roomCount?:number; houseType?: "shack"|"cottage"|"townhouse"|"large-house" };
  urban?:boolean;
  capacity?:number;
  residents?:number;
  fpsSupplement?: boolean;
  service?: string;
  serviceEntrance?:ServiceEntrance;
  shop?: string;
}>;

export interface ResidenceInteriorSource {
  readonly interiorId: string;
  readonly ownerId?:string;
  readonly recipeVersion: "residence-entry-1";
  readonly centreX: number;
  readonly centreY: number;
  readonly centreZ: number;
  readonly halfWidthM: number;
  readonly halfDepthM: number;
  readonly unitsPerMetreX: number;
  readonly unitsPerMetreZ: number;
  readonly sinYaw: number;
  readonly cosYaw: number;
  readonly entranceX: number;
  readonly entranceZ: number;
  readonly authoredStoreys?:number;
  /** Authored room count; absent when the owning feature did not supply a valid program. */
  readonly authoredRoomCount?: number;
  readonly authoredWallHeightM?:number;
  /** Only fields directly supplied by the canonical owning feature. */
  readonly layoutHints?:Readonly<{houseType?: "shack"|"cottage"|"townhouse"|"large-house";urban?:boolean;capacity?:number;residents?:number}>;
  readonly hasWindowOpenings?:true;
  /** Native facade owns only upper-left apertures and the continuous left wall. */
  readonly hasUpperLeftWindowOpenings?:true;
  readonly keepInteriorPilot?:true;
  readonly farmsteadInteriorPilot?:true;
  readonly watchhouseInteriorPilot?:true;
  readonly forgeInteriorPilot?:true;
  readonly butcherInteriorPilot?:true;
  readonly innInteriorPilot?:true;
  readonly entranceAcrossM?:number;
  readonly chateauInteriorPilot?:true;
  readonly openingWidthM: number;
  readonly openingHeightM: number;
  /** Half-open offsets in the exact emitted detail index buffer. Not an open-door flag. */
  readonly closedLeafDetailRange?: readonly [start: number, end: number];
}

const localOffset = (source: ResidenceInteriorSource, x: number, z: number) => {
  const east = wrapSourceX(x - source.centreX) / source.unitsPerMetreX;
  const south = (z - source.centreZ) / source.unitsPerMetreZ;
  return [east * source.cosYaw - south * source.sinYaw, east * source.sinYaw + south * source.cosYaw] as const;
};

/** Use only canonical features emitted by the close detail tile, never a new world query. */
export function residenceInteriorSource(feature: ResidenceFeature, tileSize: number): ResidenceInteriorSource | undefined {
  const farmstead=farmsteadPortalFrame(feature),watchhouse=watchhousePortalEligible(feature),forge=forgePortalEligible(feature),butcher=butcherPortalEligible(feature),inn=innPortalEligible(feature);
  if (!(tileSize > 0 && tileSize <= 8) || (feature.kind !== "residence"&&!farmstead&&!watchhouse&&!forge&&!butcher&&!inn) || feature.fpsSupplement || !feature.code) return;
  const { x, y, z, widthM, depthM, yawRad, entranceX, entranceZ } = feature;
  const wallHeightM = farmstead?4.8:watchhouse?WATCHHOUSE_HEIGHT:forge?FORGE_CLEAR_SHELL_HEIGHT:butcher?BUTCHER_CLEAR_SHELL_HEIGHT:inn?INN_CLEAR_SHELL_HEIGHT:feature.house?.wallHeightM;
  if (widthM === undefined || depthM === undefined || yawRad === undefined ||
      entranceX === undefined || entranceZ === undefined || wallHeightM === undefined ||
      ![x, y, z, widthM, depthM, yawRad, entranceX, entranceZ, wallHeightM].every(Number.isFinite) ||
      widthM <= 0 || depthM <= 0 || wallHeightM <= .3) return;
  const roomCount = feature.house?.roomCount;
  const units = sourceUnitsPerMetreAt(z);
  const hints:NonNullable<ResidenceInteriorSource["layoutHints"]>={
    ...(feature.house?.houseType?{houseType:feature.house.houseType}:{}),
    ...(typeof feature.urban==="boolean"?{urban:feature.urban}:{}),
    ...(Number.isSafeInteger(feature.capacity)&&feature.capacity!>=0?{capacity:feature.capacity}:{}),
    ...(Number.isSafeInteger(feature.residents)&&feature.residents!>=0?{residents:feature.residents}:{}),
  };
  const source: ResidenceInteriorSource = {
    interiorId: feature.code, ...(Object.keys(hints).length?{layoutHints:hints}:{}), ...(feature.ownerId?{ownerId:feature.ownerId}:{}), recipeVersion: "residence-entry-1",
    centreX: x, centreY: y, centreZ: z, halfWidthM: farmstead?.halfWidthM??widthM / 2, halfDepthM: farmstead?.halfDepthM??depthM / 2,
    unitsPerMetreX: units.x, unitsPerMetreZ: units.z, sinYaw: Math.sin(yawRad+(farmstead?.wallYaw??0)), cosYaw: Math.cos(yawRad+(farmstead?.wallYaw??0)),
    entranceX, entranceZ, authoredStoreys:feature.house?.storeys??1, authoredWallHeightM:wallHeightM,
    ...(roomCount !== undefined && Number.isSafeInteger(roomCount) && roomCount > 0 ? {authoredRoomCount:roomCount} : {}),
    // Match geometry.ts' existing close facade. Do not widen an authored opening here.
    openingWidthM: (farmstead||watchhouse||forge||butcher||inn)?feature.serviceEntrance!.width:residenceEntranceWidthM(widthM,depthM,feature.house),
    openingHeightM: (farmstead||watchhouse||forge||butcher||inn)?feature.serviceEntrance!.height:Math.min(2.2, wallHeightM - .3),
  };
  const [lx, lz] = localOffset(source, entranceX, entranceZ);
  if(inn)return Math.abs(lx-feature.serviceEntrance!.x)<1e-5&&Math.abs(lz-source.halfDepthM)<1e-5?{...source,innInteriorPilot:true,entranceAcrossM:feature.serviceEntrance!.x,authoredStoreys:2}:undefined;
  if(butcher)return Math.abs(lx-feature.serviceEntrance!.x)<1e-5&&Math.abs(lz-source.halfDepthM)<1e-5?{...source,butcherInteriorPilot:true,entranceAcrossM:feature.serviceEntrance!.x,authoredStoreys:1,authoredRoomCount:1}:undefined;
  if(forge)return Math.abs(lx-feature.serviceEntrance!.x)<1e-5&&Math.abs(lz-source.halfDepthM)<1e-5?{...source,forgeInteriorPilot:true,entranceAcrossM:feature.serviceEntrance!.x,authoredStoreys:1,authoredRoomCount:1}:undefined;
  if(watchhouse)return watchhouseFront(feature.serviceEntrance!.x)&&Math.abs(lx-feature.serviceEntrance!.x)<1e-5&&Math.abs(lz-source.halfDepthM)<1e-5?{...source,watchhouseInteriorPilot:true,entranceAcrossM:feature.serviceEntrance!.x,authoredStoreys:1,authoredRoomCount:1}:undefined;
  if(farmstead)return Math.abs(lx-farmstead.across)<1e-5&&Math.abs(lz-source.halfDepthM)<1e-5?
    {...source,farmsteadInteriorPilot:true,entranceAcrossM:farmstead.across,authoredStoreys:1,authoredRoomCount:1}:undefined;
  if (!(Math.abs(lx) <= .03 && Math.abs(lz - source.halfDepthM) <= .03)) return;
  // For the first supported shell, all four generated walls enclose exactly
  // the authored room. Deep rooms with a capped back wall and shops retain their old shell.
  const windows=(feature.house?.storeys??1)===1&&depthM<=9.3&&wallHeightM>=2.2&&
    !feature.shop&&!["farmstead","blacksmith","market","merchant"].includes(feature.service??"")
      ? residenceWindowPlan(widthM,depthM,wallHeightM,1,source.openingWidthM,source.openingHeightM) : undefined;
  if(windows&&buildWindowWallFaces(windows,source.openingWidthM,source.openingHeightM))return {...source,hasWindowOpenings:true};
  // A bounded stock shape, not the deeper shell's capped rear façade. No
  // shop/service, unknown owner, unsupported footprint or far source.
  if(source.authoredStoreys===2&&source.authoredRoomCount===6&&source.layoutHints?.houseType==="large-house"&&
      source.ownerId&&!feature.shop&&!feature.service&&
      stockUpperLeftResidenceWindowPlan(widthM,depthM,wallHeightM,source.openingWidthM,source.openingHeightM))
    return {...source,hasUpperLeftWindowOpenings:true};
  return source;
}

/** Preparation eligibility is separate from permission to enter. */
export function residencePrewarmCandidate(source: ResidenceInteriorSource, x: number, z: number): InteriorPrewarmSource {
  const [lx, lz] = localOffset(source, x, z);
  const distanceSquaredM = rectangularInteriorDistanceSquaredM(lx, lz, [source.halfWidthM, source.halfDepthM], "exterior-wall");
  const limitSquaredM = INTERIOR_PREWARM_RADIUS_M ** 2;
  // Map wrapping and local-axis conversion can put the exact boundary
  // a few nanometres inside it. Canonicalize only that round-off interval.
  return {
    interiorId: source.interiorId,
    recipeVersion: source.recipeVersion,
    distanceSquaredM: Math.abs(distanceSquaredM - limitSquaredM) <= 1e-7 ? limitSquaredM : distanceSquaredM,
    mayPrepare: true,
  };
}

/** Horizontal reach from the exterior side of this exact authored entrance. */
export function residenceDoorReach(source:ResidenceInteriorSource,x:number,z:number):number|undefined {
  if(!Number.isFinite(x)||!Number.isFinite(z))return;
  const [px,pz]=localOffset(source,x,z);
  const [doorX,doorZ]=localOffset(source,source.entranceX,source.entranceZ);
  const across=px-doorX, outside=pz-doorZ;
  const distance=Math.hypot(across,outside);
  if(!Number.isFinite(distance)||outside<0.10||distance>2.50||
     Math.abs(across)>source.openingWidthM/2+.25)return;
  return distance;
}


/** Shared render/contact authority. Do not erase the retained capped rear
 * shell simply because one facade side has real upper windows. */
export function residenceFacadeWallOwnership(source:ResidenceInteriorSource):boolean|"left"{
 return source.hasWindowOpenings===true||source.farmsteadInteriorPilot===true||source.watchhouseInteriorPilot===true||source.forgeInteriorPilot===true||source.butcherInteriorPilot===true||source.innInteriorPilot===true?true:source.hasUpperLeftWindowOpenings===true?"left":false;
}
