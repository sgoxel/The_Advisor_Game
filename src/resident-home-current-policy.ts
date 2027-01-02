import type {ResidentProvenance} from "./resident-provenance-packet.ts";
import type {Resident} from "./simulation.ts";

/** Narrow current-schedule-only room admission. Sleeping has an authored
 * deterministic room purpose; wake/meal/other home activities need their own
 * semantic room rule. No commute, history, or protected/unknown state here. */
export function mayCertifyCurrentHomeSleep(provenance:ResidentProvenance,activity:Readonly<{kind:string;anchor:string;indoors:boolean}>):boolean{
 return provenance.kind==="known-untouched"&&activity.kind==="sleep"&&activity.anchor==="home"&&activity.indoors;
}
export function hasCurrentHomeSleepFact(
 resident:Pick<Resident,"activity"|"grounded"|"indoors"|"code"|"homeOwner"|"homeBuilding"|"homeEntrance"|"route"|"x"|"z"|"homeIndoorTiming">,
 tick:number,
):boolean{
 const timing=resident.homeIndoorTiming;
 return Number.isSafeInteger(tick)&&tick>=0&&resident.activity==="sleep"&&resident.grounded&&resident.indoors&&
   resident.code===resident.homeOwner&&resident.homeEntrance===resident.homeBuilding+"/ENTRANCE"&&resident.route===resident.homeEntrance&&
   [resident.x,resident.z].every(Number.isFinite)&&!!timing&&Number.isFinite(timing.dayStartTick)&&timing.dayStartTick<=tick&&
   timing.arrivedTick===undefined&&timing.entryActivity===undefined&&
   (timing.departureTick===undefined||Number.isFinite(timing.departureTick)&&tick<timing.departureTick);
}

/** One separately managed opened-home owner visual may coexist with the
 * progressively admitted exterior pool. Its query page size is not a total
 * render budget. The same canonical resident may never be drawn twice. */
export function independentHomeOwnerAdmission(actorCode:string,streetCodes:readonly string[]){
 return !streetCodes.includes(actorCode);
}
