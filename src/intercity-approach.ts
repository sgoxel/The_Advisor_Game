import { enuToPosition, positionToEnu, greatCircleDistance, lonLatToSource, sourceToLonLat, wrapSourceX, type CanonicalPosition } from "./planet.ts";

export const INTERCITY_FORK_MIN_DEGREES = 45;
// City plans extend up to 690 m in the town scale; leave the full original
// approaches through the city plus an exterior shoulder before rejoining.
export const INTERCITY_CITY_APPROACH_RESERVE_M = 760;
export const INTERCITY_APPROACH_NEAR_M = 30;
// Check beyond the immediate turn at the close map scale. A 38 m gap
// at 100 m is four cross-sections even for the widest (8 m) road.
export const INTERCITY_CLEARANCE_SAMPLE_M = 100;
export const INTERCITY_CLEARANCE_GAP_M = 38;
type Dir = {east: number; north: number};
function direction(origin: CanonicalPosition, point: CanonicalPosition) {
  const {east,north} = positionToEnu(point, origin), d = Math.hypot(east, north);
  return {east: east/d, north:north/d, d};
}
function angle(a: Dir,b: Dir) {
  return Math.atan2(Math.abs(a.east*b.north-a.north*b.east),a.east*b.east+a.north*b.north)*180/Math.PI;
}
function shift(origin: CanonicalPosition, u: Dir, metres: number) {
  return enuToPosition({east:u.east*metres,north:u.north*metres,up:0},origin);
}
export function roadArmOpening(hub: CanonicalPosition,a: CanonicalPosition,b:CanonicalPosition) {
  return angle(direction(hub,a),direction(hub,b));
}

type Cut = { position: CanonicalPosition; next: CanonicalPosition; nextIndex: number };
type RoundedCut = Cut & { blend: CanonicalPosition[] };
type PolylineMerge = { junction: CanonicalPosition; stem: CanonicalPosition[]; left: RoundedCut; right: RoundedCut; cutDistanceM: number; branchAngle: number };

function roundedJoin(
  previous: CanonicalPosition,
  turn: CanonicalPosition,
  next: CanonicalPosition,
  canUse: (a: CanonicalPosition,b: CanonicalPosition) => boolean,
): CanonicalPosition[]|undefined {
  const a=direction(turn,previous), b=direction(turn,next);
  const trim=Math.min(24,a.d*.35,b.d*.2);
  if(trim<2||angle(a,b)>172)return [turn];
  const before=shift(turn,a,trim),after=shift(turn,b,trim);
  const segments=[before,...[.2,.4,.6,.8].map(t=>enuToPosition({
    east:trim*((1-t)**2*a.east+t*t*b.east),
    north:trim*((1-t)**2*a.north+t*t*b.north),
    up:0,
  },turn)),after];
  // The originally submitted dry lines do not certify the curve.
  let from=previous;
  for(const p of segments){
    if(!canUse(from,p))return;
    from=p;
  }
  return segments;
}

/** Keep all stations after the cut in their exact original order.
 * Input paths are oriented away from the common hub. */
export function cutAt(hub: CanonicalPosition, stations: readonly CanonicalPosition[], metres: number): Cut|undefined {
  let a=hub, remaining=metres;
  for (let i=0;i<stations.length;i++) {
    const b=stations[i], length=greatCircleDistance(a,b);
    if (length<1e-4) continue;
    if (remaining<length-1e-4) {
      // Preserve the rendered and walked original source segment exactly.
      // Slerp/ENU deviates from a stored straight lon/lat segment on longer
      // legs and can move a short, ostensibly unchanged city approach.
      const f=remaining/length, from=lonLatToSource(a.lon,a.lat), to=lonLatToSource(b.lon,b.lat);
      const location=sourceToLonLat(wrapSourceX(from.x+f*wrapSourceX(to.x-from.x)),from.z+f*(to.z-from.z));
      return {position:{...location,elevation:a.elevation+f*(b.elevation-a.elevation)},next:b,nextIndex:i};
    }
    remaining-=length;
    a=b;
  }
}

/** The city centre can have many unrelated streets pointing the same way.
 * Only change a closely neighbouring intercity corridor beyond the city.
 */
export function intercityRoutesShareFringe(
  hub: CanonicalPosition,
  left: readonly CanonicalPosition[],
  right: readonly CanonicalPosition[],
) {
  const a=cutAt(hub,left,INTERCITY_CITY_APPROACH_RESERVE_M),
    b=cutAt(hub,right,INTERCITY_CITY_APPROACH_RESERVE_M);
  return Boolean(a&&b&&greatCircleDistance(a.position,b.position)<=INTERCITY_APPROACH_NEAR_M);
}

const POLYLINE_PROBES_M=[30,60,90,120,180,240,300,360,450,540,600,720,900,1080,1200,1440,1800,2400,3200,4200,5200,6500] as const;

