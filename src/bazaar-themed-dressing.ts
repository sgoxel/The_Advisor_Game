import {wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {marketPropRecipe,type MarketPropKind,type MarketPropRecipe} from "./market-prop-art.ts";
import {planWorldPropOwner,type WorldPropAnchor,type WorldPropKind,type WorldPropRecipe} from "./world-prop-placement.ts";

const LABELS={
 "goods-crate":"stacked-goods",
 "produce-basket":"woven-basket",
 "market-umbrella":"market-umbrella",
 "fish-rack":"fish-drying-rack",
} as const satisfies Partial<Record<WorldPropKind,MarketPropKind>>;
const specs=Object.fromEntries(Object.entries(LABELS).map(([name,kind])=>{
 const [width,,depth]=marketPropRecipe(kind,0).sizeM;
 return [name,{width,depth,slopeMax:0,variants:2} satisfies WorldPropRecipe];
})) as Partial<Record<WorldPropKind,WorldPropRecipe>>;

/** Additional dressing behind the original stall rows, restricted to the
 * same resolved market owner used by addBazaar. Floor and numbered stalls are
 * unchanged. Existing stalls, table clusters, central aisle and perimeter
 * remain authoritative; this never creates or replaces a building. */
export function planBazaarSupplement(seed:string,owner:string,width:number,depth:number){
 if(!Number.isFinite(width)||!Number.isFinite(depth)||width<12||depth<14||width>64||depth>50)return [];
 const w=width/2,d=depth/2,big=width>=24,pitch=big?3.3:2.8,stallW=big?2.6:2.2,count=Math.max(1,Math.floor((width-2)/pitch));
 const rowNorth=-.33*depth,rowSouth=.1*depth,anchors:WorldPropAnchor[]=[];
 for(const [side,row] of [[-1,rowNorth],[1,rowSouth]] as const)
  for(let i=0;i<count;i++){
   const x=(i-(count-1)/2)*pitch;
   // Stall counter and current crate lie toward the aisle. Both sets of new
   // placements start behind the stall row and prefer small utility props.
   for(const [p,lateral,back] of [[0,-.52,2.2],[1,.45,3.36]] as const)
    anchors.push({key:`bazaar-back/${side}/${i}/${p}`,theme:"market",use:"stall",x:x+lateral,z:row+side*back,
     heading:side===-1?0:Math.PI,priority:2-p,alternatives:[[0,0],[.18,0],[-.18,0]],
     allowed:p===0?["goods-crate","produce-basket"]:["market-umbrella","goods-crate","produce-basket"]});
  }
 const exclusions=[
  // Includes the old cloth canopy and its aisle-side crate. Preserve an open
  // circulation strip across both rows and at both exposed ends.
  {x0:-w,z0:rowNorth-1.61,x1:w,z1:rowSouth+1.61},
  ...[-1,1].map(side=>({x0:side*width*.18-2.05,z0:depth*.3-1.9,x1:side*width*.18+2.05,z1:depth*.3+1.85})),
 ];
 const ownerBounds={x0:-w+1.35,z0:-d+.58,x1:w-1.35,z1:d-.58};
 const ground=()=>({y:.19,slope:0,wet:false});
 const plan=[...planWorldPropOwner({seed,owner,anchors,limit:36,ownerBounds,exclusions,recipes:specs,ground})];
 // Reconsider a small number of existing crate slots only, retaining IDs,
 // base roster and all other accepted padded rectangles. Never squeeze new
 // models into an occupied aisle or reserve a slot when the rack cannot fit.
 let racks=0;
 const eligible=(key:string)=>{let h=2166136261;for(const c of JSON.stringify([seed,owner,key,"smoked-fish-v1"]))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)%4===0;};
 for(let i=0;i<plan.length&&racks<2;i++){
  const p=plan[i];if(p.kind!=="goods-crate"||!p.anchorKey.endsWith("/0")||!eligible(p.anchorKey))continue;
  const anchor=anchors.find(a=>a.key===p.anchorKey);if(!anchor)continue;
  const replacement=planWorldPropOwner({seed,owner,ownerBounds,ground,recipes:specs,limit:1,
   anchors:[{...anchor,allowed:["fish-rack"]}],exclusions:[...exclusions,...plan.filter((_,j)=>j!==i).map(q=>q.bounds)]})[0];
  if(replacement?.id===p.id){plan[i]=replacement;racks++;}
 }
 return plan.map(p=>({...p,model:marketPropRecipe(LABELS[p.kind as keyof typeof LABELS],p.variant as 0|1) satisfies MarketPropRecipe}));
}

export type MarketDressingReceipt=Readonly<{id:string;kind:MarketPropKind;variant:0|1;x:number;z:number;y:number;yaw:number}>;
/** Match the official market geometry offsetLocal/Builder.placeAt convention
 * before rendering later reprojects this canonical physical anchor. */
export function marketDressingReceipts(seed:string,feature:Readonly<{
 code:string;x:number;y:number;z:number;widthM:number;depthM:number;yawRad?:number;
}>):readonly MarketDressingReceipt[]{
 const yaw=feature.yawRad??0;
 if(!feature.code||![feature.x,feature.y,feature.z,yaw].every(Number.isFinite))return [];
 const c=Math.cos(yaw),s=Math.sin(yaw),scale=sourceUnitsPerMetreAt(feature.z);
 return planBazaarSupplement(seed,feature.code,feature.widthM,feature.depthM).map(p=>({
  id:p.id,kind:p.model.key,variant:p.model.variant,
  x:wrapSourceX(feature.x+(p.x*c+p.z*s)*scale.x),z:feature.z+(-p.x*s+p.z*c)*scale.z,
  y:feature.y+p.y,yaw:yaw+p.yaw,
 }));
}
