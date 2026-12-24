import {buildMedievalWoodVariant} from "./medieval-prop-wood-variants.ts";

/** Small residence-only still-life meshes for #1224. These normalized recipes
 * emit no images, collisions, authored interiors, frame updates or GPU work.
 * All share the existing diffuse/normal atlas (timber/detail 0, metal 1,
 * ceramics 2); vertex tint distinguishes the two condition palettes. */
type RGB=readonly [number,number,number];
type XYZ=readonly [number,number,number];
type Band=0|1|2;
export type ResidenceDressingDraw=Readonly<{
 box(x:number,y:number,z:number,w:number,h:number,d:number,color:RGB,band?:Band):void;
 quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,color:RGB,band?:Band):void;
}>;
export const RESIDENCE_DRESSING_KINDS=[
 "hearth-tool-basket","food-hutch","folded-linen","washstand","kitchen-rack","travel-trunk","simple-shelf","low-stool","trestle-table","carved-chair","sleeping-pallet",
] as const;
export type ResidenceDressingKind=typeof RESIDENCE_DRESSING_KINDS[number];
export type ResidenceDressingAnchor="ground-center"|"surface-center"|"wall-lower-back";
export type ResidenceDressingCondition="maintained"|"worn";
type Zone="hearth-side"|"larder"|"kitchen"|"living"|"wash"|"sleeping";
type Definition=Readonly<{
 sizeM:XYZ; anchor:ResidenceDressingAnchor; zones:readonly Zone[];
 doorClearanceM:number; maxTriangles:number;
 /** Minimum recommended height for the lower attachment edge, if mounted. */
 mountHeightM?:number;
}>;
const definitions={
 "hearth-tool-basket":{sizeM:[.62,.67,.36],anchor:"ground-center",zones:["hearth-side"],doorClearanceM:.28,maxTriangles:250},
 "food-hutch":{sizeM:[.86,1.45,.36],anchor:"ground-center",zones:["larder","kitchen"],doorClearanceM:.37,maxTriangles:324},
 "folded-linen":{sizeM:[.38,.17,.29],anchor:"surface-center",zones:["sleeping","living","wash"],doorClearanceM:.19,maxTriangles:114},
 "washstand":{sizeM:[.60,1.02,.43],anchor:"ground-center",zones:["wash","sleeping"],doorClearanceM:.31,maxTriangles:302},
 "kitchen-rack":{sizeM:[.79,.54,.25],anchor:"wall-lower-back",mountHeightM:1.12,zones:["kitchen","larder"],doorClearanceM:.38,maxTriangles:290},
 "travel-trunk":{sizeM:[.75,.56,.43],anchor:"ground-center",zones:["sleeping","living"],doorClearanceM:.28,maxTriangles:310},
 "simple-shelf":{sizeM:[.72,.37,.26],anchor:"wall-lower-back",mountHeightM:1.05,zones:["living","larder","sleeping"],doorClearanceM:.34,maxTriangles:210},
 "low-stool":{sizeM:[.40,.44,.41],anchor:"ground-center",zones:["living"],doorClearanceM:.31,maxTriangles:240},
 "trestle-table":{sizeM:[.90,.72,.54],anchor:"ground-center",zones:["living"],doorClearanceM:.32,maxTriangles:240},
 "carved-chair":{sizeM:[.43,.86,.46],anchor:"ground-center",zones:["living"],doorClearanceM:.31,maxTriangles:240},
 "sleeping-pallet":{sizeM:[.82,.50,1.70],anchor:"ground-center",zones:["sleeping"],doorClearanceM:.35,maxTriangles:180},
} as const satisfies Record<ResidenceDressingKind,Definition>;

