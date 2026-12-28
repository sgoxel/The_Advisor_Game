import {buildMarketFishRack} from "./market-fish-rack-art.ts";
/** Static street/market art for #1224. Geometry is centered in [-.5,.5].
 * Add half its physical height to a ground anchor. Local +z faces the route.
 * Existing albedo/normal atlas columns: 0 timber/detail, 1 metal, 2 ceramic. */
type RGB=readonly [number,number,number];
type XYZ=readonly [number,number,number];
type Atlas=0|1|2;
export type MarketPropDraw=Readonly<{
 box(x:number,y:number,z:number,w:number,h:number,d:number,color:RGB,band?:Atlas):void;
 quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,color:RGB,band?:Atlas):void;
}>;
export const MARKET_PROP_KINDS=["merchant-stall","striped-awning","market-umbrella","stacked-goods","woven-basket","street-sign","street-bench","fish-drying-rack"] as const;
export type MarketPropKind=typeof MARKET_PROP_KINDS[number];
type Scope="market"|"market-frontage"|"street-edge";
type Placement="merchant-edge"|"frontage-edge"|"furnishing-strip"|"vendor-dressing";
type Data=Readonly<{sizeM:XYZ; contexts:readonly Scope[]; clearanceM:number; placement:Placement; maxTriangles:number}>;
const definitions={
 "merchant-stall":{sizeM:[2.45,2.18,1.46],contexts:["market"],clearanceM:.45,placement:"merchant-edge",maxTriangles:330},
 "striped-awning":{sizeM:[2.55,2.42,1.50],contexts:["market-frontage"],clearanceM:.38,placement:"frontage-edge",maxTriangles:200},
 "market-umbrella":{sizeM:[2.06,2.19,2.06],contexts:["market","market-frontage"],clearanceM:.38,placement:"merchant-edge",maxTriangles:105},
 "stacked-goods":{sizeM:[.85,.82,.65],contexts:["market","market-frontage"],clearanceM:.24,placement:"vendor-dressing",maxTriangles:290},
 "woven-basket":{sizeM:[.47,.40,.47],contexts:["market","market-frontage","street-edge"],clearanceM:.22,placement:"vendor-dressing",maxTriangles:285},
 "street-sign":{sizeM:[.84,1.76,.44],contexts:["street-edge","market-frontage"],clearanceM:.29,placement:"furnishing-strip",maxTriangles:143},
 "street-bench":{sizeM:[1.50,.86,.53],contexts:["street-edge","market-frontage"],clearanceM:.31,placement:"furnishing-strip",maxTriangles:180},
 "fish-drying-rack":{sizeM:[.94,1.12,.40],contexts:["market"],clearanceM:.24,placement:"vendor-dressing",maxTriangles:144},
} as const satisfies Record<MarketPropKind,Data>;
export type MarketPropRecipe=Data & Readonly<{key:MarketPropKind;variant:0|1;variantId:string;
 anchor:"ground-center"; faces:"+z"; footprintHalfM:readonly [number,number]; physics:"static-dressing"}>;
export function marketPropRecipe(key:MarketPropKind,variant:0|1):MarketPropRecipe{
 const base=definitions[key];
 return {...base,key,variant,variantId:key+"/"+variant,anchor:"ground-center",faces:"+z",physics:"static-dressing",
  footprintHalfM:[base.sizeM[0]/2,base.sizeM[2]/2]};
}
export function seededMarketPropRecipe(key:MarketPropKind,seed:string,ownerKey:string,ordinal:number){
 let h=2166136261;
 const s=JSON.stringify([seed,ownerKey,key,ordinal]);
 for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
 h=Math.imul(h^(h>>>16),2246822507);
 return marketPropRecipe(key,((h^(h>>>13))&1) as 0|1);
}
const oak:RGB=[150,100,60],edge:RGB=[95,65,46],ash:RGB=[176,130,79],iron:RGB=[74,78,81],
 cream:RGB=[188,171,124],red:RGB=[143,78,61],blue:RGB=[66,111,122],moss:RGB=[114,133,72],
 ochre:RGB=[165,118,51],wicker:RGB=[171,130,70],rope:RGB=[139,105,60];
