/** Presentation-only idle clock. No new position, root motion, random state,
 * collision, time source or model allocation. Identity determines the phase
 * and cadence, so camera admission/order never resets the animal. */
export const WOLF_IDLE_FRAMES=[0,1,2,3,4,5,6,7] as const;
export type WildlifeIdleFrame=typeof WOLF_IDLE_FRAMES[number];

export function wolfIdleFrame(code:string,tick:number):WildlifeIdleFrame|undefined {
  if(!code||!Number.isSafeInteger(tick)||tick<0)return;
  let h=2166136261;
  for(let i=0;i<code.length;i++)h=Math.imul(h^code.charCodeAt(i),16777619);
  h>>>=0;
  // 24 fantasy ticks per real second, roughly 3.3–4.7s per look cycle.
  // Cadence varies as well as phase to avoid packs nodding together.
  const stepTicks=10+((h>>>8)%5),phase=(h>>>16)%WOLF_IDLE_FRAMES.length;
  return WOLF_IDLE_FRAMES[(Math.floor(tick/stepTicks)+phase)%WOLF_IDLE_FRAMES.length];
}

/** Discrete samples of an original gentle look and counter-phased tail curve.
 * Cache only these eight fixed shapes; no per-frame deformed buffer. */
export function wolfIdleAngles(frame:WildlifeIdleFrame,watch:boolean){
  const t=frame*Math.PI/4,deg=Math.PI/180;
  return {headYaw:Math.sin(t)*(watch?20:16)*deg,tailYaw:Math.cos(t)*(watch?12:24)*deg,
    torsoSway:Math.cos(t)*(watch?.010:.014),torsoBreath:(1-Math.cos(t*2))*.5*(watch?.006:.009)};
}

function smooth(v:number){const x=Math.max(0,Math.min(1,v));return x*x*(3-2*x);}

/** A tiny yaw around the neck and tail root. Blended at shared coordinates:
 * the neck/ruff remains joined, eyes/ears/muzzle follow the same field; the
 * tail stays attached and all four paws, lower limbs and support origin stay still.
 * Only the upper middle torso has a separate smooth weight and breath field.
 * The native collision envelope is verified against every resulting shape. */
export function wolfIdleVertex(x:number,y:number,z:number,head:number,tail:number,sway=0,breath=0):readonly [number,number,number]{
  const hw=smooth((z-.18)/.15)*smooth((y-.47)/.15);
  const tw=smooth((-.36-z)/.20);
  const angle=hw*head+tw*tail;
  // Compact body-only field; identically zero in the yaw zones. At the
  // shoulder / hip seams equal coordinates receive equal displacement.
  const body=smooth((z+.32)/.12)*smooth((.18-z)/.10)*smooth((y-.34)/.22);
  const bx=x+body*sway,by=y+body*breath;
  if(Math.abs(angle)<1e-12)return [bx,by,z];
  const pivot=hw ? .225 : -.322,c=Math.cos(angle),s=Math.sin(angle),d=z-pivot;
  return [c*bx+s*d,by,pivot-s*bx+c*d];
}
