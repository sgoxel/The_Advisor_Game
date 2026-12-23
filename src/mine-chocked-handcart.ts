import {fitMineGradePlane,MOSS_GRADE_RACK} from "./mine-grade-rack.ts";

// Exact Moss WORK ridge admission only. Dimensions bound the complete baked
// cart AND both chocks. The old loose cart's generic 4° slope limit remains.
export const MOSS_CHOCKED_CART=Object.freeze({
  model:"mine-handcart-grade18",seed:MOSS_GRADE_RACK.seed,interiorId:MOSS_GRADE_RACK.interiorId,
  widthM:.55,depthM:.81,heightM:.46,grade:.18,gradeTolerance:.001,planeToleranceM:.001,
} as const);

const XS=.53,YS=.39,ZS=.72;
const grade=MOSS_CHOCKED_CART.grade,cos=1/Math.hypot(1,grade),sin=grade*cos;
const DRIVE_WHEELS=[-.31,.123] as const;
const INNER_HUB_X=.365,OUTER_HUB_X=.483,WHEEL_R=.19;
export const CART_WHEEL={z:DRIVE_WHEELS,innerX:INNER_HUB_X,outerX:OUTER_HUB_X,radius:WHEEL_R} as const;
type Point=readonly [number,number,number];

const rotate=([x,y,z]:Point):Point=>[x,cos*y-sin*z,sin*y+cos*z];
/** Existing shared renderer is yaw-only. Pitch the actual geometry in metric
 * coordinates before normalization; floor receipt is at the downhill edge. */
export function compactMineCartVertex([x,y,z]:Point):Point{
  return compactMineCartMetreVertex([x*XS,(y+.5)*YS,z*ZS]);
}
export function compactMineCartMetreVertex(p:Point):Point{
  const {widthM,depthM,heightM}=MOSS_CHOCKED_CART;
  const [x,y,z]=rotate(p);
  return [x/widthM,(y+grade*depthM*.5)/heightM-.5,z/depthM];
}
const wheelPairZ=DRIVE_WHEELS[1]*ZS,halfChock=.030,chockRun=.080;
// Tangent to the octagonal wheel's first downhill polygon edge, not a
// stand-in ramp or path object. Its downhill face stays inside the rim.
const chockEdgeZ=WHEEL_R*ZS*Math.SQRT1_2,
  chockRise=WHEEL_R*YS*(1-Math.SQRT1_2)*chockRun/chockEdgeZ;
export function compactMineCartChocks(){
  return [-1,1].map(side=>{
    const cx=side*(OUTER_HUB_X+INNER_HUB_X)*XS*.5;
    const sideAt=(x:number)=>[[x,0,wheelPairZ],[x,0,wheelPairZ+chockRun],
      [x,chockRise,wheelPairZ+chockRun]] as const;
    return {left:sideAt(cx-halfChock),right:sideAt(cx+halfChock)};
  });
}
/** Same real low rim vertices used by both cart palettes; add both ends of
 * each axle contact and all base corners of the two hard-stop chocks. */
export function compactMineCartSupports(){
  const wheels=[-1,1].flatMap(side=>DRIVE_WHEELS.flatMap(z=>
    [INNER_HUB_X,OUTER_HUB_X].map(x=>[side*x*XS,0,z*ZS] as const)));
  const chocks=compactMineCartChocks().flatMap(({left,right})=>[left[0],left[1],right[0],right[1]]);
  return {wheels:wheels.map(rotate),chocks:chocks.map(rotate)};
}
type Contact=Readonly<{owner:string;heightM:number;slope:number}>;
export function fitMossChockedCart(sectionId:string,centre:Readonly<{x:number;z:number}>,
    read:(x:number,z:number)=>Contact|undefined){
  const cart=MOSS_CHOCKED_CART;
  const fit=fitMineGradePlane({...cart,...centre},sectionId,read);
  if(!fit)return;
  const {wheels,chocks}=compactMineCartSupports();
  for(const [x,y,z] of [...wheels,...chocks]){
    if(Math.abs(x)>cart.widthM*.5||Math.abs(z)>cart.depthM*.5)return;
    const floor=read(centre.x+x,centre.z+z),expected=fit.floorYM+grade*cart.depthM*.5+y;
    if(!floor||floor.owner!==sectionId||!Number.isFinite(floor.heightM)||floor.heightM>-.40||
       !Number.isFinite(floor.slope)||Math.abs(floor.slope-grade)>cart.gradeTolerance||
       Math.abs(floor.heightM-expected)>cart.planeToleranceM)return;
  }
  return fit;
}
