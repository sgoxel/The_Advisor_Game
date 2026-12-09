import { highlandEagleModel } from "./highland-eagle-model.ts";

type Point = Readonly<{ east: number; north: number; up: number }>;
export type EagleSupportFacet = readonly [Point, Point, Point];
type Contact = Readonly<{ ok: true; pieces: number; minM: number; maxM: number }>;
type Rejection = Readonly<{ ok: false; why: "invalid" | "incomplete" | "overlap" | "not-flat";
  pieces?: number; minM?: number; maxM?: number }>;
/** Match the prototype's 0.4 m continuous flat landing top. Not an airspace
 * certificate. This budget is for already localized rendered ground facets. */
export const EAGLE_RIM_SUPPORT_RADIUS_M=.2;
const radius=EAGLE_RIM_SUPPORT_RADIUS_M, area=(2*radius)**2, heightTolerance=.002, areaTolerance=1e-8;
const maxFacets=4096, maxPieces=64;
const cross=(a:Point,b:Point,p:Point)=>(b.east-a.east)*(p.north-a.north)-(b.north-a.north)*(p.east-a.east);

function clipped(poly:readonly Point[],distance:(p:Point)=>number):Point[] {
  if(!poly.length)return [];
  const out: Point[]=[];
  let from=poly.at(-1)!, d=distance(from);
  for(const to of poly) {
    const e=distance(to);
    if((d>=0)!==(e>=0)) {
      const t=d/(d-e);
      out.push({east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,up:from.up+(to.up-from.up)*t});
    }
    if(e>=0)out.push(to);
    from=to;d=e;
  }
  return out;
}
function twiceArea(poly:readonly Point[]) {
  let sum=0;
  for(let i=1;i+1<poly.length;i++)sum+=cross(poly[0],poly[i],poly[i+1]);
  return sum;
}
function overlapping(a:readonly Point[],b:readonly Point[]) {
  let remaining=a;
  const direction=Math.sign(twiceArea(b));
  for(let i=0;remaining.length&&i<b.length;i++){
    const p=b[i],q=b[(i+1)%b.length];
    if(p.east===q.east&&p.north===q.north)continue;
    remaining=clipped(remaining,r=>direction*cross(p,q,r));
  }
  return Math.abs(twiceArea(remaining))*.5>areaTolerance;
}
function cutToFootprint(poly:readonly Point[]) {
  return clipped(clipped(clipped(clipped(poly,
    p=>p.east+radius),p=>radius-p.east),p=>p.north+radius),p=>radius-p.north);
}
let modelFits: boolean | undefined;
function flatSolesFit(){
  // Circumscribe all Hero/Close flat toe soles for any final yaw; include
  // launch too because its model starts at the same physical datum.
  for(const tier of ["hero","close"] as const)for(const pose of ["perch","launch"] as const) {
    const {feet}=highlandEagleModel(tier,pose);
    if(feet.length!==24||feet.some(([x,y,z])=>y!==0||Math.hypot(x,z)>radius))return false;
  }
  return true;
}
/** ENU in metres relative to the existing authoritative rim. Conservative
 * complete support rather than center raycasts: a hole under either foot,
 * projected overlap, or a tilted/offset top cannot be accepted. */
export function certifyEagleRimSupport(facets: readonly EagleSupportFacet[]): Contact | Rejection {
  if(!Array.isArray(facets)||facets.length>maxFacets)return {ok:false,why:"invalid"};
  if(!(modelFits??=flatSolesFit()))return {ok:false,why:"invalid"};
  const pieces:Point[][]=[];
  let covered=0,minM=Infinity,maxM=-Infinity;
  for(const facet of facets) {
    if(!Array.isArray(facet)||facet.length!==3||facet.some(p=>!p||![p.east,p.north,p.up].every(Number.isFinite)))
      return {ok:false,why:"invalid"};
    const poly=cutToFootprint(facet), contribution=Math.abs(twiceArea(poly))*.5;
    if(contribution<=areaTolerance)continue; // Boundary and vertical terrain skirts have no support area.
    if(pieces.length>=maxPieces)return {ok:false,why:"invalid"};
    if(pieces.some(previous=>overlapping(poly,previous)))return {ok:false,why:"overlap"};
    pieces.push(poly); covered+=contribution;
    for(const v of poly){minM=Math.min(minM,v.up);maxM=Math.max(maxM,v.up);}
  }
  if(Math.abs(covered-area)>areaTolerance)return {ok:false,why:"incomplete",pieces:pieces.length};
  if(Math.abs(minM)>heightTolerance||Math.abs(maxM)>heightTolerance||maxM-minM>heightTolerance)
    return {ok:false,why:"not-flat",pieces:pieces.length,minM,maxM};
  return {ok:true,pieces:pieces.length,minM,maxM};
}
