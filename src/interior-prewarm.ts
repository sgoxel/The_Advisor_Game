/** Preparation is a resource decision only. It does not grant access or open a door. */
export const INTERIOR_PREWARM_RADIUS_M = 5;
export interface InteriorPrewarmCandidate {
  readonly interiorId: string;
  readonly distanceSquaredM: number;
  readonly mayPrepare: boolean;
  readonly preparation: "missing" | "pending" | "ready" | "failed";
}

export function rectangularInteriorDistanceSquaredM(
  x:number,z:number,[halfWidth,halfDepth]:readonly [number,number],
  boundary:"exterior-wall"|"surface-entrance",
) {
  if (![x,z,halfWidth,halfDepth].every(Number.isFinite) || halfWidth<=0 || halfDepth<=0) return Infinity;
  const dx=Math.abs(x)-halfWidth, dz=Math.abs(z)-halfDepth;
  if (boundary==="exterior-wall" && dx<=0 && dz<=0) return Math.max(dx,dz)**2;
  return Math.max(dx,0)**2+Math.max(dz,0)**2;
}

/** Only already-nearby spatial candidates are allowed here; not a scan of world interiors. */
export function selectInteriorPrewarm(
  view:"ground-fps"|"map"|"globe"|"roof", active:boolean, candidates:readonly InteriorPrewarmCandidate[],
):InteriorPrewarmCandidate|undefined {
  if(view!=="ground-fps"||active) return;
  let nearest:InteriorPrewarmCandidate|undefined;
  for(const c of candidates) {
    const d=c.distanceSquaredM;
    if(!c.interiorId||!c.mayPrepare||!Number.isFinite(d)||d<0||d>=INTERIOR_PREWARM_RADIUS_M**2) continue;
    if(!nearest||d<nearest.distanceSquaredM||d===nearest.distanceSquaredM&&c.interiorId<nearest.interiorId) nearest=c;
  }
  return nearest?.preparation==="missing"?nearest:undefined;
}
