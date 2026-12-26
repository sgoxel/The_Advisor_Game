import {TIME_SCALE,FANTASY_DAY_SECONDS} from "./clock.ts";
import {DOG_WALK_MPS,dogNativeWalkAt,dogWalkStart,type DomesticDog} from "./domestic-dog.ts";
import {trackDogWalk} from "./domestic-dog-focus.ts";
import {createOwnedDogAlertPatrol} from "./dog-alert-patrol.ts";
import type {DogPresentationLane} from "./dog-owned-lane.ts";
import type {FocusFootprint,MetricRoutePoint} from "./focus-locomotion.ts";

/** The next actual SEED-scheduled departure, using the dog's local day/clock.
 * A caller cannot supply a guessed future window or delay the native walk. */
export function nextNativeDogDepartureTick(dog:DomesticDog,tick:number){
 if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError("invalid native dog tick");
 const native=dogNativeWalkAt(dog,tick),day=native.day;
 // localDayIndex is absolute calendar day, whereas tickAtLocalTime accepts
 // origin-relative day. Compare actual seconds remaining, as trackDogWalk.
 const choices=[dogWalkStart(dog,day,"morning")-native.second,
  dogWalkStart(dog,day,"afternoon")-native.second,
  FANTASY_DAY_SECONDS+dogWalkStart(dog,day+1,"morning")-native.second];
 return tick+Math.min(...choices.filter(t=>t>0));
}
/** Each leg's final clamped substep may consume one complete native tick.
 * Two buffer ticks preserve an actual home interval before native departure. */
export function dogAlertReserveTicks(dog:DomesticDog){
 const len=dog.lane.at(-1)?.distance??0;
 if(!Number.isFinite(len)||len<3||len>45)return Infinity;
 return 2*Math.ceil(len/DOG_WALK_MPS*TIME_SCALE)+2;
}
export type DogAlertAuthorityInput=Readonly<{receipt:DogPresentationLane;installed:boolean;alert:boolean}>;
export type DogAlertAuthorityRead=ReturnType<NonNullable<ReturnType<typeof trackDogWalk>>["read"]>&Readonly<{mode:"native"|"alert"}>;
/** Persistent local runtime authority alongside the existing stock route
 * cursor, not a render mesh displacement. Hold the exact installed lane
 * receipt for its owner epoch. The caller supplies an actual observed alert,
 * not camera/FPS focus, and retains this adapter while the receipt is active.
 * Loss/replacement/rewind invalidates it irreversibly: read() is null, never
 * an ungrounded fallback pose. Re-admit through the normal owner fixture. */
export function createDogNativeAlertAuthority(receipt:DogPresentationLane,startTick:number,project:(p:{x:number;z:number})=>MetricRoutePoint){
 if(!Number.isSafeInteger(startTick)||startTick<0||!Number.isFinite(receipt.supportOffsetM)||receipt.supportOffsetM<0||receipt.supportOffsetM>.09)return null;
 const dog=receipt.dog,base=trackDogWalk(dog,startTick,project),extra=createOwnedDogAlertPatrol(dog),reserve=dogAlertReserveTicks(dog);
 if(!base||!extra||!Number.isFinite(reserve))return null;
 let tick=startTick,previousAlert=false,startedAt:number|null=null,departure:number|null=null,invalidReason:string|null=null;
 const read=():DogAlertAuthorityRead|null=>{
  if(invalidReason)return null;
  const p=extra.read();return p.active?{state:p.state,travelM:p.travelM,mode:"alert"}:{...base.read(),mode:"native"};
 };
 function invalidate(reason:string){invalidReason??=reason;return null;}
 const stockHome=()=>{const state=base.read().state;return state.action==="home"&&state.atHome&&base.matchesNative()&&dogNativeWalkAt(dog,tick).action==="home";};
 return {extentM:base.extentM,read,matchesNative:()=>!invalidReason&&!extra.read().active&&base.matchesNative(),
  evidence:()=>({code:dog.code,ownerId:dog.ownerId,homeId:dog.homeId,tick,active:!invalidReason&&extra.read().active,reserveTicks:reserve,startedAt,departure,invalidReason}),
  step(nextTick:number,area:FocusFootprint|undefined,input:DogAlertAuthorityInput):DogAlertAuthorityRead|null{
   if(invalidReason)return null;
   if(input.receipt!==receipt||input.installed!==true)return invalidate("installed native lane receipt lost or replaced");
   if(!Number.isSafeInteger(nextTick)||nextTick<tick)return invalidate("native timeline rewound or invalid");
   // Previous alert applies over actual elapsed ticks. A newly observed
   // target at nextTick never retroactively advances an older cursor.
   // Bound the loop by the complete reserved native corridor duration even
   // after a long pause; when returned, the normal stock cursor takes over.
   let remaining=nextTick-tick;
   while(remaining>0&&extra.read().active){
    if(startedAt===null||departure===null||tick>=departure)return invalidate("extra patrol exceeded native reservation");
    const p=extra.step(1/TIME_SCALE,previousAlert,dog,true,true);
    if(!p)return invalidate("native patrol receipt rejected");
    tick++;remaining--;
    if(!p.active){startedAt=null;departure=null;break;}
    if(tick-startedAt>reserve)return invalidate("extra patrol exceeded bounded native duration");
   }
   // The stock cursor is advanced through the identical time/focus interval;
   // it is never paused or reset by the optional behaviour.
   base.step(nextTick,area);tick=nextTick;
   if(extra.read().active&&!stockHome())return invalidate("native schedule resumed before extra patrol returned");
   previousAlert=input.alert===true;
   if(extra.read().active){
    // Release can reverse the current lane cursor at zero elapsed movement.
    const p=extra.step(0,previousAlert,dog,true,true);if(!p)return invalidate("native patrol receipt rejected");
    if(!p.active){startedAt=null;departure=null;}
   }else if(!previousAlert){extra.step(0,false,dog,false,true);}
   else if(stockHome()){
    const next=nextNativeDogDepartureTick(dog,tick);
    if(Number.isFinite(next)&&next-tick>=reserve){
     const p=extra.step(0,true,dog,true,true);
     if(!p)return invalidate("native patrol receipt rejected");
     if(p.active){startedAt=tick;departure=next;}
    }
   }
   return read();
  },invalidate};
}
