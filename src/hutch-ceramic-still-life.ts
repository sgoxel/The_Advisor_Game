import type {ResidenceDressingDraw,ResidenceDressingCondition} from "./residence-dressing-art.ts";

type XYZ=readonly [number,number,number];
type Ring=readonly [normalizedY:number,radius:number];
// The existing food-hutch middle board is .982 × .073 × .94 centered
// at y=.115. Both vessels sit directly on its upward face; the unoccupied
// front strip and the next shelf's underside bound their entire geometry.
// This is part of the original hutch mesh, not a separate placed entity.
const BOARD_TOP=.115+.073*.5;
const SIDES=6;
export const HUTCH_CERAMIC_TRIANGLES=84;
export function buildHutchCeramicStillLife(quad:ResidenceDressingDraw["quad"],condition:ResidenceDressingCondition){
 const kept=condition==="maintained";
 type RGB=readonly [number,number,number];
 const glaze:RGB=kept?[76,129,132]:[96,116,110],rim:RGB=kept?[211,189,141]:[182,161,120],
  inside:RGB=kept?[69,109,113]:[81,101,95],clay:RGB=kept?[177,108,69]:[137,90,65],
  neck:RGB=kept?[197,154,95]:[160,124,86],cavity:RGB=kept?[105,64,40]:[97,65,49];
 const vessel=(cx:number,cz:number,rx:number,rz:number,rings:readonly Ring[],cavityY:number,profile:readonly RGB[],foot:RGB,inner:RGB)=>{
  const p=(j:number,i:number):XYZ=>{
   const a=(i%SIDES)*Math.PI*2/SIDES,[y,r]=rings[j];
   return [cx+rx*r*Math.cos(a),y,cz+rz*r*Math.sin(a)];
  };
  const bottom:XYZ=[cx,rings[0][0],cz],innerFloor:XYZ=[cx,cavityY,cz];
  for(let i=0;i<SIDES;i++){
   // Closed flat ceramic foot, no pass-through bottom.
   quad(bottom,bottom,p(0,i),p(0,i+1),foot,2);
   for(let j=0;j<rings.length-1;j++)quad(p(j,i+1),p(j,i),p(j+1,i),p(j+1,i+1),profile[j],2);
   // Actual open rim and recessed cavity, not a painted solid cylinder.
   quad(innerFloor,innerFloor,p(rings.length-1,i+1),p(rings.length-1,i),inner,2);
  }
 };
 // Glazed wide shallow eating bowl, ~.18 × .14 m at the stock hutch scale.
 vessel(-.235,.255,.105,.205,[[BOARD_TOP,.58],[.205,1],[.199,.80]],.169,[glaze,rim],glaze,inside);
 // Tapered storage flask, ~.17 × .14 × .30 m: broad body, narrow open
 // neck and visible lip. A distinct period silhouette, not another bowl.
 vessel(.205,.255,.10,.19,[[BOARD_TOP,.64],[.217,1],[.352,.37],[.348,.25]],.314,[clay,clay,neck],clay,cavity);
}
