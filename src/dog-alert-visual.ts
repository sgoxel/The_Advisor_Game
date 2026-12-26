import curves from "./generated/dog/dog-stationary-alert-curves-1375.json" with {type:"json"};
import {domesticDogModel,type DogVisualAngles,type DogPose,type DogTier} from "./domestic-dog-model.ts";
const frac=(v:number)=>v-Math.floor(v),clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x)),smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const zero:DogVisualAngles=Object.freeze({headYaw:0,headPitchUp:0,earLift:0,tailLift:0});
const radiansToDegrees=(x:number)=>Number.isFinite(x)?x*180/Math.PI:0;
export function dogAlertVisualPhase(id:string){let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return (h>>>0)/4294967296;}
export function dogStationaryVisualWeight(speedMps:number,stationary:boolean){return stationary&&Number.isFinite(speedMps)&&speedMps>=0?1-smooth((speedMps-.05)/.30):0;}
/** Small original neutral idle channels added for stationary weight shift
 * and tail wag. The A4 alert asset is unchanged; these are visual-only,
 * sampled on the same stable owner phase in the existing eight idle keys. */
export function dogNeutralIdleMotionAtPhase(phase01:number,weight=1){
 if(!Number.isFinite(phase01)||!Number.isFinite(weight)||weight<=0)return {bodySwayM:0,tailWagDeg:0};
 const q=2*Math.PI*frac(phase01),w=clamp(weight,0,1);
 return {bodySwayM:.005*w*Math.sin(q+.4),tailWagDeg:6*w*Math.sin(2*q)};
}
/** Caller controls event time (from true alert pulse), not this visual sampler. */
export function dogAlertPoseAt(elapsedS:number):DogVisualAngles{
 if(!Number.isFinite(elapsedS)||elapsedS<=0||elapsedS>=curves.alertPose.durationSeconds)return zero;
 const keys=curves.alertPose.keys;let i=0;while(i+1<keys.length&&keys[i+1].t<elapsedS)i++;
 const a=keys[i],b=keys[i+1],q=smooth((elapsedS-a.t)/(b.t-a.t)),inter=(x:number,y:number)=>x+(y-x)*q;
 return {headYaw:inter(a.headYawDegDelta,b.headYawDegDelta),headPitchUp:inter(a.headPitchUpDegDelta,b.headPitchUpDegDelta),earLift:inter(a.earLiftDeg,b.earLiftDeg),tailLift:inter(a.tailLiftDeg,b.tailLiftDeg)};
}
/** Smoothstep visual target blend from the exact inert curve; no ownership or
 * target decision. Inputs radians, preserving the common attention API. */
export function blendDogAttentionRad(from:number,to:number,elapsedS:number,releasing=false){
 if(!Number.isFinite(from)||!Number.isFinite(to)||!Number.isFinite(elapsedS))return 0;
 const limit=(v:number)=>clamp(v,-28*Math.PI/180,28*Math.PI/180),a=limit(from),b=limit(to);
 return a+(b-a)*smooth(elapsedS/(releasing?curves.attentionTarget.returnSeconds:curves.attentionTarget.blendSeconds));
}
export function dogAlertVisualAngles(id:string,elapsedS:number,speedMps:number,stationary:boolean,headYawRad=0,headPitchRad=0,alertElapsedS?:number,visualWeight=1):DogVisualAngles{
 const w=dogStationaryVisualWeight(speedMps,stationary)*(Number.isFinite(visualWeight)?clamp(visualWeight,0,1):0);
 if(!id||!Number.isFinite(elapsedS)||elapsedS<0||w===0)return zero;
 const a=alertElapsedS===undefined?zero:dogAlertPoseAt(alertElapsedS),alertWeight=a.headPitchUp/7;
 const phase=2*Math.PI*frac(elapsedS/curves.idleHeadOrient.durationSeconds+dogAlertVisualPhase(id)),ambient=(1-alertWeight)*curves.idleHeadOrient.weight;
 return {headYaw:w*clamp(clamp(radiansToDegrees(headYawRad),-28,28)+ambient*curves.idleHeadOrient.yawAmplitudeDeg*Math.sin(phase)+a.headYaw,-28,28),headPitchUp:w*clamp(clamp(radiansToDegrees(headPitchRad),-16,12)+ambient*curves.idleHeadOrient.pitchAmplitudeDeg*Math.cos(phase)+a.headPitchUp,-16,12),earLift:w*a.earLift,tailLift:w*a.tailLift,...(alertWeight===0&&Math.abs(radiansToDegrees(headYawRad))<2&&Math.abs(radiansToDegrees(headPitchRad))<2?dogNeutralIdleMotionAtPhase(phase/(2*Math.PI),w):{})};
}
const yawBins=[-28,-14,0,14,28] as const,pitchBins=[-16,-8,0,12] as const,alertTimes=[.18,.34,.50,.90] as const;
export type DogAlertVisualKey=`idle-${number}`|`gaze-${number}-${number}`|`alert-${number}-${number}`;
const allKeys=new Set<DogAlertVisualKey>([...Array.from({length:8},(_,i)=>`idle-${i}` as const),...yawBins.flatMap((_,y)=>pitchBins.map((__,p)=>`gaze-${y}-${p}` as const)).filter(k=>k!=="gaze-2-2"),...yawBins.flatMap((_,y)=>alertTimes.map((__,t)=>`alert-${y}-${t}` as const))]);
export const DOG_ALERT_VISUAL_LIMIT=allKeys.size;
const nearest=(v:number,bins:readonly number[])=>bins.reduce((best,b,i)=>Math.abs(b-v)<Math.abs(bins[best]-v)?i:best,0);
const cache=new Map<DogAlertVisualKey,ReturnType<typeof domesticDogModel>>();
/** Hero near-only preview. All other tiers/states use unmodified native pose.
 * The final discrete cache is bounded; large combined target pitch selects a
 * gaze key instead of exaggerating the optional ear/tail alert accents. */
