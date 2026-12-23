// World dressing recipes: deterministic geometry and placement metadata only.
// Sizes are full dimensions. Mesh origin is at half height above the floor.
// UV slots use the common wood / metal / matte-grain albedo and normal atlas.
import {MOSS_GRADE_RACK,mossGradeRackBottom,mineGradeBottom,SHALLOW_ORE_TUB} from "./mine-grade-rack.ts";
import {CART_WHEEL,compactMineCartVertex,compactMineCartMetreVertex,compactMineCartChocks,MOSS_CHOCKED_CART} from "./mine-chocked-handcart.ts";
type Vec=readonly [number,number,number];
type Colour=readonly [number,number,number];
type AtlasSlot=0|1|2;
export type MedievalWorldPropBuilder=Readonly<{
  box(cx:number,cy:number,cz:number,w:number,h:number,d:number,tint:Colour,slot?:AtlasSlot):void;
  quad(a:Vec,b:Vec,c:Vec,d:Vec,tint:Colour,slot?:AtlasSlot):void;
}>;
type Theme="forest"|"cave-natural"|"mine-worked";
type Anchor="ground-off-route"|"trail-verge"|"work-face-side";
type Recipe=Readonly<{
  theme:Theme; anchor:Anchor; footprintM:readonly [width:number,depth:number]; heightM:number;
  // Extra clearance beyond the footprint, not a radius from its centre.
  minPathBufferM:number; maxSlopeDeg:number; weight:number; variants:2|3;
}>;

export const MEDIEVAL_WORLD_PROP_RECIPES={
  "fallen-branch":   {theme:"forest",anchor:"ground-off-route",footprintM:[1.45,.8],heightM:.26,minPathBufferM:.3,maxSlopeDeg:15,weight:5,variants:3},
  "rotting-stump":   {theme:"forest",anchor:"ground-off-route",footprintM:[.67,.64],heightM:.43,minPathBufferM:.4,maxSlopeDeg:16,weight:4,variants:2},
  "forest-fern":     {theme:"forest",anchor:"ground-off-route",footprintM:[.68,.62],heightM:.35,minPathBufferM:.18,maxSlopeDeg:22,weight:6,variants:3},
  "forest-cairn":    {theme:"forest",anchor:"trail-verge",footprintM:[.55,.43],heightM:.49,minPathBufferM:.4,maxSlopeDeg:12,weight:1,variants:2},
  "trail-marker":    {theme:"forest",anchor:"trail-verge",footprintM:[.4,.28],heightM:.92,minPathBufferM:.46,maxSlopeDeg:10,weight:1,variants:2},
  "cave-scree":      {theme:"cave-natural",anchor:"ground-off-route",footprintM:[.97,.74],heightM:.27,minPathBufferM:.3,maxSlopeDeg:17,weight:5,variants:3},
  "cave-split-rock": {theme:"cave-natural",anchor:"ground-off-route",footprintM:[.91,.66],heightM:.61,minPathBufferM:.48,maxSlopeDeg:12,weight:3,variants:3},
  "cave-flowstone":  {theme:"cave-natural",anchor:"ground-off-route",footprintM:[.88,.69],heightM:.24,minPathBufferM:.38,maxSlopeDeg:15,weight:2,variants:2},
  "cave-stalagmite": {theme:"cave-natural",anchor:"ground-off-route",footprintM:[.78,.68],heightM:.87,minPathBufferM:.6,maxSlopeDeg:10,weight:2,variants:2},
  "cave-nodule":     {theme:"cave-natural",anchor:"ground-off-route",footprintM:[.51,.46],heightM:.29,minPathBufferM:.32,maxSlopeDeg:13,weight:1,variants:2},
  "mine-handcart":   {theme:"mine-worked",anchor:"work-face-side",footprintM:[.91,1.35],heightM:.71,minPathBufferM:.65,maxSlopeDeg:4,weight:1,variants:2},
  "mine-tool-rack":  {theme:"mine-worked",anchor:"work-face-side",footprintM:[.86,.38],heightM:1.08,minPathBufferM:.55,maxSlopeDeg:5,weight:1,variants:2},
  // Special certified fixed-grade placement only; never a generic slope recipe.
  "mine-handcart-grade18": {theme:"mine-worked",anchor:"work-face-side",footprintM:[MOSS_CHOCKED_CART.widthM,MOSS_CHOCKED_CART.depthM],
    heightM:MOSS_CHOCKED_CART.heightM,minPathBufferM:.65,maxSlopeDeg:4,weight:1,variants:2},
  "mine-tool-rack-grade18": {theme:"mine-worked",anchor:"work-face-side",footprintM:[MOSS_GRADE_RACK.widthM,MOSS_GRADE_RACK.depthM],
    heightM:MOSS_GRADE_RACK.heightM,minPathBufferM:.55,maxSlopeDeg:5,weight:1,variants:2},
  "mine-sample-tub-grade18": {theme:"mine-worked",anchor:"work-face-side",footprintM:[SHALLOW_ORE_TUB.widthM,SHALLOW_ORE_TUB.depthM],
    heightM:SHALLOW_ORE_TUB.heightM,minPathBufferM:.34,maxSlopeDeg:5,weight:1,variants:2},
  "mine-ore-crate":  {theme:"mine-worked",anchor:"work-face-side",footprintM:[.69,.53],heightM:.41,minPathBufferM:.4,maxSlopeDeg:6,weight:4,variants:2},
  "mine-workbench":  {theme:"mine-worked",anchor:"work-face-side",footprintM:[1.02,.55],heightM:.79,minPathBufferM:.57,maxSlopeDeg:5,weight:1,variants:2},
  "mine-tailings":   {theme:"mine-worked",anchor:"work-face-side",footprintM:[.84,.63],heightM:.25,minPathBufferM:.34,maxSlopeDeg:12,weight:4,variants:3},
} as const satisfies Readonly<Record<string,Recipe>>;
export type MedievalWorldPropKind=keyof typeof MEDIEVAL_WORLD_PROP_RECIPES;

