import {facadeWindows} from "./street-lighting.ts";
import {RESIDENCE_OUTER_THICKNESS_M} from "./residence-dimensions.ts";

export type ResidenceWallSide=0|1|2|3;
export type WallRect=Readonly<{left:number;right:number;bottom:number;top:number}>;
export type ResidenceWindow=WallRect & Readonly<{id:string;side:ResidenceWallSide}>;
const EPS=1e-8;

export function residenceWindowPlan(width:number,depth:number,height:number,storeys:number,doorWidth:number,doorHeight:number) {
 if(![width,depth,height,doorWidth,doorHeight].every(Number.isFinite)||
    width<2.8||depth<2.8||height<2.2||width>24||depth>24||height>14||
    !Number.isSafeInteger(storeys)||storeys<1||storeys>3||doorWidth<=0||doorHeight<=0||doorHeight>=height)return;
 const windows:ResidenceWindow[]=[];
 for(const [i,w] of facadeWindows(width,depth,height,storeys).entries()){
  const side=(Math.round(w.yaw/(Math.PI*.5))%4) as ResidenceWallSide;
  const along=w.x*Math.cos(w.yaw)-w.z*Math.sin(w.yaw);
  // Exact present-day exterior exclusion around the existing authored front entrance.
  if(side===0&&w.y<doorHeight+.14&&Math.abs(along)<(w.width+doorWidth)*.5+.18)continue;
  const span=(side%2?depth:width)*.5;
  const left=along-w.width*.5,right=along+w.width*.5,bottom=w.y,top=w.y+w.height;
  if(left<=-span+.32||right>=span-.32||bottom<.30||top>height-.12)continue;
  windows.push({id:"window/"+side+"/"+i,side,left,right,bottom,top});
 }
 if(!windows.length)return;
 return {width,depth,height,storeys,thickness:RESIDENCE_OUTER_THICKNESS_M,windows};
}

/** Tile a thick wall into disjoint rectangular solid pieces. A register-free
 * wall/door stays unchanged until both visual and physical sources use the
 * same exact apertures. One overlapping/unfitted opening refuses the cut. */
export function residenceWallBands(wall:WallRect,openings:readonly WallRect[]):readonly WallRect[]|undefined{
 const rect=(r:WallRect)=>[r.left,r.right,r.bottom,r.top].every(Number.isFinite)&&
   r.right-r.left>EPS&&r.top-r.bottom>EPS;
 if(!rect(wall)||openings.length>14)return;
 for(let i=0;i<openings.length;i++){
   const a=openings[i];
   if(!rect(a)||a.left<wall.left||a.right>wall.right||a.bottom<wall.bottom||a.top>wall.top)return;
   for(const b of openings.slice(0,i)){
     if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>EPS&&
        Math.min(a.top,b.top)-Math.max(a.bottom,b.bottom)>EPS)return;
   }
 }
 const unique=(nums:number[])=>[...new Set(nums)].sort((a,b)=>a-b);
 const xs=unique([wall.left,wall.right,...openings.flatMap(r=>[r.left,r.right])]);
 const ys=unique([wall.bottom,wall.top,...openings.flatMap(r=>[r.bottom,r.top])]);
 const runs:WallRect[]=[];
 for(let j=1;j<ys.length;j++){
   const bottom=ys[j-1],top=ys[j],y=(bottom+top)*.5;
   let first:number|undefined;
   for(let i=1;i<xs.length;i++){
     const x=(xs[i-1]+xs[i])*.5,gap=openings.some(r=>x>r.left&&x<r.right&&y>r.bottom&&y<r.top);
     if(!gap){first??=xs[i-1];continue;}
     if(first!==undefined){runs.push({left:first,right:xs[i-1],bottom,top});first=undefined;}
   }
   if(first!==undefined)runs.push({left:first,right:wall.right,bottom,top});
 }
 return runs;
}


export type ResidenceWindowPlan=NonNullable<ReturnType<typeof residenceWindowPlan>>;
export function buildWindowWallFaces(plan:ResidenceWindowPlan,doorWidth:number,doorHeight:number){
 const faces=[];
 for(const side of [0,1,2,3] as const){
  const perpendicular=side%2?plan.width:plan.depth;
  const span=(side%2?plan.depth:plan.width)*.5-(side%2?plan.thickness:0);
  const windows=plan.windows.filter(w=>w.side===side);
  const door={left:-doorWidth*.5,right:doorWidth*.5,bottom:-.05,top:doorHeight};
  const bands=residenceWallBands({left:-span,right:span,bottom:-.05,top:plan.height},
    side===0?[...windows,door]:windows);
  if(!bands)return;
  faces.push({side,yaw:side*Math.PI/2,outer:perpendicular*.5,bands,windows});
 }
 return faces;
}

/** The first actual 8×10m two-floor stock owner keeps its capped interior
 * rear wall. Only the left facade's upper authored openings participate.
 * Floor slabs, front entry and the other facade planes retain stock ownership. */
export function stockUpperLeftResidenceWindowPlan(width:number,depth:number,height:number,doorWidth:number,doorHeight:number):ResidenceWindowPlan|undefined{
 if(Math.abs(width-8)>EPS||Math.abs(depth-10)>EPS||Math.abs(height-5.6)>EPS||
    Math.abs(doorWidth-1.35)>EPS||Math.abs(doorHeight-2.2)>EPS)return;
 const all=residenceWindowPlan(width,depth,height,2,doorWidth,doorHeight);
 if(!all)return;
 const windows=all.windows.filter(w=>w.side===3&&w.bottom>height*.5);
 if(windows.length!==4)return;
 const result={...all,windows};
 return buildWindowWallFaces(result,doorWidth,doorHeight)?result:undefined;
}