export function buildMarketProp(draw:MarketPropDraw,recipe:MarketPropRecipe):void{
 const {box:b,quad:q}=draw;
 const wood=recipe.variant?ash:oak, cloth=recipe.variant?blue:red, ink=recipe.variant?moss:ochre;
 function canopy(y0:number,y1:number,n:number){
  for(let i=0;i<n;i++){
   const x=-.49+.98*i/n,X=-.49+.98*(i+1)/n,k=i%2?cloth:cream;
   q([x,y1,-.47],[x,y0,.47],[X,y0,.47],[X,y1,-.47],k,0);
   q([X,y1-.01,-.47],[X,y0-.01,.47],[x,y0-.01,.47],[x,y1-.01,-.47],k,0);
   b((x+X)/2,y0-.031,.463,X-x,.058,.022,k,0);
  }
 }
 function crate(cx:number,cy:number,cz:number,scale:number){
  const p=(x:number,y:number,z:number,w:number,h:number,d:number,k:RGB)=>b(cx+x*scale,cy+y*scale,cz+z*scale,w*scale,h*scale,d*scale,k,0);
  p(0,-.20,0,.92,.07,.81,edge);
  for(const x of [-.42,.42])for(const z of [-.38,.38])p(x,-.015,z,.077,.40,.08,edge);
  for(const y of [-.115,.078])for(const z of [-.399,.399])p(0,y,z,.902,.133,.052,y<0?wood:ash);
  for(const x of [-.44,.44])p(x,.025,0,.044,.28,.76,wood);
 }
 switch(recipe.key){
  case "fish-drying-rack":buildMarketFishRack(draw,recipe.variant);break;
  case "merchant-stall":
   for(const x of [-.425,.425])for(const z of [-.38,.38]){
    const top=z>0?.377:.471;
    b(x,(top-.50)/2,z,.062,top+.50,.064,edge,0);
   }
   for(let i=0;i<5;i++)b(-.368+i*.184,-.021,.12,.181,.053,.45,i%2?wood:ash,0);
   for(const z of [-.083,.318])b(0,-.10975,z,.90,.1345,.057,wood,0);
   b(0,-.346,-.365,.87,.104,.065,edge,0);
   b(0,.449,-.391,.966,.058,.071,edge,0);b(0,.353,.391,.966,.05,.045,edge,0);
   canopy(.371,.496,6);
   b(-.237,.037,.15,.255,.065,.21,edge,0);
   b(-.28,.083,.15,.12,.034,.1,ink,0);
   b(.237,.037,.15,.304,.066,.23,wood,0);
   break;
  case "striped-awning":
   b(0,.446,-.456,.986,.075,.065,edge,0);b(0,.237,.445,.97,.055,.052,edge,0);
   for(const x of [-.456,.456]){
    b(x,-.13,.409,.052,.74,.061,wood,0);b(x,-.183,-.441,.06,.634,.055,edge,0);
    b(x,.309,-.073,.043,.043,.849,wood,0);
   }
   canopy(.275,.487,6);
   break;
  case "market-umbrella":{
   b(0,-.449,0,.279,.102,.275,edge,0);b(0,-.012,0,.051,.869,.05,wood,0);
   b(0,.42,0,.085,.13,.08,edge,0);
   const p=(r:number,y:number,i:number):XYZ=>[r*Math.cos(i*Math.PI/4),y,r*Math.sin(i*Math.PI/4)];
   for(let i=0;i<8;i++){
    const k=i%2?cloth:cream;
    q(p(.487,.32,i+1),p(.487,.32,i),p(.05,.484,i),p(.05,.484,i+1),k,0);
    q(p(.05,.474,i+1),p(.05,.474,i),p(.487,.31,i),p(.487,.31,i+1),k,0);
    q(p(.489,.256,i+1),p(.489,.256,i),p(.489,.32,i),p(.489,.32,i+1),k,0);
    q(p(.478,.32,i+1),p(.478,.32,i),p(.478,.256,i),p(.478,.256,i+1),k,0);
   }
   break;
  }
  case "stacked-goods":
   crate(-.03,-.26,-.058,1);crate(recipe.variant?-.123:.133,.14,.068,.66);
   b(recipe.variant?-.123:.133,.318,.068,.47,.063,.45,ash,0);
   b(recipe.variant?-.123:.133,.386,.068,.14,.072,.105,ink,0);
   break;
  case "woven-basket":{
   // One closed concave woven shell. The old uncapped lower rings and
   // floating rectangular insert exposed gaps under the foot and inside.
   const rings=[[-.50,.235],[-.44,.282],[-.32,.35],[-.19,.40],[-.08,.46],[-.033,.468],[.018,.465],[.014,.416],[-.108,.392],[-.37,.25]] as const;
   const sides=10,p=(j:number,i:number):XYZ=>[rings[j][1]*Math.cos((i%sides)*Math.PI/5),rings[j][0],rings[j][1]*Math.sin((i%sides)*Math.PI/5)];
   for(let j=0;j<rings.length-1;j++)for(let i=0;i<sides;i++)q(p(j,i+1),p(j,i),p(j+1,i),p(j+1,i+1),
    j>=4&&j<=6?rope:(i+j)%3?wicker:wood,0);
   for(let i=0;i<sides;i++){
    const low:XYZ=[0,rings[0][0],0],high:XYZ=[0,rings.at(-1)![0],0];
    q(low,low,p(0,i),p(0,i+1),rope,0);
    q(high,high,p(rings.length-1,i+1),p(rings.length-1,i),wood,0);
   }
   // A closed continuous arched grip with both capped ends embedded in
   // the thick rim, not seven independent blocks with exposed joints.
   const centres:readonly XYZ[]=[[-.438,-.055,0],[-.39,.11,0],[-.28,.29,0],[-.145,.40,0],[-.055,.438,0],[.055,.438,0],[.145,.40,0],[.28,.29,0],[.39,.11,0],[.438,-.055,0]];
   const sections=centres.map(([x,y,z],i)=>{
    const a=centres[Math.max(0,i-1)],c=centres[Math.min(centres.length-1,i+1)];
    const dx=c[0]-a[0],dy=c[1]-a[1],len=Math.hypot(dx,dy),nx=-dy/len*.022,ny=dx/len*.022;
    return [[x+nx,y+ny,z-.029],[x+nx,y+ny,z+.029],[x-nx,y-ny,z+.029],[x-nx,y-ny,z-.029]] as const;
   });
   for(let j=0;j<sections.length-1;j++)for(let i=0;i<4;i++)q(sections[j][i],sections[j][(i+1)%4],sections[j+1][(i+1)%4],sections[j+1][i],i===0?ash:rope,0);
   const first=sections[0],last=sections.at(-1)!;
   q(first[3],first[2],first[1],first[0],rope,0);q(last[0],last[1],last[2],last[3],rope,0);
   break;
  }
  case "street-sign":
   b(-.305,-.10,0,.119,.80,.117,edge,0);b(-.305,-.45,0,.24,.10,.322,wood,0);
   b(-.305,.343,0,.159,.082,.146,ash,0);b(.035,.369,0,.76,.059,.069,wood,0);
   for(const x of [.014,.301])b(x,.267,.023,.031,.152,.035,iron,1);
   b(.16,.068,.063,.47,.29,.064,ink,0);
   for(const y of [-.084,.22])b(.16,y,.065,.5,.031,.079,ash,0);
   for(const x of [-.08,.4])b(x,.069,.061,.029,.30,.079,edge,0);
   q([.156,.006,.104],[.25,.071,.104],[.156,.145,.104],[.06,.071,.104],cream,0);
   break;
  case "street-bench":
   for(const x of [-.334,.334]){
    b(x,-.29,.235,.099,.42,.108,edge,0);b(x,-.038,-.349,.105,.924,.11,edge,0);
    b(x,-.23,-.043,.103,.138,.61,wood,0);
   }
   for(const z of [-.239,-.073,.093,.259,.422])b(0,.005,z,.984,.083,.15,z>0?ash:wood,0);
   for(const y of [.165,.287,.409])b(0,y,-.352,.984,.095,.077,wood,0);
   b(0,-.296,-.291,.73,.066,.07,edge,0);
   break;
 }
}