/** Visual size of an installed art variant. Ground admission, canonical
 * foot receipts and routing still use only the authored placement recipe.
 * Both rendered mesh scale and art-centre offset must use this height. */
export function medievalWorldPropRenderHeightM(kind:MedievalWorldPropKind,variant:number):number{
  return kind==="forest-fern"&&variant===2 ? .52 : MEDIEVAL_WORLD_PROP_RECIPES[kind].heightM;
}
export function medievalWorldPropRenderCenterY(footYM:number,kind:MedievalWorldPropKind,variant:number):number{
  return footYM+medievalWorldPropRenderHeightM(kind,variant)*.5;
}

export function medievalWorldPropVariant(seed:string,ownerKey:string,slot:string|number,kind:MedievalWorldPropKind):number{
  const key=JSON.stringify([seed,ownerKey,slot,kind]);
  let h=2166136261;
  for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
  return (h>>>0)%MEDIEVAL_WORLD_PROP_RECIPES[kind].variants;
}

const OAK:Colour=[137,93,56], BARK:Colour=[88,64,46], DARKWOOD:Colour=[107,75,54],
  ENDGRAIN:Colour=[175,136,86], IRON:Colour=[76,81,77], PITTED:Colour=[95,95,83],
  ROCK:Colour=[122,117,106], WARMROCK:Colour=[126,106,86], LIME:Colour=[149,137,112],
  SHALE:Colour=[95,98,95], MOSS:Colour=[97,111,68], LEAF:Colour=[74,107,64];

// Keep engine-free helpers and short polygon strips for reuse by either renderer.
const add=(a:Vec,b:Vec):Vec=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale=(a:Vec,k:number):Vec=>[a[0]*k,a[1]*k,a[2]*k];
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Vec):Vec=>scale(a,1/Math.hypot(...a));
const tri=(b:MedievalWorldPropBuilder,a:Vec,c:Vec,d:Vec,k:Colour,t:AtlasSlot)=>b.quad(a,c,d,d,k,t);

