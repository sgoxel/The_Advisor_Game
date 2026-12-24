/** Closed little smoked-fish rack: six timber/cord boxes and four solid
 * faceted bodies/tails and four small surface eyes. Existing prop atlas only, no physics or engine state. */
import type {MarketPropDraw} from './market-prop-art.ts';
type P=readonly [number,number,number];
const BODY:readonly P[]=[[0,.34,0],[.07,.20,0],[0,.20,.037],[-.07,.20,0],[0,.20,-.037],[.048,.02,0],[0,.02,.025],[-.048,.02,0],[0,.02,-.025],[0,-.12,0]];
const BODY_TRI:readonly P[]=[[0,2,1],[1,2,6],[1,6,5],[9,5,6],[0,3,2],[2,3,7],[2,7,6],[9,6,7],[0,4,3],[3,4,8],[3,8,7],[9,7,8],[0,1,4],[4,1,5],[4,5,8],[9,8,5]];
const outline=[[-.018,-.07],[.018,-.07],[.075,-.22],[0,-.165],[-.075,-.22]] as const;
const TAIL:readonly P[]=[...outline.map(([x,y])=>[x,y,-.012] as const),...outline.map(([x,y])=>[x,y,.012] as const)];
const TAIL_TRI:readonly P[]=[[0,1,3],[1,2,3],[0,3,4],[5,8,6],[6,8,7],[5,9,8],[1,0,5],[1,5,6],[2,1,6],[2,6,7],[3,2,7],[3,7,8],[4,3,8],[4,8,9],[0,4,9],[0,9,5]];
export function buildMarketFishRack({box,quad}:MarketPropDraw,variant:0|1){
 const wood:P=variant?[89,66,43]:[108,84,58],cord:P=[155,132,86],light:P=variant?[151,115,73]:[176,138,96],dark:P=variant?[123,91,60]:[150,114,78],fin:P=variant?[171,141,97]:[196,168,124];
 box(0,-.475,0,.94,.05,.34,wood,0);
 for(const x of [-.42,.42])box(x,-.02,0,.06,.92,.07,wood,0);
 box(0,.42,0,.94,.08,.10,wood,0);
 for(const x of [-.19,.19]){
  box(x,.36,.035,.018,.10,.018,cord,0);
  const at=(p:P):P=>[p[0]+x,p[1],p[2]+.035];
  const emit=(pts:readonly P[],triangles:readonly P[],body:boolean)=>{
   for(const [i,j,k] of triangles){const a=at(pts[i]),b=at(pts[j]),c=at(pts[k]);
    const nz=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    quad(a,b,c,c,body?(nz>0?light:dark):fin,2);
   }
  };
  emit(BODY,BODY_TRI,true);emit(TAIL,TAIL_TRI,false);
  // The dark eye follows the exact sloped front/back head facet; a tiny
  // normal offset avoids z fighting without another material or box.
  for(const side of [1,-1]){
   const eye=(a:number,y:number):P=>at([a,y,side*(.037*((.34-y)/.14-a/.07)+.0004)]);
   const A=eye(.016,.236),B=eye(.026,.236),C=eye(.026,.25),D=eye(.016,.25),ink:P=[60,48,34];
   if(side===1)quad(A,B,C,D,ink,2);else quad(D,C,B,A,ink,2);
  }
 }
}
