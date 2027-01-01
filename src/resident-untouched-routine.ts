/** Narrow local routine policy for proven untouched records only.
 * Recorded/protected and unknown histories must remain under main/legacy authority.
 * A schedule anchor is NOT a historical arrival receipt. */
import {chooseResidentPolicy,type ResidentProvenance} from "./resident-provenance-packet.ts";
import type {ActiveLivingRoute} from "./living-route-admission.ts";

export type RoutineStep<Anchor extends string=string>=Readonly<{kind:string;anchor:Anchor;start:number}>;
export type UntouchedRoutineDecision="legacy-authority"|"protected-main"|"stationary"|"stationary-commute-same-anchor"|"current-walk"|"deferred-walk";

export function untouchedRoutineDecision(provenance:ResidentProvenance,plan:readonly RoutineStep[],index:number,
 reach?:Omit<ActiveLivingRoute,"active">):UntouchedRoutineDecision{
 if(provenance.kind==="protected")return "protected-main";
 if(provenance.kind!=="known-untouched"||!Number.isSafeInteger(index)||index<0||index>=plan.length)return "legacy-authority";
 const step=plan[index];
 if(step.kind!=="commute")return "stationary";
 // A duplicated homeward commute in the actual guard plan has no new leg.
 // The currently scheduled prior anchor is authoritative only for untouched.
 if(index===0||plan[index-1].anchor===step.anchor)return "stationary-commute-same-anchor";
 return chooseResidentPolicy(provenance,"walking",reach)==="defer-far-current-walk"?"deferred-walk":"current-walk";
}

/** Current nominal leg's maximum possible travel over its scheduled window,
 * not all earlier routes or arbitrary detour size. The existing timedWalkOnPath
 * moves at no more than GOOD_ROAD_WALK_SPEED_MPS. Include any visible
 * interpolation window supplied by the actual query caller. Unknown fields
 * require validation rather than skip. */
export function currentUntouchedWalkReach(plan:readonly RoutineStep[],index:number,dayEnd:number,maxSpeed:number,lookAhead=0){
 if(!Number.isSafeInteger(index)||index<=0||index>=plan.length||plan[index].kind!=="commute"||
  ![dayEnd,maxSpeed,lookAhead,plan[index].start].every(Number.isFinite)||maxSpeed<=0||lookAhead<0)return undefined;
 const end=plan[index+1]?.start??dayEnd,duration=end-plan[index].start;
 if(!Number.isFinite(end)||duration<0)return undefined;
 const reach=(duration+lookAhead)*maxSpeed;
 return Number.isFinite(reach)?reach:undefined;
}

/** Execution adapter for the exact branch, allowing source-light proof that
 * far/stationary records never invoke route work, and protected actors never
 * fall through to a nominal SEED anchor. No new queue/cache or actor state. */
export function evaluateUntouchedRoutine<T>(decision:UntouchedRoutineDecision,handlers:{
 legacy:()=>T;protected:()=>T;stationary:(sameAnchorCommute:boolean)=>T;currentWalk:()=>T;
}):{kind:"resolved";value:T}|{kind:"deferred"}{
 switch(decision){
  case "protected-main":return {kind:"resolved",value:handlers.protected()};
  case "legacy-authority":return {kind:"resolved",value:handlers.legacy()};
  case "stationary":return {kind:"resolved",value:handlers.stationary(false)};
  case "stationary-commute-same-anchor":return {kind:"resolved",value:handlers.stationary(true)};
  case "current-walk":return {kind:"resolved",value:handlers.currentWalk()};
  case "deferred-walk":return {kind:"deferred"};
 }
}


/** A verified protected record with a live movement cursor belongs to MAIN,
 * not the worker's analytic routine. Profile-only/accepted-journey records
 * retain separate compatibility paths pending their own current authority. */
export function workerDefersToCarriedResident(provenance:ResidentProvenance):boolean{
 return provenance.kind==="protected"&&!provenance.record.acceptedJourney&&
   (provenance.record.movement==="carried"||provenance.record.movement==="held"||provenance.record.movement==="blocked");
}

/** A current-schedule admission can merge only into an actually reached,
 * independently grounded, NON-walking current appointment. A carried actor
 * may finish its actual leg before the nominal commute ends: retain its
 * authoritative cursor until the next settled appointment. Legacy checkpoint
 * convergence remains explicitly separate, not an inferred current proof. */
export function mayMergeCarriedCurrentSchedule(currentSchedule:boolean|undefined,activityKind:string):boolean{
 return currentSchedule===true&&activityKind!=="commute";
}