type WoodWeathering=Readonly<{
  bark?:(sector:number)=>Colour;splitTip?:readonly number[];tipDepth?:number;
  endgrain?:(sector:number)=>Colour;buriedBase?:true;
}>;
function tube(b:MedievalWorldPropBuilder,a:Vec,c:Vec,r0:number,r1:number,sides:number,tint:Colour,cap:Colour,slot:AtlasSlot,weather?:WoodWeathering){
  const axis=norm(add(c,scale(a,-1))),u=norm(cross(Math.abs(axis[1])>.75?[1,0,0]:[0,1,0],axis)),v=cross(axis,u);
  function at(p:Vec,r:number,i:number){
    const angle=i*2*Math.PI/sides;
    return add(p,add(scale(u,r*Math.cos(angle)),scale(v,r*Math.sin(angle))));
  }
  const end=(i:number):Vec=>weather?.splitTip?add(at(c,r1,i),[0,weather.splitTip[i],0]):at(c,r1,i);
  const heart=weather?.tipDepth?add(c,[0,-weather.tipDepth,0]):c;
  for(let i=0;i<sides;i++){
    const n=(i+1)%sides,p=at(a,r0,i),q=at(a,r0,n),top=end(i),topNext=end(n);
    b.quad(p,q,topNext,top,weather?.bark?.(i)??tint,slot);
    if(!weather?.buriedBase)tri(b,q,p,a,cap,slot);
    tri(b,top,topNext,heart,weather?.endgrain?.(i)??cap,slot);
  }
}

// Rotated elliptical sections with chipped silhouettes, no zero-radius rings.
function rock(b:MedievalWorldPropBuilder,x:number,y:number,z:number,rx:number,rz:number,h:number,j:number,k:Colour){
  const n=6,angle=.19+j*.41;
  function at(i:number,row:number):Vec{
    const a=angle+i*2*Math.PI/n,off=(i*13+j*7)%5, taper=row===0?.93:row===1?1:.41;
    return [x+rx*(Math.cos(a)*taper*(.80+.036*off)+(row===2?.16:0)),
      y+h*(row===0?0:row===1?.30+.05*off:.78+.05*off),
      z+rz*(Math.sin(a)*taper*(.84+.031*off)-(row===2?.14:0))];
  }
  const roof:Vec=[x+rx*.15,y+h,z-rz*.13],bottom:Vec=[x,y,z];
  for(let i=0;i<n;i++){
    const q=(i+1)%n,color=(i+j)%4===0?SHALE:k;
    // Angles increase towards +Z: this winding is outward and the crown up.
    b.quad(at(q,0),at(i,0),at(i,1),at(q,1),color,2);
    b.quad(at(q,1),at(i,1),at(i,2),at(q,2),color,2);
    tri(b,at(q,2),at(i,2),roof,k,2);tri(b,at(i,0),at(q,0),bottom,k,2);
  }
}
function frond(b:MedievalWorldPropBuilder,a:number,h:number,r:number,tint:Colour){
  const along=(d:number,y:number,w:number):Vec=>[Math.cos(a)*d+Math.sin(a)*w,y,Math.sin(a)*d-Math.cos(a)*w];
  const root:Vec=[0,-.5,0],rib=along(r*.57,-.5+h*.78,0),tip=along(r,-.5+h,0),
    left=along(r*.54,-.5+h*.68,-.072),right=along(r*.54,-.5+h*.68,.072);
  for(const [p,q,s,k] of [[root,left,rib,tint],[rib,left,tip,tint],[root,rib,right,MOSS],[right,rib,tip,MOSS]] as const){
    tri(b,p,q,s,k,0);tri(b,s,q,p,k,0);
  }
}
/** Variant 2 grows true pinnae instead of six solid kites. Ground root and
 * nominal envelope are unchanged; wide upper pairs leave daylight between
 * them and four orthogonal stem directions break up the grass silhouette. */