function separatesAfterFork(junction: CanonicalPosition, left: Cut, right: Cut) {
  // Don't accept an artificial first bend followed by a nearby parallel pair.
  // Judge the actual connector and inherited tail together at the same distance.
  const a = cutAt(junction, [left.position, left.next], INTERCITY_CLEARANCE_SAMPLE_M);
  const b = cutAt(junction, [right.position, right.next], INTERCITY_CLEARANCE_SAMPLE_M);
  return !a || !b || greatCircleDistance(a.position,b.position) >= INTERCITY_CLEARANCE_GAP_M;
}

/** A real route may have coincident initial tangents or a short first station.
 * Test bounded cuts along the original paths, preserving the remaining tails. */
export function sharedPolylineApproach(
  hub: CanonicalPosition,
  leftPath: readonly CanonicalPosition[],
  rightPath: readonly CanonicalPosition[],
  minimumClearanceM: number,
  canUse: (a: CanonicalPosition,b: CanonicalPosition) => boolean,
  protectM=0,
): PolylineMerge|undefined {
  const firstLeft=leftPath.find(p=>greatCircleDistance(hub,p)>.05),
    firstRight=rightPath.find(p=>greatCircleDistance(hub,p)>.05);
  if (!firstLeft||!firstRight||!(minimumClearanceM>0)||
      angle(direction(hub,firstLeft),direction(hub,firstRight))>INTERCITY_FORK_MIN_DEGREES+1e-7) return;
  const pathLength=(path:readonly CanonicalPosition[])=>{
    let prior=hub, length=0;
    for(const p of path) { length+=greatCircleDistance(prior,p); prior=p; }
    return length;
  };
  const leftMax=Math.min(6500,pathLength(leftPath)-2),rightMax=Math.min(6500,pathLength(rightPath)-2);
  const probes=[...new Set([...POLYLINE_PROBES_M, ...[leftMax,rightMax].flatMap(n=>[n*.67,n*.85,n])])]
    .filter(n=>n>=25).sort((a,b)=>a-b);
  // First prefer equal-distance prefixes. If one road already has a close
  // junction, a slightly asymmetric cut can preserve that existing node.
  const candidates=[...probes.flatMap(d=>[[Math.min(d,leftMax),Math.min(d,rightMax)]]),
    ...probes.flatMap(d=>[.75,1.25,.55,1.55].map(m=>[Math.min(d,leftMax),Math.min(d*m,rightMax)]))];
  const tried=new Set<string>();
  for (const [l,r] of candidates) {
    if(Math.min(l,r)<Math.max(25,protectM+90)||Math.max(l,r)>Math.min(l,r)*1.75)continue;
    const key=`${l}/${r}`;
    if(tried.has(key))continue;
    tried.add(key);
    const left=cutAt(hub,leftPath,l),right=cutAt(hub,rightPath,r);
    if (!left||!right||greatCircleDistance(left.position,right.position)<minimumClearanceM) continue;
    const a=positionToEnu(left.position,hub),b=positionToEnu(right.position,hub),
      east=(a.east+b.east)/2,north=(a.north+b.north)/2, axis=Math.hypot(east,north),
      halfGap=Math.hypot(a.east-b.east,a.north-b.north)/2;
    if (axis<1||halfGap>axis) continue;
    for(const target of [60,68,54]) {
      const stem=axis-halfGap/Math.tan(target*Math.PI/360);
      if (stem<Math.max(5,protectM+80)) continue;
      const junction={...shift(hub,{east:east/axis,north:north/axis},stem),elevation:hub.elevation},
        leftArm=direction(junction,left.position),rightArm=direction(junction,right.position),back=direction(junction,hub),
        branchAngle=Math.min(angle(leftArm,rightArm),angle(leftArm,back),angle(rightArm,back));
      if (!(branchAngle>INTERCITY_FORK_MIN_DEGREES) || !separatesAfterFork(junction,left,right)) continue;
      // Joining the unmodified route must not produce a U-turn at either cut.
      if ([left,right].some(c=>angle(direction(c.position,junction),direction(c.position,c.next))<105)) continue;
      if ((protectM>0||canUse(hub,junction))&&canUse(junction,left.position)&&canUse(junction,right.position)) {
        const blendA=roundedJoin(junction,left.position,left.next,canUse),
          blendB=roundedJoin(junction,right.position,right.next,canUse);
        if (!blendA||!blendB)continue;
        // Keep the existing local approach on the original corridor if
        // there is enough run-out to drift gently toward the new split.
        const anchorDistance=protectM>0?protectM:Math.min(720,stem*.68), anchor=cutAt(hub,leftPath,anchorDistance);
        let common=[hub,junction];
        if(anchor&&anchorDistance>=150&&
           roadArmOpening(anchor.position,hub,junction)>164&&
           Math.min(roadArmOpening(junction,anchor.position,left.position),
             roadArmOpening(junction,anchor.position,right.position))>INTERCITY_FORK_MIN_DEGREES&&
           (protectM>0||canUse(hub,anchor.position))&&canUse(anchor.position,junction)){
          common=[hub,...leftPath.slice(0,anchor.nextIndex),anchor.position,junction];
        }else if(protectM>0)continue;
        return {junction,stem:common,left:{...left,blend:blendA},right:{...right,blend:blendB},
          cutDistanceM:Math.max(l,r),branchAngle};
      }
    }
  }
}
