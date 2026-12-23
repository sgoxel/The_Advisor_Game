import type { FinalSurface } from "./final-surface.ts";
import type { Road } from "./geography.ts";
import type { CriticalSite } from "./sites.ts";
import { MEDIEVAL_POI_DRESSING_ART as ART, MEDIEVAL_POI_DRESSING_CONTEXT_KINDS as KINDS,
  medievalPoiDressingVariant, type MedievalPoiDressingKind } from "./medieval-poi-dressing-art.ts";
import { sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { lonLatToSource, SOURCE_PRESENTATION_POLE_DISTANCE, SOURCE_PRESENTATION_WIDTH, wrapSourceX } from "./planet.ts";
import { ROAD_SHOULDER_M, roadWidthM } from "./road-dimensions.ts";

type Point=readonly [x:number,z:number];
type Rect=Readonly<{x0:number;x1:number;z0:number;z1:number}>;
export type PoiDressingVolume=Rect&Readonly<{y0:number;y1:number}>;
type Season="spring"|"summer"|"autumn"|"winter";
type Theme="poi-ruin"|"poi-shrine";
type Recipe=typeof ART[MedievalPoiDressingKind];
type Surface=Pick<FinalSurface,"groundHeight"|"walkable"|"water"|"traversal"|"reservedUse">&Readonly<{slope:number}>;
type SiteRoad=Pick<Road,"code"|"networkKind"|"from"|"fromX"|"fromZ"|"toX"|"toZ"|"centerline">;

/** X/Z are site-local east/south physical metres; Y is absolute ground datum.
 * Capture these footprints from the existing emitted landmark and detail
 * geometry, plus any native route or other installed fixture envelope. */
export type PoiDressingKeepout=PoiDressingVolume&Readonly<{
  id:string;kind:"landmark"|"detail"|"route"|"fixture"
}>;
export type PoiDressingSupport=Readonly<{id:string;obstacleId:string;x:number;y:number;z:number;yaw:number}>&(
  Readonly<{kind:"existing-offering-surface";contact:Rect}> |
  Readonly<{kind:"existing-lantern-hook";clearBelowM:number}>
);
export type PoiDressingInput=Readonly<{
  seed:string;site:CriticalSite;accessRoad:SiteRoad;
  /** All installed obstacles and any extra walking lanes must be supplied.
   * No raised art is inferred from central landmarks or decorative names. */
  native:Readonly<{siteCode:string;complete:boolean;keepouts:readonly PoiDressingKeepout[];supports?:readonly PoiDressingSupport[]}>;
  readSurface(x:number,z:number):Surface|undefined;
  /** Only a world-authorized season may override visual variants. There is
   * deliberately no real-time clock, calendar, or per-render-frame choice. */
  season?:Season;limit?:number;
}>;
export type PoiDressingReceipt=Readonly<{
  id:string;owner:string;anchorKey:string;supportId:string;theme:Theme;
  model:MedievalPoiDressingKind;variant:0|1;season:Season|null;
  /** Canonical source x/z; y is absolute model-centre metres, not a foot. */
  x:number;y:number;z:number;yaw:number;anchorYM:number;boundsM:PoiDressingVolume;
}>;

const MAX_ZONE_M=16,MAX_KEEPOUTS=64,MAX_SUPPORTS=12,MAX_LANDMARKS=12,MAX_GROUND_TRIALS=32;
const DUNVALE_PILGRIM_RING="ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/9/SITE/1";
const CLEARANCE_M=.10, MAX_GROUND_DELTA_M=.034, EPS=.00001;
const SEASONS=["spring","summer","autumn","winter"] as const;
const KEEPOUTS=new Set<PoiDressingKeepout["kind"]>(["landmark","detail","route","fixture"]);
export const POI_DRESSING_OWNER_CAP={ruin:5,shrine:4} as const;
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
const finite=(...ns:number[])=>ns.every(Number.isFinite);
const within=(a:Rect,b:Rect)=>a.x0>=b.x0-EPS&&a.x1<=b.x1+EPS&&a.z0>=b.z0-EPS&&a.z1<=b.z1+EPS;
const inside=(x:number,z:number,b:Rect)=>x>=b.x0-EPS&&x<=b.x1+EPS&&z>=b.z0-EPS&&z<=b.z1+EPS;
const goodRect=(q:Rect)=>finite(q.x0,q.x1,q.z0,q.z1)&&q.x0<q.x1&&q.z0<q.z1;
const hit=(a:Rect,b:Rect,margin:number)=>a.x0<b.x1+margin&&a.x1>b.x0-margin&&a.z0<b.z1+margin&&a.z1>b.z0-margin;
const hitHeight=(a:PoiDressingVolume,b:PoiDressingVolume,margin:number)=>
  a.y0<b.y1+margin-EPS&&a.y1>b.y0-margin+EPS;
const near=(a:number,b:number)=>Math.abs(a-b)<=.008;
function hash(...fields:readonly string[]){
  const value=JSON.stringify(fields);let h=2166136261;
  for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return (h^(h>>>16))>>>0;
}
function distanceToPassage(x:number,z:number,a:Point,b:Point){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz;
  const t=len>EPS?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/len)):0;
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}
function weightedOrder(pool:readonly MedievalPoiDressingKind[],ticket:number){
  if(!pool.length)return [];
  const total=pool.reduce((n,k)=>n+ART[k].weight,0);
  let number=ticket%total;
  const first=pool.findIndex(k=>(number-=ART[k].weight)<0);
  return [...pool.slice(first),...pool.slice(0,first)];
}
function receiptBounds(x:number,z:number,y:number,yaw:number,recipe:Recipe){
  const [w,d]=recipe.footprintM,c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
  const hx=(c*w+s*d)/2,hz=(s*w+c*d)/2;
  const centerY=y-recipe.attachAt[1]*recipe.heightM;
  return {x0:x-hx,x1:x+hx,z0:z-hz,z1:z+hz,y0:centerY-recipe.heightM/2,y1:centerY+recipe.heightM/2};
}