export function dogAlertVisualKey(tier:DogTier,pose:DogPose,id:string,elapsedS:number,speedMps:number,stationary:boolean,headYawRad=0,headPitchRad=0,alertElapsedS?:number,visualWeight=1):DogAlertVisualKey|null{
 const w=dogStationaryVisualWeight(speedMps,stationary)*(Number.isFinite(visualWeight)?clamp(visualWeight,0,1):0);
 if(tier!=="hero"||pose!=="stand"||!id||!Number.isFinite(elapsedS)||elapsedS<0||w<.5)return null;
 const a=dogAlertVisualAngles(id,elapsedS,speedMps,stationary,headYawRad,headPitchRad,alertElapsedS,visualWeight),y=nearest(a.headYaw,yawBins);
 if(alertElapsedS!==undefined&&Number.isFinite(alertElapsedS)&&w>=.75&&a.earLift>=1&&a.headPitchUp>=0&&a.headPitchUp<=7.1&&Math.abs(radiansToDegrees(headPitchRad))<2){
  const i=nearest(alertElapsedS,alertTimes);return `alert-${y}-${i}`;
 }
 const p=nearest(a.headPitchUp,pitchBins);if(y!==2||p!==2)return `gaze-${y}-${p}`;
 if(alertElapsedS!==undefined&&alertElapsedS>0&&alertElapsedS<curves.alertPose.durationSeconds||w<.75)return null;
 return `idle-${Math.floor(frac(elapsedS/curves.idleHeadOrient.durationSeconds+dogAlertVisualPhase(id))*8)}`;
}
export function dogAlertVisualMesh(key:DogAlertVisualKey){
 if(!allKeys.has(key))throw new RangeError("unknown dog alert pose key");const old=cache.get(key);if(old)return old;
 const [kind,ys,ps]=key.split("-"),y=Number(ys);let a:DogVisualAngles;
 if(kind==="idle")a={...zero,headYaw:curves.idleHeadOrient.weight*curves.idleHeadOrient.yawAmplitudeDeg*Math.sin(2*Math.PI*y/8),headPitchUp:curves.idleHeadOrient.weight*curves.idleHeadOrient.pitchAmplitudeDeg*Math.cos(2*Math.PI*y/8),...dogNeutralIdleMotionAtPhase(y/8)};
 else if(kind==="gaze")a={...zero,headYaw:yawBins[y],headPitchUp:pitchBins[Number(ps)]};
 else a={...dogAlertPoseAt(alertTimes[Number(ps)]),headYaw:yawBins[y]};
 const mesh=domesticDogModel("hero","stand",a);cache.set(key,mesh);return mesh;
}
export const dogAlertVisualCacheSize=()=>cache.size;