function compoundFern(b:MedievalWorldPropBuilder){
  const shaft:Colour=[144,160,85],blade:Colour=[130,153,72],
    bladeLight:Colour=[145,165,81],bladeBack:Colour=[108,131,65];
  const panel=(p:Vec,q:Vec,s:Vec,t:Colour,back:Colour)=>{tri(b,p,q,s,t,0);tri(b,s,q,p,back,0);};
  for(const [i,reach,rise] of [[0,1,.94],[1,.94,1],[2,.96,.91],[3,.91,.97]] as const){
    const phase=.56+i*Math.PI/2,c=Math.cos(phase),s=Math.sin(phase);
    const point=(d:number,y:number,w:number):Vec=>[c*d*reach+s*w,-.5+(y+.5)*rise,s*d*reach-c*w];
    const spine=(t:number,w=0)=>point(.113+.218*t,.047+.349*t,w);
    const band=(a:Vec,p:Vec,q:Vec,r:Vec)=>{panel(a,p,q,shaft,bladeBack);panel(q,r,a,shaft,bladeBack);};
    const root:Vec=[0,-.5,0];
    band(root,point(.025,-.46,.014),spine(0,.014),spine(0,-.014));
    band(spine(0,-.014),spine(0,.014),spine(1,.007),spine(1,-.007));
    for(const [t,width,sweep,lift] of [[.213,.123,.056,.029],[.548,.162,.052,.030],[.835,.119,.042,.021]] as const){
      for(const side of [-1,1] as const){
        const p=spine(t-.103),q=spine(t+.098),
          tip=point(.113+.218*t+sweep,.047+.349*t+lift+side*.006,side*width);
        panel(p,side>0?tip:q,side>0?q:tip,bladeLight,bladeBack);
      }
    }
    const shoulder=spine(.93),tip=point(.397,.46,0);
    panel(shoulder,point(.351,.423,-.033),tip,bladeLight,bladeBack);
    panel(shoulder,tip,point(.351,.426,.037),blade,bladeBack);
  }
}
const LICHEN:Colour=[126,139,80], WET_MOSS:Colour=[88,109,64], LIGHT_SPLIT:Colour=[205,161,106],
  HONEY_WOOD:Colour=[192,126,73], BARE_BARK:Colour=[149,103,66], FRESH_SHARD:Colour=[225,173,107],
  ROTTEN_CORE:Colour=[115,81,53], SHELF_CAP:Colour=[206,139,70], SHELF_PALE:Colour=[232,187,116],
  SHELF_GILLS:Colour=[175,131,80], SHELF_RIM:Colour=[135,77,48];

