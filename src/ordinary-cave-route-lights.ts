import {CAVE_ENTRY_VERSION} from "./cave-mouth-approach.ts";
import {buildCaveShell,CAVE_CELL_M} from "./cave-shell-mesh.ts";
import {caveFloorAtDepth,nearbyCaveSections,type CaveInteriorPlan} from "./cave-room-plan.ts";
import {kerranTorchKeepout,type KerranTorch} from "./kerran-cave-torch-pilot.ts";
import type {UndergroundDressingKeepout} from "./underground-themed-dressing.ts";

type Shell=NonNullable<ReturnType<typeof buildCaveShell>>;
type Rect=Readonly<{x0:number;x1:number;z0:number;z1:number}>;
export const CAVE_ROUTE_LIGHTS=Object.freeze({maxFixtures:12,activeLights:3,rangeM:6,coverageM:4.75,sampleM:.5});
type Sample=Readonly<{x:number;z:number;owner:string;roster:ReadonlySet<string>}>;
type Source={id:string;owner:string;head:readonly [number,number,number];rangeM:number};
const intersects=(a:Rect,b:Rect)=>a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const dirs=[[-1,0],[1,0],[0,-1],[0,1]] as const;
/** Coverage is a native route fixture proof, not brightness or a rendered
 * claim. Every <=.5m sample must be covered by an actual mount available in
 * its normal streamed roster. Distances use the local 3D metric and an
 * unobstructed ray sampled at <=.20m through the authoritative loaded cells. */
export function routeLightVisible(plan:CaveInteriorPlan,shell:Pick<Shell,"ground">,
 lamp:Source,x:number,z:number,roster:ReadonlySet<string>,range:number=CAVE_ROUTE_LIGHTS.coverageM){
 if(!roster.has(lamp.owner)||![x,z,...lamp.head].every(Number.isFinite))return false;
 const base=shell.ground(x,z,plan.interiorId);
 if(!base||!roster.has(base.owner))return false;
 const dx=lamp.head[0]-x,dz=lamp.head[2]-z,dy=lamp.head[1]-(base.heightM+1.2),d=Math.hypot(dx,dy,dz);
 if(d>range||!Number.isFinite(d))return false;
 const n=Math.max(1,Math.ceil(d/.20));
 for(let k=1;k<=n;k++){
  const t=k/n,p=shell.ground(x+dx*t,z+dz*t,plan.interiorId);
  if(!p||!roster.has(p.owner))return false;
 }
 return true;
}

