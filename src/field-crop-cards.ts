import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";

// Coordinates stay double-precision until projected relative to the render origin.
export const FIELD_CROP_STRIDE=8;
export const FIELD_CROP_TILE_LIMIT=16;
export const FIELD_CROP_CARD_LIMIT=1024;
export const FIELD_CROP_CLOSE_M=42;
export const FIELD_CROP_ROW_TOP_M=.15;
const EDGE_M=1;
type Field={x:number;z:number;y:number;widthM?:number;depthM?:number;yawRad?:number;variant:number;fieldForm?:string};
export type CropCard={x:number;z:number;y:number;widthM:number;heightM:number;style:number;shade:number};
export function fieldCropReceipt(feature:Field):number[] {
 const {x,z,y,widthM,depthM,yawRad=0,variant,fieldForm}=feature;
 if((fieldForm!=="vegetable"&&fieldForm!=="strip")||
   widthM===undefined||depthM===undefined||widthM<=2*EDGE_M||depthM<=2*EDGE_M||
   ![x,z,y,widthM,depthM,yawRad,variant].every(Number.isFinite))return [];
 return [x,z,y+FIELD_CROP_ROW_TOP_M+.01,widthM,depthM,yawRad,variant>>>0,fieldForm==="vegetable"?0:1];
}
export function fieldCropRowCount(widthM:number){
 return Math.max(2,Math.min(14,Math.floor(widthM/2.4)));
}
function unit(n:number){
 n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);
 return ((n^(n>>>16))>>>0)/4294967296;
}
export function fieldCropCards(receipts:readonly Float64Array[],focus:{x:number;z:number}):CropCard[]{
 const plots:number[][]=[];
 for(const p of receipts)for(let i=0;i<p.length;i+=FIELD_CROP_STRIDE)plots.push([...p.subarray(i,i+FIELD_CROP_STRIDE)]);
 const distance=(p:number[])=>Math.hypot(wrapSourceX(p[0]-focus.x),p[1]-focus.z);
 plots.sort((a,b)=>distance(a)-distance(b)||a[0]-b[0]||a[1]-b[1]||a[6]-b[6]);
 const out:CropCard[]=[];
 for(const [x,z,y,w,d,yaw,seed,style] of plots){
  if(!Number.isFinite(style)||w<=2*EDGE_M||d<=2*EDGE_M)continue;
  // Edge clearance exceeds the maximum projected half-width + height of
  // the camera-facing quad at any camera orientation.
  const rows=fieldCropRowCount(w), cols=Math.max(1,Math.min(40,Math.floor((d-2*EDGE_M)/(style===0?.75:.63)))),
    c=Math.cos(yaw),s=Math.sin(yaw),sc=sourceUnitsPerMetreAt(z);
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const n=seed^Math.imul(1+row,40503)^Math.imul(1+col,19349663);
   const lx=(row+.5-rows*.5)*((w-2*EDGE_M)/rows)+(unit(n+13)-.5)*.16,
     lz=(col+.5-cols*.5)*((d-2*EDGE_M)/cols)+(unit(n+17)-.5)*.16;
   out.push({x:wrapSourceX(x+(lx*c+lz*s)*sc.x),z:z+(-lx*s+lz*c)*sc.z,y,
     widthM:(style===0?.72:.46)*(.84+unit(n+47)*.27),
     heightM:(style===0?.43:.71)*(.83+unit(n+53)*.25),style,shade:.83+.2*unit(n+67)});
   if(out.length===FIELD_CROP_CARD_LIMIT)return out;
  }
 }
 return out;
}
