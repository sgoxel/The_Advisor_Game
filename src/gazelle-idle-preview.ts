import curves from "./generated/gazelle/gazelle-stationary-idle-curves-1374.json" with {type:"json"};
import {gazelleModel,type GazelleVisualAngles,type GazellePose,type GazelleTier} from "./gazelle-model.ts";
const TAU=Math.PI*2,frac=(x:number)=>x-Math.floor(x),smooth=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
const zero: GazelleVisualAngles=Object.freeze({headYaw:0,headPitch:0,earLeft:0,earRight:0,tailYaw:0});
const sum=(terms:readonly {harmonic:number;ampDeg:number;phaseRadians:number}[],q:number)=>terms.reduce((n,t)=>n+t.ampDeg*Math.sin(TAU*t.harmonic*q+t.phaseRadians),0);
export const GAZELLE_IDLE_DURATION_S=curves.durationS;
/** Visual phase salt from the existing exact animal ID, never camera/time-of-entry. */
export function gazelleIdlePhase(code:string){let h=2166136261;for(let i=0;i<code.length;i++)h=Math.imul(h^code.charCodeAt(i),16777619);return (h>>>0)/4294967296;}
export function gazelleIdleWeight(speedMps:number,idleState:boolean){return idleState&&Number.isFinite(speedMps)&&speedMps>=0?1-smooth((speedMps-.05)/.30):0;}
/** Continuous exact original curve sampler, not a movement trajectory. */
export function gazelleIdleAnglesAt(q:number,weight=1):GazelleVisualAngles{
 if(!Number.isFinite(q)||!Number.isFinite(weight)||weight<=0)return zero;
 const f=frac(q),w=Math.min(1,weight),c=curves.channels,k=c.tailFlick,u=(f-k.startNormalized)*curves.durationS/k.durationS,
  flick=u>0&&u<1?k.amplitudeDeg*smooth(2*u)*smooth(2*(1-u))*Math.sin(Math.PI*u):0;
 return {headYaw:w*sum(c.headYaw.terms,f),headPitch:w*sum(c.headPitch.terms,f),earLeft:w*sum(c.earLeft.terms,f),earRight:w*sum(c.earRight.terms,f),tailYaw:w*(sum(c.tailSway.terms,f)+flick)};
}
// Extra samples inside the actual short flick window preserve its rise/fall
// without a full-body rig. Fixed finite near-only keys; no per-animal meshes.
const flick=curves.channels.tailFlick;
export const GAZELLE_IDLE_PHASES=Object.freeze([...new Set([...Array.from({length:12},(_,i)=>i/12),...Array.from({length:5},(_,i)=>flick.startNormalized+i/4*flick.durationS/curves.durationS)])].sort((a,b)=>a-b));
const look=[-45,-30,-15,15,30,45] as const;
export type GazelleIdleKey=`idle-${number}-${1|2}`|`gaze-${typeof look[number]}`;
const keys=new Set<GazelleIdleKey>([...GAZELLE_IDLE_PHASES.flatMap((_,i)=>[`idle-${i}-1`,`idle-${i}-2`] as const),...look.map(d=>`gaze-${d}` as const)]);
export const GAZELLE_IDLE_PREVIEW_LIMIT=keys.size;
const meshes=new Map<GazelleIdleKey,ReturnType<typeof gazelleModel>>();
export function gazelleIdlePoseKey(tier:GazelleTier,pose:GazellePose,code:string,elapsedSeconds:number,speedMps:number,idleState:boolean,headYawRad=0):GazelleIdleKey|null{
 const w=gazelleIdleWeight(speedMps,idleState);
 if(tier!=="hero"||pose!=="upright"||!code||!Number.isFinite(elapsedSeconds)||elapsedSeconds<0||w<.25)return null;
 // Attention overrides idle head motion for stationary near animals only;
 // do not create unbounded combinations with tail/ear phase or moving gait.
 const gaze=Number.isFinite(headYawRad)?Math.max(-45,Math.min(45,Math.round(headYawRad*180/Math.PI/15)*15)):0;
 if(gaze&&w>=.75)return `gaze-${gaze as typeof look[number]}`;
 const q=frac(elapsedSeconds/curves.durationS+gazelleIdlePhase(code));let index=0,d=Infinity;
 for(let i=0;i<GAZELLE_IDLE_PHASES.length;i++){const x=Math.abs(q-GAZELLE_IDLE_PHASES[i]),n=Math.min(x,1-x);if(n<d){index=i;d=n;}}
 return `idle-${index}-${w>=.75?2:1}`;
}
/** Caller treats shared immutable-intent buffers as read-only. At most the
 * finite key count can allocate, regardless of herd, timestamp or camera. */
export function gazelleIdlePreviewMesh(key:GazelleIdleKey){
 if(!keys.has(key))throw new RangeError("unknown gazelle idle key");
 let mesh=meshes.get(key);if(mesh)return mesh;
 let angles:GazelleVisualAngles;
 if(key.startsWith("gaze-"))angles={...zero,headYaw:Number(key.slice(5))};
 else{const [,i,w]=key.split("-");angles=gazelleIdleAnglesAt(GAZELLE_IDLE_PHASES[Number(i)],Number(w)/2);}
 mesh=gazelleModel("hero","upright",angles);meshes.set(key,mesh);return mesh;
}
export const gazelleIdlePreviewCacheSize=()=>meshes.size;
