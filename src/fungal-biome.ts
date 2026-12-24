import type {ForestDressingInput} from "./forest-themed-dressing.ts";
import type {ForestCover} from "./forest-cover.ts";
import type {CaveInteriorPlan} from "./cave-room-plan.ts";
import {CAVE_ENTRY_VERSION,type CaveMouthFootprint} from "./cave-mouth-approach.ts";
import type {UndergroundDressingNativeSection,UndergroundDressingKeepout} from "./underground-themed-dressing.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX} from "./planet.ts";
import {CAVE_CELL_M} from "./cave-shell-mesh.ts";

/** Shared semantic model contract: clusters include several individual caps.
 * One model is one instance, never one light per cap. */
export const FUNGAL_BUDGET=Object.freeze({clustersPerOwner:4,vinesPerOwner:2,
  activeLights:3,lightRangeM:3.5,lightIntensity:.36,clusterRadiusM:.45,
  clusterTris:140,vineTris:140,forestSurfaceProbes:244,wallProbes:512});
export const FUNGAL_MODEL_DIMENSIONS=Object.freeze({cluster:[.46,.34,.39] as const,vine:[.48,.90,.14] as const});
type RGB=readonly [number,number,number];
const species={
  "amber-cap":{color:[234,162,65],emissive:0},
  "violet-cap":{color:[172,93,210],emissive:0},
  "jade-glow":{color:[70,243,136],emissive:.75},
  "azure-glow":{color:[67,176,255],emissive:.75},
  "green-vine":{color:[73,146,76],emissive:0},
} as const;
type Species=keyof typeof species;
type Point=Readonly<{x:number;y:number;z:number}>;
type SiteDomain="forest"|"cave";
type Attachment=Readonly<{supportId:string;nx:number;nz:number;cell?:readonly [i:number,j:number,di:number,dj:number]}>;
export type FungalProp=Point&Readonly<{id:string;owner:string;domain:SiteDomain;kind:"mushroom-cluster"|"climbing-vine";species:Species;
  variant:number;yaw:number;scale:number;heightScale:number;color:RGB;emissive:number;attachment?:Attachment}>;
export type FungalLight=Point&Readonly<{id:string;owner:string;domain:SiteDomain;color:RGB;rangeM:number;intensity:number;castShadows:false}>;
export type FungalPlan=Readonly<{props:readonly FungalProp[];lights:readonly FungalLight[]}>;
const EMPTY:FungalPlan=Object.freeze({props:Object.freeze([]),lights:Object.freeze([])});
const R=FUNGAL_BUDGET.clusterRadiusM, cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function hash(seed:string,key:string,tag:string){
  let h=2166136261;for(const c of JSON.stringify([seed,key,tag]))h=Math.imul(h^c.charCodeAt(0),16777619);
  h=Math.imul(h^h>>>16,0x7feb352d);h=Math.imul(h^h>>>15,0x846ca68b);return (h^h>>>16)>>>0;
}
const unit=(n:number)=>(n+.5)/4294967296;
const angle=(seed:string,key:string,tag:string)=>unit(hash(seed,key,tag))*Math.PI*2;
const caps=["amber-cap","violet-cap","jade-glow","azure-glow"] as const;
function cluster(seed:string,id:string,owner:string,domain:SiteDomain,p:Point,index:number):FungalProp{
  // A luminous first cluster in an admitted fungal pocket guarantees one
  // actual shared local light; later clusters mix ordinary and luminous types.
  const sp=caps[index===0?2+hash(seed,id,"glow-color")%2:hash(seed,id,"species")%caps.length];
  return {...p,id,owner,domain,kind:"mushroom-cluster",species:sp,variant:hash(seed,id,"variant")%4,
    yaw:angle(seed,id,"yaw"),scale:.86+unit(hash(seed,id,"scale"))*.38,heightScale:1,
    color:species[sp].color,emissive:species[sp].emissive};
}
function vine(seed:string,id:string,owner:string,domain:SiteDomain,p:Point,attachment:Attachment):FungalProp{
  return {...p,id,owner,domain,kind:"climbing-vine",species:"green-vine",variant:hash(seed,id,"variant")%4,
    yaw:Math.atan2(attachment.nx,attachment.nz),scale:.86+unit(hash(seed,id,"scale"))*.07,
    heightScale:1.15+unit(hash(seed,id,"height"))*.45,color:species["green-vine"].color,emissive:0,attachment};
}
function finish(props:FungalProp[]):FungalPlan{
  if(!props.length)return EMPTY;
  const luminous=props.find(p=>p.kind==="mushroom-cluster"&&p.emissive>0);
  // Exactly one shared light candidate per native owner, not per prop.
  const lights:FungalLight[]=luminous?[{id:luminous.owner+"/fungal-light-v1",owner:luminous.owner,domain:luminous.domain,
    x:luminous.x,y:luminous.y+.55,z:luminous.z,color:luminous.color,rangeM:FUNGAL_BUDGET.lightRangeM,
    intensity:FUNGAL_BUDGET.lightIntensity,castShadows:false}]:[];
  return {props,lights};
}

