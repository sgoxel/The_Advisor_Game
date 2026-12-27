type Point=readonly [number,number,number];
type UV=readonly [number,number];
type Quad=(a:Point,b:Point,c:Point,d:Point,tint:Point,band:0|2)=>void;
type Triangle=(a:Point,b:Point,c:Point,tint:Point,uv:readonly [UV,UV,UV])=>void;
export const WORN_WASHSTAND_TRIANGLES=228;
// The stock .60 x 1.02 x .43m recipe's actual visible bounds are
// .5838 x .9945 x .40248m. Preserve these exact bounds and the original
// normalized floor centre, rather than enlarging the authored fixture.
export function buildWornWashstand(quad:Quad,triangle:Triangle){
 const map=(x:number,y:number,z:number):Point=>[x*.973/.60,y*.975/1.02-.5,z*.936/.43];
 const dx=.001/.973,dy=.001/.975,dz=.001/.936;
 const wood:Point=[136,98,60],edge:Point=[120,82,50],grain:Point=[158,115,73],linen:Point=[190,176,143],linenSide:Point=[165,150,119];
 const glaze:Point=[134,170,149],rim:Point=[213,200,158],inner:Point=[165,193,172],foot:Point=[120,153,134];
 function box(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,side:Point,top=side){
  const p=[map(x0,y0,z0),map(x1,y0,z0),map(x1,y0,z1),map(x0,y0,z1),
   map(x0,y1,z0),map(x1,y1,z0),map(x1,y1,z1),map(x0,y1,z1)];
  for(const [a,b,c,d] of [[0,1,2,3],[3,2,6,7],[0,4,5,1],[0,3,7,4],[1,5,6,2]])quad(p[a],p[b],p[c],p[d],side,0);
  quad(p[4],p[7],p[6],p[5],top,0);
 }
 // Closed tabletop, four legs and aprons. Small overlapping joinery is
 // internal rather than exposed coplanar faces.
 const boardBase=.730,boardTop=.790;
 box(-.300,.300,boardBase,boardTop,-.215,.215,wood,grain);
 for(const x of [-.245,.245])for(const z of [-.145,.145])box(x-.035,x+.035,0,boardBase+dy,z-.035,z+.035,edge);
 box(-.210-dx,.210+dx,.630,boardBase+dy,.105,.139,wood);
 box(-.210-dx,.210+dx,.630,boardBase+dy,-.139,-.105,wood);
 box(.211,.239,.642,boardBase+dy,-.110-dz,.110+dz,wood);
 box(-.239,-.211,.642,boardBase+dy,-.110-dz,.110+dz,wood);
 // Two actual supporting side stretchers. Their interior overlap with
 // the shelf is a positive bearing area, not merely edge-line contact.
 box(.199,.238,.170,.220,-.110-dz,.110+dz,edge);
 box(-.238,-.199,.170,.220,-.110-dz,.110+dz,edge);
 box(-.223,.223,.220-dy,.269,-.106,.106,wood,grain);
 // Separated linen on the tabletop, away from the bowl's real envelope.
 box(.130,.265,boardTop-dy,.810,-.075,.085,linenSide,linen);
 box(.145,.245,.810-dy,.826,-.060,.055,linenSide,linen);
 // A genuine deep eight-sided bowl (not a shallow dish); 3 ring strips
 // and two closed caps. The base enters the tabletop by 1 mm.
 const cx=-.075;
 const ring=(y:number,r:number)=>Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return map(cx+r*Math.cos(a),y,r*Math.sin(a));});
 const a=ring(boardTop-dy,.105),t=ring(1.020,.180),i=ring(1.020,.155),f=ring(.850,.092);
 for(let k=0;k<8;k++){
  const n=(k+1)%8;
  quad(a[k],t[k],t[n],a[n],glaze,2);
  quad(t[k],i[k],i[n],t[n],rim,2);
  quad(i[k],f[k],f[n],i[n],inner,2);
 }
 // Planar cap UVs stay in native ceramic band2. The base faces down;
 // cavity faces point up, using the opposite winding.
 const planar=(r:number)=>([x,,z]:Point):UV=>[2/3+.009+(1/3-.018)*(.5+(x*.60/.973-cx)/(2*r)),.025+.95*(.5+z*.43/.936/(2*r))];
 const uvA=planar(.105),uvF=planar(.092);
 for(let k=1;k<7;k++){
  triangle(a[0],a[k],a[k+1],foot,[uvA(a[0]),uvA(a[k]),uvA(a[k+1])]);
  triangle(f[0],f[k+1],f[k],inner,[uvF(f[0]),uvF(f[k+1]),uvF(f[k])]);
 }
}