export type ResidenceDressingRecipe=Definition & Readonly<{
 key:ResidenceDressingKind; condition:ResidenceDressingCondition; variantId:string;
 faces:"+z"; footprintHalfM:readonly [number,number]; physics:"static-dressing";
}>;
export function residenceDressingRecipe(key:ResidenceDressingKind,condition:ResidenceDressingCondition):ResidenceDressingRecipe{
 const d=definitions[key];
 return {...d,key,condition,variantId:key+"/"+condition,faces:"+z",physics:"static-dressing",
   footprintHalfM:[d.sizeM[0]/2,d.sizeM[2]/2]};
}
/** Offset from the actual support to the mesh center: wall support is the back
 * of the item, not a nearby floor sample. The placement owner must first
 * qualify a solid wall or tabletop, reject portals, and fit the footprint. */
export function residenceDressingCenterOffset(recipe:ResidenceDressingRecipe):XYZ{
 return [0,recipe.sizeM[1]/2,recipe.anchor==="wall-lower-back"?recipe.sizeM[2]/2:0];
}
/** Stable secondary condition when the room has no authored condition. */
export function seededResidenceDressing(key:ResidenceDressingKind,seed:string,owner:string,ordinal:number){
 let h=2166136261;
 const s=JSON.stringify([seed,owner,key,ordinal]);
 for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
 h=Math.imul(h^(h>>>16),2246822507);
 return residenceDressingRecipe(key,((h^(h>>>13))&1)?"maintained":"worn");
}
const iron:RGB=[76,82,84],brass:RGB=[163,123,62],willow:RGB=[168,123,70],plaster:RGB=[201,177,122],
 ceramic:RGB=[76,126,131],clothPlain:RGB=[190,180,147],clothBlue:RGB=[105,144,143],
 clothDye:RGB=[147,91,72],rope:RGB=[128,100,61];

