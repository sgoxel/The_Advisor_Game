import type {ResidentFocusCursorReceipt} from "./resident-focus-route.ts";

/** Actor-local timeline. Only a walk with a real mutable-road observation or changed outcome is
 * serialized with this timeline. All native edges are resolved separately
 * against the current immutable owner plan, never accepted from coordinates. */
export const MAX_ROAD_HISTORY_EVENTS=128;
export const MAX_ROAD_HISTORY_BYTES=128*1024;
export type ResidentRoadHistoryEvent=Readonly<{
  tick:number;
  from:ResidentFocusCursorReceipt;
  edges:readonly string[];
  operation:"filter"|"check"|"routine";
  outcome:"unchanged"|"hold"|"release"|"replan";
  routeStamp?:number;
  pending:boolean;
}>;
const OPERATIONS=new Set(["filter","check","routine"]),OUTCOMES=new Set(["unchanged","hold","release","replan"]);
const own=(o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
function decodeEvent(value:unknown,owner:string):ResidentRoadHistoryEvent|undefined{
  if(!value||typeof value!=="object"||Array.isArray(value))return;
  const row=value as ResidentRoadHistoryEvent;
  const keys=Object.keys(row);
  if(keys.length!==(row.outcome==="replan"?7:6)||keys.some(k=>!["tick","from","edges","operation","outcome","routeStamp","pending"].includes(k)))return;
  if(!Number.isSafeInteger(row.tick)||row.tick<0||!row.from||typeof row.from!=="object"||
     Object.keys(row.from).length!==2||!own(row.from,"segment")||!own(row.from,"segmentDistanceM")||
     !Number.isSafeInteger(row.from.segment)||row.from.segment<0||!Number.isFinite(row.from.segmentDistanceM)||row.from.segmentDistanceM<0||
     !OPERATIONS.has(row.operation)||!OUTCOMES.has(row.outcome)||typeof row.pending!=="boolean"||
     row.operation==="filter"&&(row.outcome!=="unchanged"||row.pending)||
     row.operation==="routine"&&row.outcome==="release"||
     row.outcome==="replan"&&(!Number.isSafeInteger(row.routeStamp)||row.routeStamp!<0||row.routeStamp!>0xffffffff)||
     row.outcome!=="replan"&&own(row,"routeStamp")||
     !Array.isArray(row.edges)||row.edges.length>24||
     row.edges.some((e,i)=>typeof e!=="string"||e.length>2048||!e.startsWith(owner+"/STREET/")||i>0&&row.edges[i-1]>=e))return;
  return Object.freeze({tick:row.tick,from:Object.freeze({segment:row.from.segment,segmentDistanceM:row.from.segmentDistanceM}),
    edges:Object.freeze([...row.edges]),operation:row.operation,outcome:row.outcome,pending:row.pending,
    ...(row.outcome==="replan"?{routeStamp:row.routeStamp}: {})});
}
/** Strict shape/size/ordering proof, not an authorization to restore. The
 * caller must replay each outcome and compare it with native route authority. */
export function decodeResidentRoadHistory(value:unknown,owner:string,admissionTick:number,savedTick:number):
  readonly ResidentRoadHistoryEvent[]|undefined {
  if(!owner||owner.length>1024||!Number.isSafeInteger(admissionTick)||!Number.isSafeInteger(savedTick)||
     admissionTick<0||savedTick<admissionTick||!Array.isArray(value)||!value.length||value.length>MAX_ROAD_HISTORY_EVENTS)return;
  let prior=admissionTick,changed=false,size=0;
  const result:ResidentRoadHistoryEvent[]=[];
  for(const raw of value){
    const e=decodeEvent(raw,owner);if(!e||e.tick<prior||e.tick>savedTick)return;
    prior=e.tick;changed ||= e.edges.length>0||e.operation==="check"&&e.outcome!=="unchanged"||e.operation==="routine"&&e.edges.length>0&&e.outcome!=="unchanged";
    size+=JSON.stringify(e).length;if(size>MAX_ROAD_HISTORY_BYTES)return;
    result.push(e);
  }
  return changed?Object.freeze(result):undefined;
}
