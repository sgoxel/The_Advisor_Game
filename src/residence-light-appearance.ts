import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {LitResident} from "./night-lighting.ts";
import {residentLightsBuilding} from "./night-lighting.ts";

type Stamp=Readonly<{tileKey:string;serial:number;seed:string;interiorId:string}>;
type OwnerProof=Readonly<{ok:boolean;scope?:string;actor?:string;home?:string;portal?:string}>;
export type ReadOnlyResidenceLightAppearance={ownerId:string;interiorId:string;x:number;z:number;powered:boolean};
export function ordinaryResidenceLightOwner(source:ResidenceInteriorSource){
 const {ownerId,interiorId}=source;
 return Boolean(ownerId&&!source.farmsteadInteriorPilot&&!source.watchhouseInteriorPilot&&!source.forgeInteriorPilot&&
  !source.keepInteriorPilot&&!source.chateauInteriorPilot&&source.closedLeafDetailRange&&
  interiorId.endsWith("/"+ownerId.replace("/RESIDENT/","/RESIDENCE/")));
}
/** Debug allows seeing the same native house, not owning it or writing a switch.
 * Use the genuine resident identity/portal proof only to recognize the authored
 * house. This cannot grant the current actor any capability. */
export function certifyReadOnlyResidenceLight(source:ResidenceInteriorSource,installed:Stamp,opened:Stamp,
 debugOnly:boolean,hasSwitchAccess:boolean,owner:OwnerProof):ReadOnlyResidenceLightAppearance|undefined{
 const {ownerId,interiorId,centreX,centreZ}=source;
 if(!debugOnly||hasSwitchAccess||!ownerId||!ordinaryResidenceLightOwner(source)||
    !owner.ok||owner.scope!=="camera-only"||owner.actor!==ownerId||!owner.home||!owner.portal||
    owner.portal!==owner.home+"/ENTRANCE"||!interiorId.endsWith("/"+owner.home)||
    !installed.seed||!interiorId.startsWith(installed.seed+"/")||!ownerId.startsWith(installed.seed+"/")||!installed.tileKey.startsWith(installed.seed+"/PLANET/")||
    !Number.isSafeInteger(installed.serial)||installed.serial<=0||
    installed.interiorId!==interiorId||opened.interiorId!==interiorId||opened.seed!==installed.seed||
    opened.tileKey!==installed.tileKey||opened.serial!==installed.serial||
    ![centreX,centreZ].every(Number.isFinite))return;
 return {ownerId,interiorId,x:centreX,z:centreZ,powered:false};
}
/** Consume the SAME actual current occupancy decision used by the facade.
 * If the facade layer is hidden, query at most this one active known owner.
 * A missing/failing resident projection is never an occupied positive. */
export function readOnlyResidencePower(appearance:ReadOnlyResidenceLightAppearance,lightingPeriod:boolean,
 occupied:ReadonlySet<string>,includedInFacadeQuery:boolean,resolve:(id:string)=>LitResident|undefined){
 if(!lightingPeriod)return false;
 if(includedInFacadeQuery)return occupied.has(appearance.interiorId);
 const resident=resolve(appearance.ownerId);
 return !!resident&&residentLightsBuilding(resident,{code:appearance.interiorId,kind:"residence",x:appearance.x,z:appearance.z});
}