export function buildResidenceDressing(draw:ResidenceDressingDraw,recipe:ResidenceDressingRecipe):void{
 const {box:b,quad:q}=draw;
 const kept=recipe.condition==="maintained",oak:RGB=kept?[156,108,66]:[126,93,66],
  end:RGB=kept?[100,70,45]:[90,76,61],faded:RGB=kept?clothBlue:[120,134,120];
 function lathe(rings:readonly (readonly [number,number])[],sides:number,color:(side:number,ring:number)=>[RGB,Band],
  scale:[number,number,number]=[1,1,1],offset:[number,number,number]=[0,0,0]){
  const p=(r:number,i:number):XYZ=>[offset[0]+rings[r][1]*scale[0]*Math.cos(i*Math.PI*2/sides),
   offset[1]+rings[r][0]*scale[1],offset[2]+rings[r][1]*scale[2]*Math.sin(i*Math.PI*2/sides)];
  for(let j=0;j+1<rings.length;j++)for(let i=0;i<sides;i++){
   const [col,band]=color(i,j);q(p(j,i+1),p(j,i),p(j+1,i),p(j+1,i+1),col,band);
  }
 }
 switch(recipe.key){
  case "trestle-table":
  case "carved-chair":
   // Already-published recognisable shared atlas timber models.
   buildMedievalWoodVariant({box:b,pot(){throw new RangeError("unexpected vessel in residence timber");}},
     recipe.key==="trestle-table"?"table":"chair",recipe.key==="trestle-table"?1:0);
   break;
  case "sleeping-pallet":
   // Medieval low wooden sleeping pallet, slatted floor support, straw
   // mattress, folded dyed blanket and a visible cloth head pillow.
   // All components meet the physical envelope; never a single solid cube.
   for(const x of [-.413,.413])for(const z of [-.42,.42])b(x,-.325,z,.15,.35,.14,end,0);
   for(const x of [-.41,.41])b(x,-.16,0,.13,.20,.94,oak,0);
   for(const z of [-.42,-.14,.14,.42])b(0,-.065,z,.86,.09,.15,end,0);
   b(0,.07,0,.90,.19,.90,willow,0);
   b(0,.184,.115,.88,.055,.60,kept?clothBlue:clothDye,0);
   b(0,.15,.42,.88,.123,.07,kept?clothBlue:clothDye,0);
   b(0,.239,-.333,.54,.15,.19,clothPlain,0);
   b(0,.328,-.414,.84,.344,.085,oak,0);
   break;
  case "low-stool":
   // Same timber silhouette and atlas as the stock chair/1 art; this
   // residence recipe carries no dynamic body or persistence contract.
   buildMedievalWoodVariant({box:b,pot(){throw new RangeError("unexpected vessel in low stool");}},"chair",1);
   break;
  case "hearth-tool-basket":
   // Low rectangular split-wood carrier with a rim and upright hearth tools.
   b(0,-.453,0,.87,.094,.81,end,0);
   for(const z of [-.40,.40]){
    for(const y of [-.33,-.245,-.155])b(0,y,z,.91,.073,.061,y<-.29?end:willow,0);
    b(0,-.102,z,.935,.053,.077,rope,0);
   }
   for(const x of [-.424,.424])b(x,-.264,0,.085,.335,.803,willow,0);
   b(-.146,-.015,-.126,.032,.806,.048,iron,1);
   b(-.146,.408,-.126,.058,.174,.067,oak,0);
   b(.155,-.03125,-.185,.039,.7735,.042,iron,1);
   b(.155,.376,-.185,.08,.145,.066,oak,0);
   b(.207,-.028,.218,.105,.38,.156,willow,0);
   break;
  case "food-hutch":
   for(const x of [-.428,.428]){
    b(x,-.016,-.424,.103,.955,.103,end,0);
    b(x,-.048,.389,.105,.904,.105,end,0);
    b(x,-.009,0,.063,.79,.858,oak,0);
   }
   b(0,-.029,-.429,.83,.785,.064,end,0);
   for(const y of [-.36,-.12,.115,.436])b(0,y,0,.982,.073,.94,oak,0);
   for(const x of [-.22,.22]){
    b(x,-.246,.445,.414,.207,.053,end,0);
    b(x,-.246,.474,.379,.171,.028,oak,0);
    b(x+(x<0?.126:-.126),-.240,.488,.054,.035,.018,brass,1);
   }
   b(-.247,.174,-.087,.173,.054,.23,plaster,2);
   b(.199,.202,-.172,.258,.103,.274,clothDye,0);
   b(-.217,.215,-.077,.24,.046,.139,creamBread(),0);
   break;
  case "folded-linen":
   b(0,-.373,0,.986,.254,.971,kept?clothPlain:faded,0);
   b(.025,-.105,-.023,.868,.282,.813,kept?faded:clothPlain,0);
   b(-.052,.180,.033,.756,.288,.672,kept?clothPlain:clothDye,0);
   b(-.068,.377,-.012,.628,.106,.50,faded,0);
   for(const y of [-.37,-.125,.181]){
    const z=y<-.2?.487:y<0?.384:.369;
    b(-.124,y,z,.252,.021,.015,clothDye,0);
   }
   break;
  case "washstand":
   for(const x of [-.373,.373])for(const z of [-.355,.355])b(x,-.166,z,.128,.668,.127,end,0);
   b(0,.202,0,.973,.102,.936,oak,0);b(0,-.307,0,.825,.069,.724,oak,0);
   for(const z of [-.349,.349])b(0,.118,z,.785,.143,.071,oak,0);
   lathe([[.257,.176],[.286,.22],[.375,.358],[.456,.427],[.48,.423],[.472,.367],[.397,.312],[.31,.174]],10,
    (_i,j)=>[j===3||j===4?plaster:ceramic,2], [1,1,.91],[0,-.005,.015]);
   b(0,.281,.015,.247,.038,.203,ceramic,2);
   b(.24,-.237,-.09,.207,.074,.252,faded,0);
   break;
  case "kitchen-rack":
   b(0,.354,-.316,.965,.193,.34,oak,0);
   for(const x of [-.357,.357])b(x,-.036,-.357,.137,.744,.277,end,0);
   b(0,.455,-.006,.98,.089,.899,oak,0);
   b(0,.259,.159,.848,.053,.075,iron,1);
   b(-.284,.093,.159,.034,.348,.037,iron,1);
   b(-.284,-.128,.176,.143,.122,.097,iron,1);
   b(-.059,.102,.151,.045,.322,.051,oak,0);
   b(-.059,-.101,.170,.113,.144,.064,oak,0);
   b(.281,.091,.159,.035,.332,.043,iron,1);
   lathe([[-.468,.174],[-.427,.237],[-.343,.282],[-.275,.283],[-.274,.234],[-.319,.204],[-.397,.152]],8,
    ()=>[iron,1],[.53,1,.51],[.265,0,.223]);
   b(.265,-.44,.223,.154,.055,.15,iron,1);
   // One slanted neck (same six iron faces as the former box). Its upper
   // end enters the vertical handle, and the lower end meets the rim's wall
   // rather than passing through the open centre of the bowl.
   const x=.2395,X=.2945,y=-.2935,Y=-.0575,z=.071,Z=.127,left=.131,right=.187;
   q([x,y,Z],[X,y,Z],[X,Y,right],[x,Y,right],iron,1);
   q([X,y,z],[x,y,z],[x,Y,left],[X,Y,left],iron,1);
   q([X,y,Z],[X,y,z],[X,Y,left],[X,Y,right],iron,1);
   q([x,y,z],[x,y,Z],[x,Y,right],[x,Y,left],iron,1);
   q([x,Y,right],[X,Y,right],[X,Y,left],[x,Y,left],iron,1);
   q([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],iron,1);
   break;
  case "travel-trunk":
   b(0,-.175,0,.926,.65,.864,oak,0);
   for(const x of [-.42,.42])for(const z of [-.394,.394])b(x,-.176,z,.142,.647,.162,end,0);
   for(const z of [-.447,.447])b(0,-.357,z,.93,.12,.09,end,0);
   for(let i=-2;i<=2;i++)b(0,.232+(2-Math.abs(i))*.064,i*.184,.947,.222,.184,oak,0);
   // The original metal strips follow the stepped lid. Connect each exposed
   // vertical riser with one outward-facing strip, without adding closed boxes.
   for(const x of [-.305,.305]){
    const yc=(i:number)=>.35+(2-Math.abs(i))*.064;
    for(let i=-2;i<=2;i++)b(x,yc(i),i*.184,.059,.023,.185,iron,1);
    for(let i=-2;i<2;i++){
     const rise=yc(i+1)>yc(i),z=(i+.5)*.184+(rise?-.00025:.00025),
      y=Math.min(yc(i),yc(i+1))+.0115-.004,Y=Math.max(yc(i),yc(i+1))-.0115+.004,
      X=x+.0295,L=x-.0295;
     if(rise)q([L,y,z],[L,Y,z],[X,Y,z],[X,y,z],iron,1);
     else q([X,y,z],[X,Y,z],[L,Y,z],[L,y,z],iron,1);
    }
   }
   b(0,.098,.469,.165,.207,.045,iron,1);
   b(0,.047,.489,.071,.089,.02,brass,1);
   break;
  case "simple-shelf":
   b(0,.38,-.007,.99,.16,.976,oak,0);b(0,.127,-.413,.934,.128,.14,end,0);
   for(const x of [-.33,.33]){
    b(x,-.041,-.337,.155,.803,.277,end,0);
    b(x,.095,-.14,.149,.391,.492,oak,0);
    b(x,.204,.045,.122,.225,.324,oak,0);
   }
   b(-.298,.459,-.118,.24,.081,.246,faded,0);
   b(0,.444,.396,.944,.085,.087,end,0);
   break;
 }
}
function creamBread():RGB{return [179,138,83];}
