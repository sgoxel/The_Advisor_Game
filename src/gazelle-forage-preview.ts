import {gazelleModel,type GazellePose,type GazelleTier,type GazelleVisualAngles} from "./gazelle-model.ts";
import {gazelleIdlePhase} from "./gazelle-idle-preview.ts";

/** Presentation only: use the published native grazing action, not proximity to grass
 * or a camera guess. Eight shared, near-only meshes and no new material or root motion. */
const keys=["forage-0","forage-1","forage-2","forage-3","forage-4","forage-5","forage-6","forage-7"] as const;
export type GazelleForageKey=typeof keys[number];
export const GAZELLE_FORAGE_PREVIEW_LIMIT=keys.length;
const DURATION_S=5.6,TAU=Math.PI*2;
const cache=new Map<GazelleForageKey,ReturnType<typeof gazelleModel>>();
const fract=(x:number)=>x-Math.floor(x);

export function gazelleForagePoseKey(tier:GazelleTier,pose:GazellePose,action:"graze"|"walk"|"rest",
 animalCode:string,elapsedS:number,speedMps:number):GazelleForageKey|null{
 if(tier!=="hero"||pose!=="graze"||action!=="graze"||!animalCode||
    !Number.isFinite(elapsedS)||elapsedS<0||!Number.isFinite(speedMps)||speedMps<0||speedMps>.05)return null;
 const phase=fract(elapsedS/DURATION_S+gazelleIdlePhase(animalCode));
 return keys[Math.floor(phase*keys.length+.5)%keys.length];
}

/** Mild side-to-side crop motion and a two-bite dip, with a separate flick.
 * Only the neck above its torso attachment, ears and tail are changed. */
export function gazelleForagePreviewMesh(key:GazelleForageKey){
 const index=keys.indexOf(key);
 if(index<0)throw new RangeError("unknown gazelle forage key");
 const existing=cache.get(key);if(existing)return existing;
 const q=index/keys.length*TAU;
 const angles:GazelleVisualAngles={
  headYaw:4*Math.sin(q),headPitch:.8*Math.sin(2*q),forageDipM:.031+.022*Math.cos(2*q),
  earLeft:2.4*Math.sin(q+.6),earRight:2.0*Math.cos(q*2+.4),tailYaw:5*Math.sin(q-.6)+10*Math.max(0,Math.sin(q*3))
 };
 const mesh=gazelleModel("hero","graze",angles);cache.set(key,mesh);return mesh;
}
export const gazelleForagePreviewCacheSize=()=>cache.size;