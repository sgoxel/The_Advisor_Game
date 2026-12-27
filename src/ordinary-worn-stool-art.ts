type Point=readonly [number,number,number];
type UV=readonly [number,number];
type Quad=(a:Point,b:Point,c:Point,d:Point,tint:Point,band:0)=>void;
type Triangle=(a:Point,b:Point,c:Point,tint:Point,uv:readonly [UV,UV,UV])=>void;
export const WORN_LOW_STOOL_TRIANGLES=64;
// Existing low-stool envelope is .40 x .44 x .41m; use its original
// centered normalized coordinates. A chamfered slab and three closed,
// slightly splayed legs sit within the stock footprint. No placement changes.
export function buildWornLowStool(quad:Quad,triangle:Triangle){
 const map=(x:number,y:number,z:number):Point=>[x/.40,y/.44-.5,z/.41];
 const topTint:Point=[151,112,77],edge:Point=[121,85,55],leg:Point=[116,79,49];
 const x=.178,z=.180,c=.035;
 const outline=[[-x,-z+c],[-x+c,-z],[x-c,-z],[x,-z+c],[x,z-c],[x-c,z],[-x+c,z],[-x,z-c]] as const;
 const b=outline.map(([x,z])=>map(x,.382,z)),t=outline.map(([x,z])=>map(x,.440,z));
 const uv=([x,,z]:Point):UV=>[.009+(1/3-.018)*(.5+x*.40/.356),.025+.95*(.5+z*.41/.360)];
 for(let i=0;i<8;i++){const j=(i+1)%8;quad(b[i],t[i],t[j],b[j],edge,0);}
 for(let i=1;i<7;i++){
  triangle(b[0],b[i],b[i+1],edge,[uv(b[0]),uv(b[i]),uv(b[i+1])]);
  triangle(t[0],t[i+1],t[i],topTint,[uv(t[0]),uv(t[i+1]),uv(t[i])]);
 }
 // Leg top ends are recessed into the seat slab by 1 mm, avoiding
 // coplanar faces. The floor contacts form a centered support triangle.
 const ring=(x:number,y:number,z:number,h:number):readonly Point[]=>
  [map(x-h,y,z-h),map(x+h,y,z-h),map(x+h,y,z+h),map(x-h,y,z+h)];
 for(const [fx,fz,tx,tz] of [[-.113,-.090,-.075,-.055],[.113,-.090,.075,-.055],[0,.126,0,.089]]){
  const a=ring(fx,0,fz,.018),b=ring(tx,.383,tz,.0225);
  for(let i=0;i<4;i++){const j=(i+1)%4;quad(a[i],b[i],b[j],a[j],leg,0);}
  quad(a[0],a[1],a[2],a[3],edge,0);
  quad(b[0],b[3],b[2],b[1],leg,0);
 }
}