/** Reserve ordinary route lights first; caller passes only current live,
 * stream-admitted owner candidates in the active domain and available slots
 * remaining from its global light budget. Distances are real ENU metres,
 * never canonical source-unit differences. Stable ties avoid view rerolls. */
export function selectFungalLights(candidates:readonly FungalLight[],domain:SiteDomain,available:number,
  distanceM:(candidate:FungalLight)=>number):readonly FungalLight[]{
  if(!Number.isFinite(available)||available<=0||candidates.length>512)return [];
  const cap=Math.min(FUNGAL_BUDGET.activeLights,Math.floor(available)),owners=new Set<string>();
  return candidates.filter(p=>p.domain===domain&&p.owner&&p.id===p.owner+"/fungal-light-v1"&&
      [p.x,p.y,p.z,...p.color].every(Number.isFinite)&&p.rangeM===FUNGAL_BUDGET.lightRangeM&&p.castShadows===false&&
      p.intensity===FUNGAL_BUDGET.lightIntensity)
    .map(p=>({p,d:distanceM(p)})).filter(q=>Number.isFinite(q.d)&&q.d>=0&&q.d<=8)
    .sort((a,b)=>a.d-b.d||cmp(a.p.id,b.p.id)).flatMap(({p})=>{
      if(owners.has(p.owner)||owners.size>=cap)return [];owners.add(p.owner);return [p];
    });
}

export type ForestFungalInput=Omit<ForestDressingInput,"crowns"|"readSurface">&Readonly<{
  wetWoodland?:boolean;
  readSurface(x:number,z:number):ReturnType<ForestDressingInput["readSurface"]>&({swampWetness?:number}|undefined);
  crowns:readonly ForestCover[];
  /** Existing native dressing and other independently placed props, with
   * complete circumscribed footprints; native tree/shrub data is in input. */
  occupied:readonly {x:number;z:number;widthM:number;depthM:number}[];
}>;
type Sample=NonNullable<ReturnType<ForestFungalInput["readSurface"]>>;
const rejected=new Set(["Road","Bridge","Settlement","Ocean","Lake","River","Riverbank","Sandy beach"]);
function darkDry(s:Sample|undefined,wetWoodland=false):s is Sample{
  return !!s&&s.walkable&&s.traversal==="open"&&s.reservedUse===null&&s.water.kind==="none"&&
    !rejected.has(s.material)&&!rejected.has(s.groundMaterial)&&s.vegetationDensityScale>=.65&&
    Number.isFinite(s.standDensity)&&(s.standDensity>=.68||wetWoodland&&s.standDensity>=.55&&(s.swampWetness??0)>=.25)&&s.standDensity<=1&&
    Number.isFinite(s.slope)&&s.slope>=0&&s.slope<=.30&&Number.isFinite(s.groundHeight);
}
/** Native tree centres own a bounded dark-stand group. Halo crowns/shrubs are
 * exclusions, never spawn owners. The complete plan must fit the original
 * half-open tile and real dry ground, away from trails/occupied objects. */
