import {buildWoodTabletopArt,WOOD_TABLETOP_ART,type WoodTabletopKey} from "./wood-tabletop-art.ts";
import {HARBOR_ART_SIZE,HARBOR_ART_TRIANGLES,HARBOR_NET_SIZE,HARBOR_NET_TRIANGLES,type HarborArtKey,type HarborArtEmitter} from "./harbor-art-metadata.ts";
import {ROSEFEN_SIZE,ROSEFEN_TRIANGLES,type RosefenArtKey,type RosefenEmitter} from "./rosefen-original-art.ts";
import {ALD_ART_RECIPES,type AldArtKey,type AldArtEmitter} from "./ald-original-art-metadata.ts";
import {ORCHARD_ART_RECIPES,type OrchardArtKey,type OrchardArtEmitter} from "./orchard-art-metadata.ts";
import {GLAZED_BASIN_ART_SIZE_M} from "./themed-art-metadata.ts";
import {buildResidencePendant,RESIDENCE_PENDANT_SIZE_M} from "./residence-pendant-art.ts";
import {buildFungalArt,FUNGAL_ART_RECIPES,type FungalArtKey} from "./fungal-prop-art.ts";
import {buildCafeServingArt,CAFE_SERVING_LIMITS,type CafeServingKind} from "./cafe-serving-art.ts";
import {buildRearHandleLogCarrier} from "./household-carrier-presentation-art.ts";
import {buildHouseholdFrontageArt,HOUSEHOLD_FRONTAGE_ART,type HouseholdFrontageArt} from "./household-frontage-art.ts";
import {buildMarketProp,marketPropRecipe,MARKET_PROP_KINDS,type MarketPropKind} from "./market-prop-art.ts";
import {buildResidenceDressing,residenceDressingRecipe,RESIDENCE_DRESSING_KINDS,type ResidenceDressingKind} from "./residence-dressing-art.ts";
import {compoundFern,medievalWorldPropRenderHeightM} from "./forest-fern-presentation-art.ts";
import {buildHutchCeramicStillLife} from "./hutch-ceramic-still-life.ts";
import {buildMedievalWorldProp,MEDIEVAL_WORLD_PROP_RECIPES,type MedievalWorldPropKind} from "./medieval-world-prop-recipes.ts";
import {buildLowIncenseDish} from "./shrine-incense-presentation-art.ts";
import {buildMedievalPoiDressingArt,MEDIEVAL_POI_DRESSING_ART,type MedievalPoiDressingKind} from "./medieval-poi-dressing-art.ts";
import {buildMedievalVesselVariant} from "./medieval-prop-vessel-variants.ts";
import {buildWornLowStool,WORN_LOW_STOOL_TRIANGLES} from "./ordinary-worn-stool-art.ts";
import {buildWornSleepingPallet,WORN_SLEEPING_PALLET_TRIANGLES} from "./worn-sleeping-pallet-art.ts";
import {buildWornWashstand,WORN_WASHSTAND_TRIANGLES} from "./worn-washstand-art.ts";
import {BRIAR_ROUND_STOOL_SIZE,BRIAR_ROUND_STOOL_VISUAL,buildBriarRoundStool} from "./briar-round-stool-art.ts";
import {buildMarshDriftwoodArt,MARSH_DRIFTWOOD_SIZE_M,MARSH_DRIFTWOOD_TRIANGLES} from "./marsh-driftwood-art.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
type XYZ=readonly [number,number,number];
type Band=0|1|2;
type Builder={quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,rgb:XYZ,band?:Band):void;box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:XYZ,band?:Band):void};
export type ThemedArtKey= WoodTabletopKey|HarborArtKey|RosefenArtKey|AldArtKey|OrchardArtKey|FungalArtKey|HouseholdFrontageArt|
 {family:"cafe";kind:CafeServingKind;variant:0}|
 {family:"market";kind:MarketPropKind;variant:0|1}|
 {family:"medieval";kind:"barrel"|"wash-basin";variant:0|1}|
 {family:"residence-light";kind:"suspended-candle-lantern";variant:0|1}|
 {family:"residence";kind:ResidenceDressingKind;variant:0|1;visual?:never}|
 {family:"residence";kind:"low-stool";variant:0|1;visual:typeof BRIAR_ROUND_STOOL_VISUAL}|
 {family:"natural";kind:MedievalWorldPropKind;variant:number}|
 {family:"marsh";kind:"marsh-driftwood-102";variant:0}|
 {family:"poi";kind:MedievalPoiDressingKind;variant:number};