// 9 + 6 tris, replacing only the three inner root caps. Backs extend inside
// the trunk; all visible shelf faces, including their undersides, are covered.
function stumpShelf(b:MedievalWorldPropBuilder,side:1|-1,y:number,z:number,tapered:boolean){
  // Sink the backs further into the narrower shoulder than the old low shelves.
  const near=side===1?.097:-.198,far=side===1?.302:-.371;
  const outline=tapered?
    [[near,-.128],[far-.018*side,-.097],[far,.075],[near,.122]]:
    [[near,-.093],[far,.004],[near,.104]];
  const top=outline.map(([x,d],i):Vec=>[x,y+(i===0?0:.047)-(i===2?.013:0),z+d]);
  const bottom=outline.map(([x,d],i):Vec=>[x,y-(tapered&&i===0?0:.024),z+d]);
  const face=(a:Vec,c:Vec,d:Vec,k:Colour)=>side===1?tri(b,a,c,d,k,0):tri(b,a,d,c,k,0);
  for(let i=1;i+1<outline.length;i++){
    face(top[0],top[i+1],top[i],i===1?SHELF_PALE:SHELF_CAP);
    face(bottom[0],bottom[i],bottom[i+1],SHELF_GILLS);
  }
  for(let i=0;i+1<outline.length;i++){
    const a=bottom[i],c=top[i],d=top[i+1],e=bottom[i+1];
    if(tapered&&i===0)face(a,d,e,SHELF_RIM);
    else if(side===1)b.quad(a,c,d,e,SHELF_RIM,0);
    else b.quad(a,e,d,c,SHELF_RIM,0);
  }
}
function forest(b:MedievalWorldPropBuilder,kind:MedievalWorldPropKind,v:number){
  switch(kind){
    case "fallen-branch": {
      const s=v===1?-1:1,y=-.314+.001*v;
      if(v===2){
        // The same trunk retains the exact lowest vertex; reshape its two
        // forks into separated, raised broken ends without widening the reserve.
        tube(b,[-.414,y,-.099],[.42-.016*v,-.265,.16],.185,.053,7,BARK,LIGHT_SPLIT,0,
          {bark:i=>i===1?LICHEN:i===2?HONEY_WOOD:i===3?BARE_BARK:BARK});
        tube(b,[-.153,-.269,-.035],[.207,.05,-.372],.078,.026,5,DARKWOOD,LIGHT_SPLIT,0);
        // Give the exposed fork a wider, raised warm splinter above ground cover.
        tube(b,[.061,-.235,.068],[.307,.331,.298],.070,.069,5,BARE_BARK,FRESH_SHARD,0,
          {splitTip:[0,-.008,-.020,-.059,-.030],tipDepth:.025,bark:i=>i===1||i===2?HONEY_WOOD:BARE_BARK});
        break;
      }
      tube(b,[-.414,y,-.099*s],[.42-.016*v,-.265,.16*s],.185,.053,7,BARK,ENDGRAIN,0);
      tube(b,[-.08,-.283,.003*s],[.106,-.018,-.394*s],.075,.022,5,DARKWOOD,ENDGRAIN,0);
      tube(b,[.135,-.268,.068*s],[.342,.03,.354*s],.059,.015,5,BARK,ENDGRAIN,0);
      break;
    }
    case "rotting-stump": {
      const rotten=v===1;
      tube(b,[-.048,-.5,.015],[-.048,.408-v*.075,.015],.289,.202,8,BARK,ENDGRAIN,0,
        rotten?{splitTip:[0,-.018,-.113,-.135,-.047,-.008,-.061,-.155],tipDepth:.15,
          bark:i=>i===2?WET_MOSS:i===6?LICHEN:i===3||i===7?BARE_BARK:BARK,endgrain:i=>i%3===0?ROTTEN_CORE:LIGHT_SPLIT}:undefined);
      for(let i=0;i<3;i++){
        const a=(i+v*.37)*2*Math.PI/3;
        // Inner cap sits entirely inside the enclosing trunk.
        tube(b,[-.04,-.36,.01],[Math.cos(a)*.4,-.454,Math.sin(a)*.38],.096,.035,5,DARKWOOD,ENDGRAIN,0,
          rotten?{buriedBase:true}:undefined);
      }
      if(rotten){stumpShelf(b,1,.245,.087,true);stumpShelf(b,-1,.205,-.035,false);}
      break;
    }
    case "forest-fern":
      if(v===2){compoundFern(b);break;}
      for(let i=0;i<6;i++)frond(b,i*2*Math.PI/6+v*.28,.62+((i+v)%3)*.17,.365+((i*3+v)%4)*.031,LEAF);
      break;
    case "forest-cairn":
      rock(b,0,-.5,0,.42,.373,.3,v,SHALE);
      rock(b,-.032,-.253,.025,.33,.25,.27,v+3,ROCK);
      rock(b,.055,-.024,-.026,.257,.197,.25,v+1,MOSS);
      rock(b,.015,.186,.014,.174,.145,.303,v+2,ROCK);
      break;
    case "trail-marker":
      b.box(0,-.018,0,.155,.964,.18,DARKWOOD,0);
      b.box(0,.274,.069,.68,.18,.085,ENDGRAIN,0);
      for(const x of [-.24,.24])b.box(x,.267,.119,.037,.029,.017,IRON,1);
      b.box(v===0?.124:-.124,.269,.129,.113,.028,.011,ROCK,2);
      rock(b,-.226,-.5,.06,.197,.249,.119,v,SHALE);
      break;
  }
}
function cave(b:MedievalWorldPropBuilder,kind:MedievalWorldPropKind,v:number){
  switch(kind){
    case "cave-scree":
      rock(b,-.232,-.5,-.152,.183,.229,.32,v,SHALE);
      rock(b,.104,-.5,-.102,.229,.239,.59,v+2,ROCK);
      rock(b,.222,-.5,.232,.17,.165,.24,v+3,WARMROCK);
      rock(b,-.112,-.5,.21,.163,.16,.30,v+4,LIME);
      break;
    case "cave-split-rock":
      rock(b,-.163,-.5,-.015,.282,.42,.91,v,SHALE);
      rock(b,.177,-.5,.025,.262,.299,.72-v*.095,v+2,ROCK);
      break;
    case "cave-flowstone":
      rock(b,-.069,-.5,.095,.438,.365,.48,v,ROCK);
      rock(b,.015,-.15,.039,.355,.283,.37,v+1,LIME);
      rock(b,.104,.129,-.02,.274,.204,.31,v+3,LIME);
      break;
    case "cave-stalagmite":
      tube(b,[.071,-.5,.019],[.071,-.173,.019],.218,.151,7,ROCK,LIME,2);
      tube(b,[.071,-.173,.019],[.013,.472,v===0?.066:-.082],.154,.02,7,LIME,ROCK,2);
      tube(b,[-.258,-.479,.094],[-.192,.031,.111],.128,.021,5,ROCK,LIME,2);
      tube(b,[.218,-.479,-.209],[.191,-.055,-.164],.122,.011,5,LIME,LIME,2);
      break;
    case "cave-nodule":
      rock(b,-.127,-.5,.043,.338,.346,.68,v,SHALE);
      rock(b,.142,-.16,-.03,.226,.223,.643,v+1,v?WARMROCK:LIME);
      break;
  }
}
function legs(b:MedievalWorldPropBuilder,y:number,h:number){
  for(const x of [-.38,.38])for(const z of [-.31,.31])b.box(x,y,z,.103,h,.09,DARKWOOD,0);
}
function toolRack(b:MedievalWorldPropBuilder,v:number,plank:Colour,graded:boolean){
  const top=.424,cap=-.34;
  for(const s of [-1,1])b.box(s*.405,graded?(top+cap)/2:-.038,.201,.119,graded?top-cap:.924,.105,DARKWOOD,0);
  b.box(0,.169,.188,.865,.147,.083,plank,0);
  if(graded){
    // This bevel is the underside of the same small timber plinth, not
    // a platform in the terrain. Its top is horizontal and supports both uprights.
    const x=-.475,X=.475,z=-.14,Z=.34,y=mossGradeRackBottom(z),Y=mossGradeRackBottom(Z);
    b.quad([x,Y,Z],[X,Y,Z],[X,cap,Z],[x,cap,Z],DARKWOOD,0);
    b.quad([X,y,z],[x,y,z],[x,cap,z],[X,cap,z],DARKWOOD,0);
    b.quad([X,Y,Z],[X,y,z],[X,cap,z],[X,cap,Z],ENDGRAIN,0);
    b.quad([x,y,z],[x,Y,Z],[x,cap,Z],[x,cap,z],ENDGRAIN,0);
    b.quad([x,cap,Z],[X,cap,Z],[X,cap,z],[x,cap,z],plank,0);
    b.quad([x,y,z],[X,y,z],[X,Y,Z],[x,Y,Z],DARKWOOD,0);
  }else b.box(0,-.421,.128,.882,.139,.207,plank,0);
  tube(b,[-.22,-.305,.074],[-.234,.288,.072],.035,.031,5,OAK,ENDGRAIN,0);
  b.box(-.234,.267,.069,.255,.114,.104,IRON,1);
  tube(b,[.161,-.335,.069],[.264,.301,.067],.028,.026,5,OAK,ENDGRAIN,0);
  b.box(.264,.288,.069,.183,v===0?.075:.121,.086,PITTED,1);
}
function oreSampleTub(b:MedievalWorldPropBuilder,v:number){
  const r=SHALLOW_ORE_TUB,n=8;
  const at=(i:number,rad:number,h:number,base=false):Vec=>{
    const a=i*Math.PI*2/n,z=rad*Math.sin(a);
    return [rad*Math.cos(a),base?mineGradeBottom(r,z):h,z];
  };
  for(let i=0;i<n;i++){
    const j=i+1,k=i%2?DARKWOOD:OAK;
    const A=at(i,.31,0,true),B=at(j,.31,0,true);
    // Flat lip, hollow inside and an inclined integral underside.
    b.quad(B,A,at(i,.43,.24),at(j,.43,.24),k,0);
    b.quad(at(j,.43,.24),at(i,.43,.24),at(i,.451,.333),at(j,.451,.333),IRON,1);
    b.quad(at(j,.451,.333),at(i,.451,.333),at(i,.378,.333),at(j,.378,.333),ENDGRAIN,0);
    b.quad(at(i,.378,.333),at(j,.378,.333),at(j,.28,-.18),at(i,.28,-.18),DARKWOOD,0);
    tri(b,at(j,.28,-.18),at(i,.28,-.18),[0,-.18,0],DARKWOOD,0);
    tri(b,A,B,[0,mineGradeBottom(r,0),0],DARKWOOD,0);
  }
  rock(b,-.09,-.195,-.036,.145,.125,.35,v,v?LIME:SHALE);
  rock(b,.105,-.195,.044,.135,.15,.40,v+2,ROCK);
}
/** Compact-only hub facets keep the two chocks within the art cap.
 * The original freely placed handcart keeps its exact existing geometry. */