export function planForestFungalBiome(input:ForestFungalInput):FungalPlan{
  const {seed,tile}=input;
  if(!seed||!tile.key.startsWith(seed+"/")||tile.level!==17||tile.size!==2||!input.fineCover||!input.halosComplete||input.crowns.length>512||
    input.vegetation.length>512||(input.blockers?.length??0)>128||input.occupied.length>128||
    ![tile.minX,tile.minZ].every(Number.isFinite))return EMPTY;
  const metric=sourceUnitsPerMetreAt(tile.minZ+1),wx=tile.size/metric.x,wz=tile.size/metric.z;
  const local=(x:number,z:number)=>({x:wrapSourceX(x-tile.minX)/metric.x,z:(z-tile.minZ)/metric.z});
  const canonical=(x:number,z:number)=>({x:wrapSourceX(tile.minX+x*metric.x),z:tile.minZ+z*metric.z});
  const inside=(x:number,z:number,pad=0)=>x>=pad&&z>=pad&&x<wx-pad&&z<wz-pad;
  const unique=new Map<string,ForestCover>();
  for(const c of input.crowns){
    if(!c.code||![c.x,c.y,c.z,c.radiusM,c.heightM,c.variant].every(Number.isFinite)||c.radiusM<=0||c.heightM<=0)return EMPTY;
    const old=unique.get(c.code);if(old&&(old.x!==c.x||old.y!==c.y||old.z!==c.z||old.variant!==c.variant))return EMPTY;
    unique.set(c.code,c);
  }
  const crowns=[...unique.values()],owned=crowns.map(c=>({...local(c.x,c.z),c}))
    .filter(q=>q.c.code.startsWith(seed+"/FOREST/TREE/")&&inside(q.x,q.z))
    .sort((a,b)=>hash(seed,a.c.code,"fungal-rank")-hash(seed,b.c.code,"fungal-rank")||cmp(a.c.code,b.c.code));
  if(owned.length<4)return EMPTY;
  let checks=0;
  function floor(x:number,z:number){
    if(++checks>FUNGAL_BUDGET.forestSurfaceProbes)return;
    const p=canonical(x,z),s=input.readSurface(p.x,p.z),edge=input.trailEdgeDistanceM?.(p.x,p.z);
    if(!darkDry(s,input.wetWoodland)||(edge!==undefined&&(!Number.isFinite(edge)||edge<R+.65)))return;
    return s;
  }
  if([.25,.75].flatMap(a=>[.25,.75].map(b=>floor(a*wx,b*wz))).filter(Boolean).length<3)return EMPTY;
  const blockers=[...(input.blockers??[]),...input.occupied,...input.vegetation.filter(v=>!(v.kind==="tree"&&v.family)).map(v=>{
    const radius=v.kind==="rock"?1.25*v.scale+.22:.42*v.scale+.17;
    return {x:v.x,z:v.z,widthM:radius*2,depthM:radius*2};
  })];
  if(blockers.some(b=>![b.x,b.z,b.widthM,b.depthM].every(Number.isFinite)||b.widthM<=0||b.depthM<=0))return EMPTY;
  const excludes=blockers.map(b=>({...local(b.x,b.z),w:b.widthM*.5+.20,d:b.depthM*.5+.20}));
  const result:FungalProp[]=[],placed:{x:number;z:number}[]=[];
  const free=(x:number,z:number,r:number)=>excludes.every(b=>Math.abs(x-b.x)>=b.w+r||Math.abs(z-b.z)>=b.d+r);
  for(const {c,x:cx,z:cz} of owned.slice(0,12)){
    if(placed.length>=FUNGAL_BUDGET.clustersPerOwner)break;
    const key=c.code+"/fungal-cluster-v1",phase=angle(seed,key,"bearing");
    for(let a=0;a<4;a++){
      const theta=phase+a*Math.PI/2,offset=1.25+unit(hash(seed,key,"offset-"+a))*1.15,x=cx+Math.cos(theta)*offset,z=cz+Math.sin(theta)*offset;
      if(!inside(x,z,R+.2)||!free(x,z,R)||crowns.some(p=>{const q=local(p.x,p.z);return Math.hypot(q.x-x,q.z-z)<R+.48})||
        placed.some(p=>Math.hypot(p.x-x,p.z-z)<1.20))continue;
      const f=floor(x,z);if(!f)continue;
      const probes=[[-R,0],[R,0],[0,-R],[0,R]].map(([dx,dz])=>floor(x+dx,z+dz));
      if(probes.some(p=>!p||Math.abs(p.groundHeight-f.groundHeight)>.14))continue;
      result.push(cluster(seed,key,tile.key,"forest",{...canonical(x,z),y:f.groundHeight},placed.length));placed.push({x,z});break;
    }
  }
  // Stock finest leafy tree trunk is an axis-aligned .48m box. Attach the
  // .48m-wide vine (scaled <1) to an actual face, never to its crown centre.
  for(const {c,x,z} of owned.slice(0,12)){
    if(result.filter(p=>p.kind==="climbing-vine").length>=FUNGAL_BUDGET.vinesPerOwner)break;
    const key=c.code+"/fungal-vine-v1",direction=hash(seed,key,"face")%4,nx=[1,0,-1,0][direction],nz=[0,1,0,-1][direction];
    const a=x+nx*.25,b=z+nz*.25;
    if(c.heightM<2.5||!inside(a,b,.45)||!free(a,b,.30)||!floor(x+nx*.75,z+nz*.75))continue;
    result.push(vine(seed,key,tile.key,"forest",{...canonical(a,b),y:c.y+.05},{supportId:c.code,nx,nz}));
  }
  return finish(result);
}