export function planOrdinaryCaveRouteLights(plan:CaveInteriorPlan,shell:Shell,
 keepouts:readonly UndergroundDressingKeepout[],occupied:readonly Rect[],
 fungal:readonly Source[]=[],diagnostic?:(message:unknown)=>void){
 if(plan.recipeVersion!==CAVE_ENTRY_VERSION||plan.dungeonArchetype||shell.interiorId!==plan.interiorId||
    plan.rooms.length<2||plan.rooms.length>9||keepouts.length>32||occupied.length>128||fungal.length>32)return;
 if(!keepouts.some(r=>r.kind==="portal")||[...keepouts,...occupied].some(r=>![r.x0,r.z0,r.x1,r.z1].every(Number.isFinite)||r.x0>=r.x1||r.z0>=r.z1))return;
 const rooms=new Map(plan.rooms.map(r=>[r.id,r])),samples:Sample[]=[],rosters=new Map<string,ReadonlySet<string>>();
 for(const r of plan.rooms)rosters.set(r.id,new Set(nearbyCaveSections(plan,r.id)));
 for(const edge of plan.links){
  const a=rooms.get(edge.from),b=rooms.get(edge.to);if(!a||!b)return;
  const d=Math.hypot(b.point[0]-a.point[0],b.point[1]-a.point[1],b.point[2]-a.point[2]);
  const n=Math.ceil(d/CAVE_ROUTE_LIGHTS.sampleM);if(n<=0||n>100)return;
  for(let k=0;k<=n;k++){
   const t=k/n,x=a.point[0]+(b.point[0]-a.point[0])*t,z=a.point[1]+(b.point[1]-a.point[1])*t;
   const owner=shell.ground(x,z,plan.interiorId)?.owner,roster=owner&&rosters.get(owner);
   if(!owner||!roster){diagnostic?.({missingRoute:{x,z,edge:edge.id,owner}});return;}
   samples.push({x,z,owner,roster});
  }
 }
 if(!samples.length||samples.length>800)return;
 // Only actual native wall mounts, not stream-frontier caps. The original
 // Kerran bracket artwork uses a .245m offset, .092m padded clear footprint.
 const S=CAVE_CELL_M, i0=Math.floor(Math.min(...plan.rooms.map(r=>r.point[0]-r.radiusM))/S),
 i1=Math.ceil(Math.max(...plan.rooms.map(r=>r.point[0]+r.radiusM))/S),
 j1=Math.ceil(Math.max(...plan.rooms.map(r=>r.point[1]+r.radiusM))/S);
 if((i1-i0)*j1>24000||j1<=0)return;
 const covers=(l:Source,p:Sample)=>routeLightVisible(plan,shell,l,p.x,p.z,p.roster,Math.min(l.rangeM-.25,CAVE_ROUTE_LIGHTS.coverageM));
 const uncovered=new Set(samples.map((_,i)=>i));
 // Actual supported luminous fungus can contribute to the native plan;
 // never treat an arbitrary color or unattached source as a fixture.
 for(const l of fungal)if(rooms.has(l.owner)&&l.rangeM===3.5&&shell.ground(l.head[0],l.head[2],plan.interiorId)?.owner===l.owner)
  for(const k of uncovered)if(covers(l,samples[k]))uncovered.delete(k);
 const candidates:{lamp:KerranTorch;rect:Rect;covered:number[]}[]=[];
 const minDepth=Math.max(3.9,...keepouts.filter(r=>r.kind==="portal").map(r=>r.z1+.18));
 for(let j=Math.max(0,Math.floor(minDepth/S));j<j1;j++)for(let i=i0;i<i1;i++)for(const [di,dj] of dirs){
  const owner=shell.loadedNativeWall(i,j,di,dj);if(!owner)continue;
  const wx=(i+.5+di*.5)*S,wz=(j+.5+dj*.5)*S,x=wx-di*.245,z=wz-dj*.245;
  if(wz<minDepth||z<minDepth||shell.ground(x,z,plan.interiorId)?.owner!==owner)continue;
  // Existing stock torch's proven .63m centreline clearance. Use the
  // continuous link projection (not discrete sample distance), leaving
  // .538m including its .092m keepout against the .26m native player radius.
  const near=plan.links.reduce((d,e)=>{
   const a=rooms.get(e.from)!,b=rooms.get(e.to)!,dx=b.point[0]-a.point[0],dz=b.point[1]-a.point[1];
   const t=Math.max(0,Math.min(1,((x-a.point[0])*dx+(z-a.point[1])*dz)/(dx*dx+dz*dz)));
   return Math.min(d,Math.hypot(x-a.point[0]-t*dx,z-a.point[1]-t*dz));
  },Infinity);
  if(near<.63||near>4.5)continue;
  const y=caveFloorAtDepth(z)+1.77,key=[i,j,di,dj].join("/");
  const lamp:KerranTorch={id:plan.interiorId+"/route-torch-v1/"+key,owner,stationM:0,
   wall:[wx,y-.45,wz],head:[x,y,z],inward:[-di,-dj],cell:[i,j,di,dj]};
  const rect=kerranTorchKeepout(lamp);
  if([...keepouts,...occupied].some(r=>intersects(rect,r)))continue;
  const l={...lamp,rangeM:CAVE_ROUTE_LIGHTS.rangeM},covered:number[]=[];
  for(const k of uncovered)if(covers(l,samples[k]))covered.push(k);
  if(covered.length)candidates.push({lamp,rect,covered});
 }
 if(candidates.length>2048)return;
 const lamps:KerranTorch[]=[],selected:Rect[]=[];
 while(uncovered.size&&lamps.length<CAVE_ROUTE_LIGHTS.maxFixtures){
  let best:typeof candidates[number]|undefined,bestCount=0;
  for(const c of candidates){
   if(selected.some(r=>intersects(r,c.rect)))continue;
   const count=c.covered.reduce((n,k)=>n+(uncovered.has(k)?1:0),0);
   if(count>bestCount||(count>0&&count===bestCount&&best&&cmp(c.lamp.id,best.lamp.id)<0)){
    best=c;bestCount=count;
   }
  }
  if(!best||!bestCount){diagnostic?.({uncovered:[...uncovered].map(k=>samples[k]),candidates:candidates.length,lamps:lamps.length});return;}
  lamps.push(best.lamp);selected.push(best.rect);
  for(const k of best.covered)uncovered.delete(k);
 }
 if(uncovered.size){diagnostic?.({uncovered:[...uncovered].map(k=>samples[k]),candidates:candidates.length,lamps:lamps.length});return;}
 return {lamps,samples};
}

export function installedOrdinaryCaveRouteLights(shell:Pick<Shell,"loadedNativeWall"|"ground"|"interiorId">,
 lamps:readonly KerranTorch[]){
 return lamps.filter(l=>shell.loadedNativeWall(...l.cell)===l.owner&&shell.ground(l.head[0],l.head[2],shell.interiorId)?.owner===l.owner);
}

/** Build the source-only reservations from real authored stock topology once.
 * Local planner epoch is not an installed display serial; no light activation
 * or live prop receipt is returned by this preliminary planning pass. */