function oreHandcart(b:MedievalWorldPropBuilder,v:number,plank:Colour,hubSides:number){
  b.box(0,-.163,-.098,.73,.104,.62,DARKWOOD,0);
  for(const side of [-1,1]){
    b.box(side*.35,.047,-.095,.074,.339,.64,plank,0);
    b.box(0,.057,-.095+side*.299,.70,.315,.075,plank,0);
    b.box(side*.245,-.161,.034,.082,.076,.902,DARKWOOD,0);
    for(const z of CART_WHEEL.z){
      const outer=side*CART_WHEEL.outerX,inner=side*CART_WHEEL.innerX;
      tube(b,[inner,-.31,z],[outer,-.31,z],CART_WHEEL.radius,CART_WHEEL.radius,8,DARKWOOD,IRON,1);
      tube(b,[side*.474,-.31,z],[side*.496,-.31,z],.060,.060,hubSides,IRON,PITTED,1);
    }
  }
  if(v===1)rock(b,.02,-.11,-.08,.273,.204,.271,v,SHALE);
}

function chockedOreHandcart(b:MedievalWorldPropBuilder,v:number,plank:Colour){
  const quad:MedievalWorldPropBuilder["quad"]=(a,c,d,e,tint,slot)=>
    b.quad(compactMineCartVertex(a),compactMineCartVertex(c),compactMineCartVertex(d),compactMineCartVertex(e),tint,slot);
  const box:MedievalWorldPropBuilder["box"]=(cx,cy,cz,w,h,d,tint,slot)=>{
    const x=cx-w*.5,X=cx+w*.5,y=cy-h*.5,Y=cy+h*.5,z=cz-d*.5,Z=cz+d*.5;
    quad([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z],tint,slot);
    quad([X,y,z],[x,y,z],[x,Y,z],[X,Y,z],tint,slot);
    quad([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z],tint,slot);
    quad([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z],tint,slot);
    quad([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z],tint,slot);
    quad([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],tint,slot);
  };
  oreHandcart({quad,box},v,plank,5);
  for(const {left,right} of compactMineCartChocks()){
    const [a,c,d]=left.map(compactMineCartMetreVertex),[A,C,D]=right.map(compactMineCartMetreVertex);
    tri(b,a,c,d,ENDGRAIN,0);tri(b,A,D,C,ENDGRAIN,0);
    b.quad(a,A,C,c,DARKWOOD,0);
    b.quad(a,d,D,A,plank,0);
    b.quad(c,C,D,d,DARKWOOD,0);
  }
}

