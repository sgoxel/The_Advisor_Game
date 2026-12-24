export type WorldPropTheme="home"|"street"|"market"|"forest"|"cave-natural"|"mine-worked"|"poi-ruin"|"poi-shrine";
type AnchorUse="inside-edge"|"frontage"|"stall"|"ground"|"work-edge"|"site-edge";
type OneOf=readonly [string,string,...string[]];
const THEMES={
 home:{use:"inside-edge",kinds:["table","chair","storage-chest","ceramic-plate","painted-jar","hearth-basket"]},
 street:{use:"frontage",kinds:["street-bench","barrel","signpost","basket","bollard","delivery-crate"]},
 market:{use:"stall",kinds:["merchant-table","cloth-awning","market-umbrella","goods-crate","produce-basket","trade-sign","fish-rack"]},
 forest:{use:"ground",kinds:["fallen-branch","moss-rock","ground-fern","fallen-log","leaf-pile","trail-marker"]},
 "cave-natural":{use:"ground",kinds:["stone-cluster","small-stalagmite","gravel-fan","limestone-ridge","loose-boulder"]},
 "mine-worked":{use:"work-edge",kinds:["handcart","tool-rack","hammer","ore-crate","wood-support-offcut","debris-pile"]},
 "poi-ruin":{use:"site-edge",kinds:["plinth-fragment","fallen-masonry","broken-column","rubble-pile","carved-block"]},
 "poi-shrine":{use:"site-edge",kinds:["inscribed-stone","ceremonial-vessel","offering-bowl","carved-plinth","shrine-lantern"]},
} as const satisfies Record<WorldPropTheme,{use:AnchorUse;kinds:OneOf}>;
export type WorldPropKind=typeof THEMES[WorldPropTheme]["kinds"][number];
type Rect=Readonly<{x0:number;z0:number;x1:number;z1:number}>;
type Offset=readonly[number,number];
export type WorldPropAnchor=Readonly<{
 key:string; theme:WorldPropTheme; use:AnchorUse; x:number; z:number; heading:number; priority:number;
 /** Author-defined slot jitter in anchor-local metres, not render coordinates.
  * Candidate offsets may be tried only within this owner-provided anchor. */
 alternatives:readonly Offset[];
 allowed?:readonly WorldPropKind[];
}>;
export type WorldPropRecipe=Readonly<{
 width:number;depth:number;slopeMax:number;variants:number;
}>;
export type WorldPropPlacement=Readonly<{
 id:string; anchorKey:string; theme:WorldPropTheme; kind:WorldPropKind; variant:number;
 x:number;y:number;z:number;yaw:number; bounds:Rect;
}>;
type Ground=Readonly<{y:number;slope:number;wet:boolean}>;
const ALL_ANCHORS=512, NEAR_LIMIT=180, CELL_M=3,CLEAR=.08;
export const worldPropLimits={candidates:ALL_ANCHORS,near:NEAR_LIMIT} as const;
export const worldPropThemeKinds=(theme:WorldPropTheme):readonly WorldPropKind[]=>THEMES[theme].kinds;
function hash(seed:string,...values:readonly string[]){
 let h=2166136261;
 const data=JSON.stringify([seed,...values]);
 for(let i=0;i<data.length;i++)h=Math.imul(h^data.charCodeAt(i),16777619);
 h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);
 return (h^h>>>16)>>>0;
}
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
const hit=(a:Rect,b:Rect)=>a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0;
const goodRect=(q:Rect)=>[q.x0,q.x1,q.z0,q.z1].every(Number.isFinite)&&q.x1>q.x0&&q.z1>q.z0;
const inside=(inner:Rect,outer:Rect)=>inner.x0>=outer.x0&&inner.x1<=outer.x1&&inner.z0>=outer.z0&&inner.z1<=outer.z1;
const poseGood=(a:WorldPropAnchor)=>[a.x,a.z,a.heading,a.priority].every(Number.isFinite)&&!!a.key&&
 Object.hasOwn(THEMES,a.theme)&&THEMES[a.theme].use===a.use;
const recipeGood=(r:WorldPropRecipe|undefined):r is WorldPropRecipe=>!!r&&[r.width,r.depth,r.slopeMax].every(Number.isFinite)&&
 r.width>.04&&r.width<=5&&r.depth>.04&&r.depth<=5&&r.slopeMax>=0&&r.slopeMax<=1&&Number.isSafeInteger(r.variants)&&r.variants>=1&&r.variants<=8;