/** An owner-only pure planner. Use real immutable critical-site and access
 * branch records, not a name, camera patch, nearby synthetic feature, or
 * prepared-height guess. Receipt generation never edits render or collision. */
export function planPoiThemedDressing(input:PoiDressingInput):readonly PoiDressingReceipt[]{
  const {site,accessRoad:road,seed,native}=input;
  if(!seed||!site.code.startsWith(seed+"/")||site.code!==site.countryCode+"/SITE/"+(site.kind==="ruin"?0:1)||
     (site.kind==="ruin"?site.archetype!=="fallen-keep"&&site.archetype!=="old-watch":
       site.kind!=="critical-place"||site.archetype!=="way-shrine"&&site.archetype!=="stone-circle")||
     !finite(site.x,site.z,site.radiusM,site.access.x,site.access.z,
       site.canonicalPosition.lon,site.canonicalPosition.lat,site.access.canonicalPosition.lon,site.access.canonicalPosition.lat)||
     Math.abs(site.x)>SOURCE_PRESENTATION_WIDTH/2||Math.abs(site.z)>=SOURCE_PRESENTATION_POLE_DISTANCE||site.radiusM<=1||
     !native.complete||native.siteCode!==site.code||native.keepouts.length>MAX_KEEPOUTS||
     (native.supports?.length??0)>MAX_SUPPORTS||typeof input.readSurface!=="function"||
     input.season!==undefined&&!SEASONS.includes(input.season)||
     road.code!==site.code+"/ACCESS"||road.code!==site.access.branchCode||road.from!==site.code||
     !road.centerline||road.centerline.length<2||road.centerline.length>64)return [];
  const shrine=site.kind==="critical-place",theme=shrine?"poi-shrine":"poi-ruin";
  if(!Number.isSafeInteger(site.variant)||site.variant<0||
     site.archetype!==(shrine?(site.variant%2?"stone-circle":"way-shrine"):(site.variant%2?"fallen-keep":"old-watch")))return [];
  const circle=site.archetype==="stone-circle",keep=site.archetype==="fallen-keep";
  const context=circle?"megalithic-circle":keep?"fallen-fortification":shrine?"used-shrine":"ruined-structure",
    ownerCap=keep?4:shrine?POI_DRESSING_OWNER_CAP.shrine:POI_DRESSING_OWNER_CAP.ruin;
  const limit=Math.min(ownerCap,Math.floor(input.limit??ownerCap));
  if(!Number.isFinite(limit)||limit<=0)return [];
  const zone=Math.min(site.radiusM,MAX_ZONE_M),metric=sourceUnitsPerMetreAt(site.z);
  const toLocal=(x:number,z:number):Point=>[wrapSourceX(x-site.x)/metric.x,(z-site.z)/metric.z];
  const toSource=(x:number,z:number):Point=>[wrapSourceX(site.x+x*metric.x),site.z+z*metric.z];
  const nearLocal=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=.15;
  const path=road.centerline.map(q=>toLocal(q.x,q.z)),destination=toLocal(site.access.x,site.access.z);
  const canonicalSite=lonLatToSource(site.canonicalPosition.lon,site.canonicalPosition.lat),
    canonicalAccess=lonLatToSource(site.access.canonicalPosition.lon,site.access.canonicalPosition.lat);
  if(!nearLocal(toLocal(canonicalSite.x,canonicalSite.z),[0,0])||
     !nearLocal(toLocal(canonicalAccess.x,canonicalAccess.z),destination)||path.some(p=>!finite(...p))||!nearLocal(toLocal(road.fromX,road.fromZ),[0,0])||
     !nearLocal(toLocal(road.toX,road.toZ),destination)||!nearLocal(path[0],[0,0])||
     !nearLocal(path[path.length-1],destination)||Math.hypot(...destination)<zone)return [];
  const halfPath=roadWidthM(road)/2+ROAD_SHOULDER_M,footprints=new Map<string,PoiDressingKeepout>();
  for(const q of native.keepouts){
    if(!q.id||footprints.has(q.id)||!KEEPOUTS.has(q.kind)||!goodRect(q)||
      !finite(q.y0,q.y1)||q.y0>=q.y1)return [];
    footprints.set(q.id,q);
  }
  const landmarks=[...footprints.values()].filter(q=>q.kind==="landmark"&&
    Math.hypot((q.x0+q.x1)/2,(q.z0+q.z1)/2)<zone);
  if(!landmarks.length)return [];
  const bySeed=(a:{id:string},b:{id:string})=>hash(seed,site.code,a.id)-hash(seed,site.code,b.id)||order(a.id,b.id);
  landmarks.sort(bySeed);
  const supports=new Map<string,PoiDressingSupport>();
  for(const s of native.supports??[]){
    const parent=footprints.get(s.obstacleId);
    if(!s.id||supports.has(s.id)||!parent||parent.kind!=="landmark"&&parent.kind!=="fixture"||
       !finite(s.x,s.y,s.z,s.yaw)||!inside(s.x,s.z,parent))return [];
    if(s.kind==="existing-offering-surface"){
      if(!near(s.y,parent.y1)||!goodRect(s.contact)||!within(s.contact,parent)||!inside(s.x,s.z,s.contact))return [];
    }else if(s.kind==="existing-lantern-hook"){
      if(!near(s.y,parent.y0)||!finite(s.clearBelowM)||s.clearBelowM<=0)return [];
    }else return [];
    supports.set(s.id,s);
  }

  const out:PoiDressingReceipt[]=[],perKind=new Map<MedievalPoiDressingKind,number>(),
    pathEdges=path.slice(1).map((b,i)=>[path[i],b] as const);
  const surfaceSamples=new Map<string,Surface|undefined>();
  const onSite=(x:number,z:number)=>Math.hypot(x,z)<zone;
  function surface(x:number,z:number){
    const key=x+"/"+z;
    if(surfaceSamples.has(key))return surfaceSamples.get(key);
    const [sx,sz]=toSource(x,z),sample=onSite(x,z)?input.readSurface(sx,sz):undefined;
    const result=sample&&sample.reservedUse===site.code&&sample.walkable&&sample.water.kind==="none"&&
      (sample.traversal==="open"||sample.traversal==="difficult")&&finite(sample.groundHeight,sample.slope)&&sample.slope>=0?sample:undefined;
    surfaceSamples.set(key,result);
    return result;
  }
  function footprintProbes(x:number,z:number,yaw:number,recipe:Recipe):Point[]{
    const [w,d]=recipe.footprintM,c=Math.cos(yaw),s=Math.sin(yaw),rows:Point[]=[];
    for(const a of [0,-w/2,w/2])for(const b of [0,-d/2,d/2])rows.push([x+a*c+b*s,z-a*s+b*c]);
    return rows;
  }
  function place(kind:MedievalPoiDressingKind,key:string,x:number,z:number,yaw:number,support?:PoiDressingSupport){
    const recipe=ART[kind],height=recipe.heightM;
    if(recipe.context!==context||(perKind.get(kind)??0)>=2||recipe.anchor!==(support?.kind??"ground-foot"))return false;
    const probes=footprintProbes(x,z,yaw,recipe),extent=Math.hypot(...recipe.footprintM)/2,
      margin=halfPath+recipe.minPathBufferM+extent;
    // The access branch ends on the occupied shrine plinth. A verified
    // offering entirely over its existing solid contact patch adds no
    // footprint to that coarse arrival capsule. Ground and hook pieces have
    // no such exception; explicit native route keepouts always veto.
    const onExistingSolid=support?.kind==="existing-offering-surface"&&
      probes.every(p=>inside(...p,support.contact));
    // Preserve the entire clear visitor centre, not just nine point samples.
    // The new profiles get no raised-contact exception to their central pad.
    if(circle||keep){
      const [width,depth]=recipe.footprintM,cos=Math.cos(yaw),sin=Math.sin(yaw);
      const padDistance=Math.hypot(Math.max(0,Math.abs(-x*cos+z*sin)-width/2),
        Math.max(0,Math.abs(-x*sin-z*cos)-depth/2));
      if(padDistance<(circle?5.80:2.30))return false;
    }
    if(probes.some(p=>!onSite(...p))||
       !onExistingSolid&&pathEdges.some(([a,b])=>distanceToPassage(x,z,a,b)<=margin))return false;
    let anchorYM:number;
    if(support){
      const under=surface(x,z);
      if(!under||support.y<under.groundHeight+.08)return false;
      anchorYM=support.y;
      if(support.kind==="existing-offering-surface"){
        if(probes.some(p=>!inside(...p,support.contact)))return false;
      }else if(support.clearBelowM<height+CLEARANCE_M||anchorYM-height<under.groundHeight+CLEARANCE_M)return false;
    }else{
      const grounds=probes.map(p=>surface(...p)),slope=Math.tan(recipe.maxSlopeDeg*Math.PI/180);
      if(grounds.some(g=>!g||g.slope>slope))return false;
      const ys=grounds.map(g=>g!.groundHeight);
      // Seat the lowest contact on actual native ground; other sampled feet
      // may settle into it by at most 3.4 cm instead of hovering above corners.
      anchorYM=Math.min(...ys);
      if(Math.max(...ys)-anchorYM>MAX_GROUND_DELTA_M)return false;
    }
    const boundsM=receiptBounds(x,z,anchorYM,yaw,recipe);
    for(const q of footprints.values()){
      if(q.id===support?.obstacleId)continue;
      if(q.kind==="route"){
        if(hit(boundsM,q,recipe.minPathBufferM))return false;
      }else if(hit(boundsM,q,recipe.minLandmarkBufferM)&&hitHeight(boundsM,q,CLEARANCE_M))return false;
    }
    if(out.some(r=>hit(boundsM,r.boundsM,CLEARANCE_M)&&hitHeight(boundsM,r.boundsM,CLEARANCE_M)))return false;
    const [worldX,worldZ]=toSource(x,z),season=input.season??null,
      seasonBit=season==="autumn"||season==="winter"?1:0;
    const variant=(medievalPoiDressingVariant(seed,site.code,key,kind)^seasonBit) as 0|1;
    out.push({
      id:JSON.stringify([site.code,"poi-themed-dressing-v1",key]),owner:site.code,anchorKey:key,theme,model:kind,variant,
      season,supportId:support?.id??site.code+"/PAD",x:worldX,z:worldZ,y:anchorYM-recipe.attachAt[1]*height,yaw,anchorYM,boundsM,
    });
    perKind.set(kind,(perKind.get(kind)??0)+1);
    return true;
  }

  // The first two verified shrine fixtures can receive small dressing. No
  // planned terrain furnishing may turn into a raised offering or lantern.
  if(context==="used-shrine"){
    for(const s of [...supports.values()].sort(bySeed)){
      if(out.length>=Math.min(limit,2))break;
      const possibilities=KINDS[context].filter(k=>ART[k].anchor===s.kind);
      for(const kind of weightedOrder(possibilities,hash(seed,site.code,s.id,"support")))
        if(place(kind,"support/"+s.id,s.x,s.z,s.yaw,s))break;
    }
  }
  const onGround=KINDS[context].filter(k=>ART[k].anchor==="ground-foot");
  const faces=landmarks.slice(0,MAX_LANDMARKS).flatMap(q=>[0,1,2,3].map(face=>({id:q.id+"/face/"+face,q,face}))).sort(bySeed);
  let attempts=0;
  for(const {id,q,face} of faces){
    if(out.length>=limit||attempts>=MAX_GROUND_TRIALS)break;
    const options=weightedOrder(onGround,hash(seed,site.code,id,"art")).slice(0,2);
    for(const kind of options){
      if(++attempts>MAX_GROUND_TRIALS)break;
      const recipe=ART[kind],gap=recipe.minLandmarkBufferM+CLEARANCE_M+
        Math.hypot(...recipe.footprintM)/2,along=.31+(hash(seed,site.code,id,"along")/4294967296)*.38;
      const x=face===1?q.x1+gap:face===3?q.x0-gap:q.x0+(q.x1-q.x0)*along;
      const z=face===0?q.z1+gap:face===2?q.z0-gap:q.z0+(q.z1-q.z0)*along;
      // +Z models face away from their supporting silhouette toward the
      // nearby scene; ruins have small stable rotation variation.
      const yaw=face*(Math.PI/2)+(shrine?0:(hash(seed,site.code,id,"yaw")/4294967296-.5)*.50);
      if(place(kind,"rim/"+id,x,z,yaw))break;
    }
  }
  // At the already dressed Pilgrim Ring, give the second of two duplicate
  // markers a distinct low votive base. Re-use the same stock socket and ID;
  // the wider footprint must pass exactly the normal pad/path/landmark and
  // sibling checks. A missing contact preserves the old decoration.
  if(context==="used-shrine"&&site.code===DUNVALE_PILGRIM_RING&&out.length===4&&
     out.some(p=>p.model==="votive-incense-dish"&&p.anchorKey==="support/landmark/10/exposed-top/2")&&
     out.some(p=>p.model==="offering-vessel"&&p.anchorKey==="support/landmark/10/exposed-top/0")&&
     out.some(p=>p.model==="marked-votive-stone"&&p.anchorKey==="rim/landmark/5/face/0")){
    const replace=out.findIndex(p=>p.model==="marked-votive-stone"&&p.anchorKey==="rim/landmark/9/face/1");
    if(replace>=0){
      const [stock]=out.splice(replace,1),[x,z]=toLocal(stock.x,stock.z);
      if(place("shrine-plinth",stock.anchorKey,x,z,stock.yaw)){
        const base=out.pop()!;
        out.splice(replace,0,{...base,x:stock.x,z:stock.z});
      }else out.splice(replace,0,stock);
    }
  }
  return out;
}