const WORLD_MAX_TRIANGLES=384;
export {GLAZED_BASIN_ART_SIZE_M} from "./themed-art-metadata.ts";
export const themedArtId=(art:ThemedArtKey)=>art.family+"/"+art.kind+"/"+art.variant+(art.family==="residence"&&art.visual?"/"+art.visual:"");
export function themedArtGeometry(art:ThemedArtKey,orchardEmitter?:OrchardArtEmitter,aldEmitter?:AldArtEmitter,harborEmitter?:HarborArtEmitter,rosefenEmitter?:RosefenEmitter){
 const {variant}=art;
 if(!Number.isInteger(variant)||variant<0)return undefined;
 let sizeM:XYZ,maxTriangles:number,emit:(b:Builder)=>void;
 switch(art.family){
 case "wood-tabletop":{
  if(variant!==0||!Object.hasOwn(WOOD_TABLETOP_ART,art.kind))return undefined;
  const recipe=WOOD_TABLETOP_ART[art.kind];sizeM=recipe.sizeM;maxTriangles=recipe.triangles;emit=b=>buildWoodTabletopArt(b,art.kind);break;
 }
 case "cafe":{
  if(variant!==0||!Object.hasOwn(CAFE_SERVING_LIMITS,art.kind))return undefined;
  const recipe=CAFE_SERVING_LIMITS[art.kind];
  sizeM=recipe.sizeM;maxTriangles=recipe.maxTriangles;emit=b=>buildCafeServingArt(b,art.kind);break;
 }
 case "market":{
  if(!MARKET_PROP_KINDS.includes(art.kind)||art.variant>1)return undefined;
  const r=marketPropRecipe(art.kind,art.variant);
  sizeM=r.sizeM;maxTriangles=r.maxTriangles;emit=b=>buildMarketProp(b,r);break;
 }
 case "medieval":{
  if((art.kind!=="barrel"&&art.kind!=="wash-basin")||art.variant>1)return undefined;
  const bowl=art.kind==="wash-basin";
  sizeM=bowl?GLAZED_BASIN_ART_SIZE_M:PROP_PHYSICS_PROFILES.barrel.sizeM;
  maxTriangles=bowl?260:WORLD_MAX_TRIANGLES;
  emit=b=>buildMedievalVesselVariant({...b,pot(rings,sides,material){
   const ring=(j:number,i:number):XYZ=>{
    const a=i*2*Math.PI/sides,[y,r]=rings[j];
    return [r*Math.cos(a),y,r*Math.sin(a)];
   };
   for(let j=0;j+1<rings.length;j++)for(let i=0;i<sides;i++){
    const [col,band]=material(i,j);
    if(band!==0&&band!==1&&band!==2)throw new RangeError("Unmapped themed vessel material band");
    b.quad(ring(j,i+1),ring(j,i),ring(j+1,i),ring(j+1,i+1),col,band);
   }
  }},bowl?"bowl":"barrel",variant);break;
 }
 case "residence-light":{
  if(art.kind!=="suspended-candle-lantern"||variant>1)return undefined;
  sizeM=RESIDENCE_PENDANT_SIZE_M;maxTriangles=108;emit=b=>buildResidencePendant(b,variant===0?0:1);break;
 }
 case "residence":{
  if(!RESIDENCE_DRESSING_KINDS.includes(art.kind)||art.variant>1)return undefined;
  if(art.visual===BRIAR_ROUND_STOOL_VISUAL&&art.kind==="low-stool"){
   sizeM=BRIAR_ROUND_STOOL_SIZE;maxTriangles=76;emit=b=>buildBriarRoundStool(b.quad,variant===1,triangle);break;
  }
  const r=residenceDressingRecipe(art.kind,variant===0?"maintained":"worn");
  if(art.kind==="low-stool"&&variant===1){
   sizeM=r.sizeM;maxTriangles=WORN_LOW_STOOL_TRIANGLES;emit=b=>buildWornLowStool(b.quad,triangle);break;
  }
  if(art.kind==="sleeping-pallet"&&variant===1){
   sizeM=r.sizeM;maxTriangles=WORN_SLEEPING_PALLET_TRIANGLES;emit=b=>buildWornSleepingPallet(b.quad);break;
  }
  if(art.kind==="washstand"&&variant===1){
   sizeM=r.sizeM;maxTriangles=WORN_WASHSTAND_TRIANGLES;emit=b=>buildWornWashstand(b.quad,triangle);break;
  }
  sizeM=r.sizeM;maxTriangles=r.maxTriangles;emit=b=>{buildResidenceDressing(b,r);
   if(r.key==="food-hutch")buildHutchCeramicStillLife(b.quad,r.condition);
  };break;
 }
 case "household-frontage":{
  if(art.variant>1||!Object.hasOwn(HOUSEHOLD_FRONTAGE_ART,art.kind))return undefined;
  const r=HOUSEHOLD_FRONTAGE_ART[art.kind];
  sizeM=r.sizeM;maxTriangles=r.maxTriangles;emit=b=>art.kind==="split-log-carrier"&&art.variant===0?buildRearHandleLogCarrier(b):buildHouseholdFrontageArt(b,art.kind,art.variant);break;
 }
 case "harbor":{
  if(!harborEmitter||variant!==0)return undefined;
  if(art.kind==="fish-sorting-table"){sizeM=HARBOR_ART_SIZE;maxTriangles=HARBOR_ART_TRIANGLES;}
  else if(art.kind==="net-mending-stand"){sizeM=HARBOR_NET_SIZE;maxTriangles=HARBOR_NET_TRIANGLES;}
  else return undefined;
  emit=harborEmitter;break;
 }
 case "rosefen-shrine":{
  if(!rosefenEmitter||variant!==0||art.kind!=="glazed-bronze-collar-incense-dish")return undefined;
  sizeM=ROSEFEN_SIZE;maxTriangles=ROSEFEN_TRIANGLES;emit=rosefenEmitter;break;
 }
 case "ald-gallery":{
  if(!aldEmitter||variant!==0||!Object.hasOwn(ALD_ART_RECIPES,art.kind))return undefined;
  const r=ALD_ART_RECIPES[art.kind];sizeM=r.sizeM;maxTriangles=r.triangles;emit=b=>aldEmitter(b,art.kind);break;
 }
 case "orchard":{
  if(!orchardEmitter||variant!==0||!Object.hasOwn(ORCHARD_ART_RECIPES,art.kind))return undefined;
  const r=ORCHARD_ART_RECIPES[art.kind];sizeM=r.sizeM;maxTriangles=r.triangles;emit=b=>orchardEmitter(b,art.kind);break;
 }
 case "fungal":{
  if(!Object.hasOwn(FUNGAL_ART_RECIPES,art.kind))return undefined;
  const r=FUNGAL_ART_RECIPES[art.kind];if(variant>=r.variants)return undefined;
  sizeM=r.sizeM;maxTriangles=r.maxTriangles;emit=b=>buildFungalArt(b,art.kind,variant);break;
 }
 case "natural":{
  if(!Object.hasOwn(MEDIEVAL_WORLD_PROP_RECIPES,art.kind))return undefined;
  const r=MEDIEVAL_WORLD_PROP_RECIPES[art.kind];
  if(variant>=r.variants)return undefined;
  sizeM=[r.footprintM[0],medievalWorldPropRenderHeightM(art.kind,variant),r.footprintM[1]];maxTriangles=WORLD_MAX_TRIANGLES;
  emit=art.kind==="forest-fern"&&variant===2?compoundFern:b=>buildMedievalWorldProp(b,art.kind,variant);break;
 }
 case "marsh":{
  if(art.kind!=="marsh-driftwood-102"||variant!==0)return undefined;
  sizeM=MARSH_DRIFTWOOD_SIZE_M;maxTriangles=MARSH_DRIFTWOOD_TRIANGLES;emit=b=>{if(!buildMarshDriftwoodArt(b))throw new Error("Invalid native marsh art");};break;
 }
 case "poi":{
  if(!Object.hasOwn(MEDIEVAL_POI_DRESSING_ART,art.kind))return undefined;
  const r=MEDIEVAL_POI_DRESSING_ART[art.kind];
  if(variant>=r.variants)return undefined;
  sizeM=[r.footprintM[0],r.heightM,r.footprintM[1]];maxTriangles=WORLD_MAX_TRIANGLES;
  emit=art.kind==="votive-incense-dish"&&variant===1?buildLowIncenseDish:b=>buildMedievalPoiDressingArt(b,art.kind,variant);break;
 }
 default:return undefined;
 }
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],uvs:number[]=[];
 type UV=readonly [number,number];
 function triangle(a:XYZ,b:XYZ,c:XYZ,rgb:XYZ,uv:readonly [UV,UV,UV]){
  const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2],bx=c[0]-a[0],by=c[1]-a[1],bz=c[2]-a[2];
  const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,L=Math.hypot(nx,ny,nz);
  if(L<1e-10)return;
  if(!Number.isFinite(L))throw new TypeError("Nonfinite prop surface "+themedArtId(art));
  [a,b,c].forEach((p,i)=>{
   positions.push(...p);normals.push(nx/L,ny/L,nz/L);
   colors.push(...rgb,255);uvs.push(...uv[i]);
  });
 }
 const quad:Builder["quad"]=(a,b,c,d,rgb,band=0)=>{
  const u=band/3+.009,U=(band+1)/3-.009,v=.025,V=.975;
  if((a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2])){
   triangle(a,c,d,rgb,[[u,v],[U,V],[u,V]]);return;
  }
  triangle(a,b,c,rgb,[[u,v],[U,v],[U,V]]);
  triangle(a,c,d,rgb,[[u,v],[U,V],[u,V]]);
 };
 const box:Builder["box"]=(cx,cy,cz,w,h,d,rgb,band=0)=>{
  const x=cx-w/2,X=cx+w/2,y=cy-h/2,Y=cy+h/2,z=cz-d/2,Z=cz+d/2;
  quad([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z],rgb,band);
  quad([X,y,z],[x,y,z],[x,Y,z],[X,Y,z],rgb,band);
  quad([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z],rgb,band);
  quad([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z],rgb,band);
  quad([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z],rgb,band);
  quad([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],rgb,band);
 };
 emit({quad,box});
 const triangles=positions.length/9;
 if((art.family==="orchard"||art.family==="ald-gallery"||art.family==="harbor"||art.family==="rosefen-shrine")&&triangles!==maxTriangles)throw new RangeError(themedArtId(art)+": mismatched exact deferred geometry count");
 if(!triangles||triangles>maxTriangles)throw new RangeError(themedArtId(art)+": "+triangles+" triangles exceeds "+maxTriangles);
 return {positions,normals,colors,uvs,triangles,sizeM};
}