function mine(b:MedievalWorldPropBuilder,kind:MedievalWorldPropKind,v:number){
  const plank=v===0?OAK:DARKWOOD;
  switch(kind){
    case "mine-sample-tub-grade18":oreSampleTub(b,v);break;
    case "mine-handcart":oreHandcart(b,v,plank,6);break;
    case "mine-handcart-grade18":chockedOreHandcart(b,v,plank);break;
    case "mine-tool-rack":
    case "mine-tool-rack-grade18":
      toolRack(b,v,plank,kind===MOSS_GRADE_RACK.model);
      break;
    case "mine-ore-crate":
      b.box(0,-.422,0,.866,.156,.877,DARKWOOD,0);
      for(const s of [-1,1]){
        b.box(s*.423,-.026,0,.098,.64,.871,plank,0);
        b.box(0,-.026,s*.423,.866,.64,.098,plank,0);
        for(const x of [-.34,.34])b.box(x,-.12,s*.473,.084,.605,.039,DARKWOOD,0);
      }
      rock(b,-.146,-.366,.033,.245,.262,.819,v,SHALE);
      rock(b,.155,-.366,-.12,.217,.263,.678,v+2,ROCK);
      break;
    case "mine-workbench":
      legs(b,-.065,.87);
      for(let i=0;i<4;i++)b.box(-.357+.238*i,.422,0,.231,.156,.898,i%2?DARKWOOD:plank,0);
      b.box(0,-.152,0,.863,.106,.097,DARKWOOD,0);
      b.box(v===1?.235:-.235,.34,-.465,.172,.277,.064,IRON,1);
      break;
    case "mine-tailings":
      rock(b,-.221,-.5,-.056,.247,.379,.48,v,ROCK);
      rock(b,.102,-.5,-.014,.325,.287,.93,v+2,SHALE);
      rock(b,.245,-.5,.236,.185,.193,.51,v+3,v===1?LIME:WARMROCK);
      break;
  }
}

export function buildMedievalWorldProp(b:MedievalWorldPropBuilder,kind:MedievalWorldPropKind,variant:number):void{
  const recipe=MEDIEVAL_WORLD_PROP_RECIPES[kind],count=recipe.variants;
  const v=Number.isSafeInteger(variant)?((variant%count)+count)%count:0;
  if(recipe.theme==="forest")forest(b,kind,v);
  else if(recipe.theme==="cave-natural")cave(b,kind,v);
  else mine(b,kind,v);
}
