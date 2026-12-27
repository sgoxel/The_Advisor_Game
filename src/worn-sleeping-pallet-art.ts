type Point=readonly [number,number,number];
type Quad=(a:Point,b:Point,c:Point,d:Point,tint:Point,band:0)=>void;
export const WORN_SLEEPING_PALLET_TRIANGLES=168;
// Native stock envelope .82 x .50 x 1.70; the existing visible bounds are
// .80032 x .50 x 1.683 m. Map the 180-degree-reversed recipe into those
// exact bounds, preserving the original negative-Z headboard orientation.
export function buildWornSleepingPallet(quad:Quad){
 const map=([x,y,z]:Point):Point=>[-x*.976/.82,y/.50-.5,-z*.99/1.70];
 const wood:Point=[114,80,48],rail:Point=[139,98,59],slat:Point=[126,91,55];
 const straw:Point=[181,147,81],strawLight:Point=[198,166,99];
 const cloth:Point=[104,65,52],clothLight:Point=[146,91,72],linen:Point=[190,180,147],linenSide:Point=[161,148,120];
 // Every part has 6 outward quads. Only its deliberate internal join
 // penetrates a neighbouring component; exposed external faces do not overlap.
 function solid(raw:readonly Point[],side:Point,top=side){
  const p=raw.map(map);
  for(const [a,b,c,d] of [[0,1,2,3],[3,2,6,7],[0,4,5,1],[0,3,7,4],[1,5,6,2]])quad(p[a],p[b],p[c],p[d],side,0);
  quad(p[4],p[7],p[6],p[5],top,0);
 }
 function box(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,side:Point,top=side){
  solid([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],side,top);
 }
 // Two floor runners, four paired frame rails; 1 mm inset at joints.
 box(-.410,-.330,0,.120,-.850,.850,wood);
 box(.330,.410,0,.120,-.850,.850,wood);
 // Reduce the overlap width by inset side faces and inset exposed ends;
 // their lower ends penetrate the assembled runners by 1 mm.
 box(-.409,-.331,.119,.220,-.849,.849,rail);
 box(.331,.409,.119,.220,-.849,.849,rail);
 box(-.332,.332,.121,.219,-.850,-.790,rail);
 box(-.332,.332,.121,.500,.790,.850,rail); // Headboard (native negative Z).
 // Actual deck support under each straw section: closed transverse slats
 // enter both side rails by 1 mm, supporting the middle pad rather than floating.
 for(const z of [-.32,.32])box(-.332,.332,.170,.219,z-.045,z+.045,slat);
 // Separate closed pads with 1 mm gaps rather than coincident side caps.
 box(-.360,-.1205,.218,.340,-.800,.789,straw,strawLight);
 box(-.1195,.1195,.218,.340,-.800,.789,straw,strawLight);
 box(.1205,.360,.218,.340,-.800,.789,straw,strawLight);
 solid([[-.390,.339,-.660],[.310,.339,-.660],[.310,.339,.140],[-.390,.339,.140],
  [-.360,.400,-.600],[.340,.400,-.600],[.340,.400,.100],[-.360,.400,.100]],cloth,clothLight);
 // A single explicit planar tilted top avoids the source recipe's 0.6 mm twist.
 const y=(x:number,z:number)=>.432+.017*(x+.320)+.006*(z+.530);
 const upper=[[-.320,-.530],[.250,-.500],[.270,.010],[-.290,.040]] as const;
 solid([[-.350,.399,-.580],[.290,.399,-.580],[.290,.399,.060],[-.350,.399,.060],
  ...upper.map(([x,z]):Point=>[x,y(x,z),z])],cloth,clothLight);
 // Pillow joins straw by 1 mm and ends just before the raised headboard.
 solid([[-.310,.339,.490],[.310,.339,.490],[.310,.339,.789],[-.310,.339,.789],
  [-.230,.415,.550],[.230,.415,.550],[.230,.415,.750],[-.230,.415,.750]],linenSide,linen);
}