import {planUndergroundThemedDressing,type UndergroundDressingNativeSection} from "./underground-themed-dressing.ts";
import {planCaveFungalBiome} from "./fungal-biome.ts";
import {FUNGAL_ART_RECIPES} from "./fungal-prop-art.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import type {CaveMouthFootprint} from "./cave-mouth-approach.ts";
export function planOrdinaryNativeRouteLights(seed:string,mouth:CaveMouthFootprint,plan:CaveInteriorPlan,
 full:Shell,rects:readonly UndergroundDressingKeepout[]){
 if(!seed||mouth.interiorId!==plan.interiorId||!mouth.interiorId.startsWith(seed+"/")||!mouth.outsideSurfaceKey.startsWith(seed+"/PLANET/"))return;
 const occupied=new Map<string,Rect>(),fungal=new Map<string,Source>();
 function put(key:string,x:number,z:number,r:number){
  const rect={x0:x-r,x1:x+r,z0:z-r,z1:z+r};
  const old=occupied.get(key);
  occupied.set(key,old?{x0:Math.min(old.x0,rect.x0),x1:Math.max(old.x1,rect.x1),z0:Math.min(old.z0,rect.z0),z1:Math.max(old.z1,rect.z1)}:rect);
 }
 for(const room of plan.rooms){
  const ids=nearbyCaveSections(plan,room.id).slice().sort(cmp),roster=new Set(ids);
  const occupiedFungal:UndergroundDressingKeepout[]=[];
  const ground:UndergroundDressingNativeSection["ground"]=(x,z,id)=>{
   const p=full.ground(x,z,id);return p&&roster.has(p.owner)?p:undefined;
  };
  const wall=(i:number,j:number,di:number,dj:number)=>{const owner=full.loadedNativeWall(i,j,di,dj);return owner&&roster.has(owner)?owner:undefined;};
  for(const sectionId of ids){
   const native={kind:"installed-underground-section" as const,interiorId:mouth.interiorId,outsideSurfaceKey:mouth.outsideSurfaceKey,sectionId,serial:1,ground,wall};
   const keepouts={interiorId:mouth.interiorId,sectionId,serial:1,complete:true,rects};
   const ordinary=planUndergroundThemedDressing({seed,kind:"cave",mouth,native,keepouts});
   const exclusions=ordinary.map(p=>{
    const size=MEDIEVAL_WORLD_PROP_RECIPES[p.model].footprintM,r=Math.hypot(...size)*.5+.08;
    put(p.id,p.x,p.z,r);return {x0:p.x-r,x1:p.x+r,z0:p.z-r,z1:p.z+r};
   });
   const f=planCaveFungalBiome({seed,mouth,plan,native,keepouts,occupied:[...exclusions,...occupiedFungal]});
   const accepted=new Set<string>();
   for(const p of f.props){
    const recipe=FUNGAL_ART_RECIPES[p.kind],offset=p.attachment?Math.max(0,recipe.sizeM[2]*p.scale*.5-.02):0;
    const x=p.x+(p.attachment?.nx??0)*offset,z=p.z+(p.attachment?.nz??0)*offset,g=ground(x,z,mouth.interiorId);
    if(g?.owner!==sectionId||Math.abs(g.heightM+(p.attachment ? .08 : 0)-p.y)>.08)continue;
    const r=Math.hypot(recipe.sizeM[0],recipe.sizeM[2])*p.scale*.5+.15;
    put(p.id,x,z,r);accepted.add(p.id);
    const rr=p.kind==="mushroom-cluster"?.45:.30;
    occupiedFungal.push({kind:"structure",x0:x-rr,x1:x+rr,z0:z-rr,z1:z+rr});
   }
   for(const l of f.lights){
    const p=f.props.find(p=>p.emissive>0&&p.owner===l.owner&&p.x===l.x&&p.z===l.z);
    if(p&&accepted.has(p.id))fungal.set(l.id,{id:l.id,owner:sectionId,head:[l.x,l.y,l.z],rangeM:l.rangeM});
   }
  }
 }
 return planOrdinaryCaveRouteLights(plan,full,rects,[...occupied.values()],[...fungal.values()]);
}

export type MountedCaveRouteLight=Readonly<{id:string;owner:string;x:number;z:number;y:number;rangeM:number;
 color:readonly [number,number,number];intensity:number;visibleAt(x:number,z:number):boolean}>;
/** The actual mounted receipts have already passed the current shell/serial
 * gate. Share the existing three-node budget with admitted nearby fungi. */
export function selectMountedCaveRouteLights(candidates:readonly MountedCaveRouteLight[],fungalCount:number,
 focus:Readonly<{x:number;z:number}>,distance:(l:MountedCaveRouteLight)=>number){
 if(candidates.length>CAVE_ROUTE_LIGHTS.maxFixtures||!Number.isSafeInteger(fungalCount)||fungalCount<0||
  fungalCount>=CAVE_ROUTE_LIGHTS.activeLights||![focus.x,focus.z].every(Number.isFinite))return [];
 return candidates.flatMap(l=>{
  const d=distance(l);
  if(!l.id||!l.owner||![l.x,l.y,l.z,d,...l.color].every(Number.isFinite)||d<0||d>l.rangeM||
     l.rangeM!==CAVE_ROUTE_LIGHTS.rangeM||l.intensity!==.90||!l.visibleAt(focus.x,focus.z))return [];
  return [{l,d}];
 }).sort((a,b)=>a.d-b.d||cmp(a.l.id,b.l.id)).slice(0,CAVE_ROUTE_LIGHTS.activeLights-fungalCount).map(q=>q.l);
}