export type CaveFungalInput=Readonly<{seed:string;mouth:CaveMouthFootprint;plan:CaveInteriorPlan;native:UndergroundDressingNativeSection&
  Readonly<{wall(i:number,j:number,di:number,dj:number):string|undefined}>;
  keepouts:Readonly<{interiorId:string;sectionId:string;serial:number;complete:boolean;rects:readonly UndergroundDressingKeepout[]}>;
  /** Independently placed mineral/prop owners, in the same portal-local metres. */
  occupied:readonly {x0:number;z0:number;x1:number;z1:number}[];
}>;
type P2=readonly [number,number];
function distance(p:P2,a:P2,b:P2){
  const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d)):0;
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
}
/** Site-level seeded biome eligibility, not a named-site override. */
export const fungalCaveAdmitted=(seed:string,id:string)=>!!seed&&!!id&&hash(seed,id,"fungal-pocket-v1")%5<3;
/** Native room rim and exact loaded *true* wall, never a stream frontier or
 * inferred round wall. Cave coordinates are relative metres; the renderer
 * applies the same portal transform as existing cave dressing. */
export function planCaveFungalBiome(input:CaveFungalInput):FungalPlan{
  const {seed,mouth,plan,native,keepouts}=input;
  if(!fungalCaveAdmitted(seed,mouth.interiorId)||mouth.kind!=="installed-surface-mouth"||
    plan.interiorId!==mouth.interiorId||plan.recipeVersion!==CAVE_ENTRY_VERSION||
    ![mouth.approachDepthM,mouth.widthM,mouth.thresholdHeightM].every(Number.isFinite)||mouth.approachDepthM<=0||native.kind!=="installed-underground-section"||native.interiorId!==mouth.interiorId||
    native.outsideSurfaceKey!==mouth.outsideSurfaceKey||!Number.isSafeInteger(native.serial)||native.serial<=0||
    !keepouts.complete||keepouts.interiorId!==native.interiorId||keepouts.sectionId!==native.sectionId||keepouts.serial!==native.serial||
    keepouts.rects.length>64||input.occupied.length>64)return EMPTY;
  const room=plan.rooms.find(r=>r.id===native.sectionId);
  if(!room||room.id===plan.entranceId||room.role==="threshold"||room.point[1]<6||room.radiusM>8||room.radiusM<=0||room.clearanceM<2.1||![...room.point,room.radiusM,room.clearanceM].every(Number.isFinite))return EMPTY;
  const [cx,cz]=room.point,id=JSON.stringify([mouth.interiorId,room.id]),minDepth=Math.max(6,mouth.approachDepthM+2.5);
  const links=plan.links.map(e=>{const a=plan.rooms.find(r=>r.id===e.from),b=plan.rooms.find(r=>r.id===e.to);
    return a&&b?{a:[a.point[0],a.point[1]] as P2,b:[b.point[0],b.point[1]] as P2,w:e.widthM}:undefined;});
  if(links.some(e=>!e||!Number.isFinite(e.w)||e.w<=0))return EMPTY;
  const rects=[...keepouts.rects,...input.occupied];
  if(rects.some(q=>![q.x0,q.z0,q.x1,q.z1].every(Number.isFinite)||q.x0>=q.x1||q.z0>=q.z1))return EMPTY;
  const clear=(x:number,z:number,r:number)=>z-r>=minDepth&&Math.hypot(x-cx,z-cz)-r>=1.15&&
    links.every(e=>!!e&&distance([x,z],e.a,e.b)>=e.w*.5+r+.28)&&
    rects.every(q=>x+r+.15<=q.x0||x-r-.15>=q.x1||z+r+.15<=q.z0||z-r-.15>=q.z1);
  const ground=(x:number,z:number)=>{
    const f=native.ground(x,z,mouth.interiorId);
    if(f?.owner===room.id&&Number.isFinite(f.heightM)&&f.heightM<=-.40&&Number.isFinite(f.slope)&&f.slope>=0&&f.slope<=.30)return f;
  };
  const props:FungalProp[]=[],placed:P2[]=[],phase=angle(seed,id,"rim");
  for(let i=0;i<16&&placed.length<FUNGAL_BUDGET.clustersPerOwner;i++){
    const theta=phase+i*Math.PI/8,key=id+"/fungal-rim-v1/"+i,r=room.radiusM-R-.14;
    const x=cx+Math.cos(theta)*r,z=cz+Math.sin(theta)*r;
    if(!clear(x,z,R)||placed.some(p=>Math.hypot(x-p[0],z-p[1])<1.05))continue;
    const f=ground(x,z);if(!f)continue;
    if([[-R,0],[R,0],[0,-R],[0,R]].some(([a,b])=>{const s=ground(x+a,z+b);return !s||Math.abs(s.heightM-f.heightM)>.15}))continue;
    props.push(cluster(seed,key,id,"cave",{x,z,y:f.heightM},placed.length));placed.push([x,z]);
  }
  const S=CAVE_CELL_M,candidates:{i:number;j:number;di:number;dj:number;x:number;z:number;y:number;key:string}[]=[];
  const minI=Math.floor((cx-room.radiusM)/S),maxI=Math.ceil((cx+room.radiusM)/S),
    minJ=Math.max(0,Math.floor((cz-room.radiusM)/S)),maxJ=Math.ceil((cz+room.radiusM)/S);
  let checked=0;
  for(let j=minJ;j<maxJ;j++)for(let i=minI;i<maxI;i++){
    const x=(i+.5)*S,z=(j+.5)*S,f=ground(x,z);
    if(!f||Math.abs(Math.hypot(x-cx,z-cz)-room.radiusM)>.8)continue;
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
      if(++checked>FUNGAL_BUDGET.wallProbes)break;
      if(native.wall(i,j,di,dj)!==room.id)continue;
      const xx=x+di*(S*.5-.025),zz=z+dj*(S*.5-.025);
      if(!clear(xx,zz,.30)||placed.some(p=>Math.hypot(xx-p[0],zz-p[1])<.65))continue;
      const a=ground(xx,zz);if(a)candidates.push({i,j,di,dj,x:xx,z:zz,y:a.heightM+.08,key:id+"/fungal-wall-v1/"+[i,j,di,dj].join("/")});
    }
  }
  const attached:P2[]=[];
  for(const p of candidates.sort((a,b)=>hash(seed,a.key,"vine-rank")-hash(seed,b.key,"vine-rank")||cmp(a.key,b.key))){
    if(attached.length>=FUNGAL_BUDGET.vinesPerOwner)break;
    if(attached.some(q=>Math.hypot(p.x-q[0],p.z-q[1])<1.25))continue;
    props.push(vine(seed,p.key,id,"cave",{x:p.x,z:p.z,y:p.y},{supportId:room.id,nx:-p.di,nz:-p.dj,cell:[p.i,p.j,p.di,p.dj]}));attached.push([p.x,p.z]);
  }
  return finish(props);
}