function keys(rect:Rect){
 const out:string[]=[];
 for(let z=Math.floor(rect.z0/CELL_M);z<=Math.floor(rect.z1/CELL_M);z++)
   for(let x=Math.floor(rect.x0/CELL_M);x<=Math.floor(rect.x1/CELL_M);x++)out.push(x+"/"+z);
 return out;
}
/** Generate once at the authoritative owner, independent of camera, GPU or
 * neighbor worker order. Repeating this owner request yields the same IDs.
 * Exclusions are supplied by existing gameplay owners, not inferred from art.
 * This planner returns data only, no physical bodies/streams or render nodes. */
export function planWorldPropOwner(input:Readonly<{
 seed:string; owner:string; ownerBounds:Rect; anchors:readonly WorldPropAnchor[];
 exclusions:readonly Rect[]; recipes:Readonly<Partial<Record<WorldPropKind,WorldPropRecipe>>>;
 ground(x:number,z:number):Ground|undefined; limit?:number;
}>):readonly WorldPropPlacement[]{
 if(!input.seed||!input.owner||!goodRect(input.ownerBounds)||input.anchors.length>ALL_ANCHORS||
    input.exclusions.length>ALL_ANCHORS||!input.exclusions.every(goodRect))return [];
 const limit=Math.max(0,Math.min(NEAR_LIMIT,Math.floor(input.limit??NEAR_LIMIT)));
 if(!Number.isFinite(limit)||!limit)return [];
 const dupe=new Set<string>(),seen=new Set<string>();
 for(const a of input.anchors){if(seen.has(a.key))dupe.add(a.key);else seen.add(a.key);}
 const anchors=input.anchors.filter(a=>poseGood(a)&&!dupe.has(a.key)).sort((a,b)=>b.priority-a.priority||order(a.key,b.key));
 const grid=new Map<string,Rect[]>(),out:WorldPropPlacement[]=[];
 for(const a of anchors){
  if(out.length>=limit)break;
  const themed=THEMES[a.theme].kinds,available=themed.filter(k=>(!a.allowed||a.allowed.includes(k))&&recipeGood(input.recipes[k]));
  if(!available.length)continue;
  const selected=available[hash(input.seed,input.owner,a.key,"kind")%available.length];
  const recipe=input.recipes[selected]!;
  const variant=hash(input.seed,input.owner,a.key,"variant",selected)%recipe.variants;
  // Preserve building/stall alignment. Only natural ground props can yaw freely.
  const yaw=a.heading+(a.use==="ground"?(hash(input.seed,input.owner,a.key,"yaw")/4294967296)*2*Math.PI:0);
  const c=Math.cos(yaw),s=Math.sin(yaw),ac=Math.abs(c),as=Math.abs(s);
  const hx=(recipe.width*ac+recipe.depth*as)/2+CLEAR,hz=(recipe.width*as+recipe.depth*ac)/2+CLEAR;
  // Scan at most four owner-authored points. Refuse arbitrary scatter in paths.
  for(const [along,inward] of a.alternatives.slice(0,4)){
   if(!Number.isFinite(along)||!Number.isFinite(inward)||Math.hypot(along,inward)>3)continue;
   const co=Math.cos(a.heading),si=Math.sin(a.heading),x=a.x+co*along-si*inward,z=a.z+si*along+co*inward;
   const bounds={x0:x-hx,z0:z-hz,x1:x+hx,z1:z+hz};
   if(!inside(bounds,input.ownerBounds)||input.exclusions.some(r=>hit(bounds,r)))continue;
   const cells=keys(bounds);
   if(cells.some(k=>grid.get(k)?.some(r=>hit(bounds,r))))continue;
   const points=[[x,z],[bounds.x0,bounds.z0],[bounds.x0,bounds.z1],[bounds.x1,bounds.z0],[bounds.x1,bounds.z1]] as const;
   const ground=points.map(([a,b])=>input.ground(a,b));
   if(ground.some(g=>!g||!Number.isFinite(g.y)||!Number.isFinite(g.slope)||g.slope<0||g.slope>recipe.slopeMax||g.wet))continue;
   const y=ground[0]!.y,delta=Math.max(...ground.map(g=>Math.abs(g!.y-y)));
   if(delta>Math.max(.035,Math.min(recipe.width,recipe.depth)*recipe.slopeMax*.65))continue;
   for(const k of cells){const old=grid.get(k);if(old)old.push(bounds);else grid.set(k,[bounds]);}
   out.push({id:JSON.stringify([input.seed,input.owner,"theme-prop-v1",a.key]),anchorKey:a.key,theme:a.theme,kind:selected,variant,x,y,z,yaw,bounds});
   break;
  }
 }
 return out;
}
