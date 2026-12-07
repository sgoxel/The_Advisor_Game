import { localDayIndex, localSecondOfDay } from "./clock.ts";
import type { TerrainClass } from "./climate.ts";
import { enuToPosition, greatCircleDistance, positionToEnu, type CanonicalPosition, type LonLat } from "./planet.ts";

const HABITATS = new Set<TerrainClass>(["grassland","dryland","beach"]);
const MAX_GRADIENT = Math.tan(12*Math.PI/180);
const WATER_REACH_M = 90, MAX_FIRST_ROUTE_M = 24, SAMPLE_STEP_M = .45, MAX_WADE_DEPTH_M = .65;
const CENTRE_CLEARANCE_M = 2.6, WALLOW_SECONDS = 90, SLOT_SECONDS = 180;
type BankPoint = Readonly<CanonicalPosition>;
type Lane = Readonly<{home:BankPoint; end:LonLat}>;
export type BuffaloWallowAssignment = Readonly<{
  id:string; placeCode:string; ownerId:string; byreId:string; lanes:readonly Lane[];
}>;
export type BuffaloByre = Readonly<{id:string; placeCode:string; ownerId:string; wallowId:string; capacity:number}>;
export type BuffaloSite = Readonly<{
  terrain:TerrainClass; clear:boolean; groundM:number; gradient:number;
  water:null | Readonly<{wallowId:string; surfaceM:number}>;
}>;
type Step = Readonly<{position:BankPoint; depthM:number}>;
type BuffaloMember = Readonly<{code:string; steps:readonly Step[]; walkSeconds:number; yaw:number}>;
export type BuffaloHerd = Readonly<{code:string; ownerId:string; byreId:string; wallowId:string;
  members:readonly BuffaloMember[]}>;

function digest(s:string) {
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return h>>>0;
}
const validPoint=(p:LonLat)=>Number.isFinite(p.lon)&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=Math.PI/2;

function resolveLane(lane:Lane, wallowId:string, sample:(p:LonLat)=>BuffaloSite): Omit<BuffaloMember,"code">|null {
  if(!validPoint(lane.home)||!validPoint(lane.end)||!Number.isFinite(lane.home.elevation))return null;
  const distance=greatCircleDistance(lane.home,lane.end);
  if(distance<2||distance>MAX_FIRST_ROUTE_M||distance>WATER_REACH_M)return null;
  const delta=positionToEnu({...lane.end,elevation:lane.home.elevation},lane.home), n=Math.ceil(distance/SAMPLE_STEP_M),
    steps:Step[]=[];
  let wet=false;
  for(let i=0;i<=n;i++){
    const point=i===0?lane.home:i===n?lane.end:enuToPosition({east:delta.east*i/n,north:delta.north*i/n,up:0},lane.home);
    const site=sample(point);
    if(!site.clear||!HABITATS.has(site.terrain)||!Number.isFinite(site.groundM)||!Number.isFinite(site.gradient)||
       site.gradient<0||site.gradient>MAX_GRADIENT)return null;
    let depthM=0;
    if(site.water){
      depthM=site.water.surfaceM-site.groundM;
      if(i===0||site.water.wallowId!==wallowId||!Number.isFinite(depthM)||depthM<=0||depthM>MAX_WADE_DEPTH_M)return null;
      wet=true;
    }else if(wet)return null; // No crossings through an unassigned bank or separate lake.
    const previous=steps.at(-1);
    if(previous&&Math.abs(site.groundM-previous.position.elevation)>MAX_GRADIENT*greatCircleDistance(previous.position,point)+.001)return null;
    steps.push(Object.freeze({position:Object.freeze({lon:point.lon,lat:point.lat,elevation:site.groundM}),depthM}));
  }
  if(steps.at(-1)!.depthM<.12)return null;
  const yaw=(180-Math.atan2(delta.east,delta.north)*180/Math.PI+360)%360;
  return {steps:Object.freeze(steps),walkSeconds:Math.ceil(distance/.75),yaw};
}

/** Resolve an explicitly assigned herd, never infer livestock from a pond.
 * This first short corridor evaluator fails empty instead of searching the map. */
export function resolveBuffaloHerd(byre:BuffaloByre|null,wallow:BuffaloWallowAssignment,
  sample:(p:LonLat)=>BuffaloSite):BuffaloHerd|null {
  if(!byre?.id||!byre.ownerId||!wallow.id||!wallow.placeCode||byre.id!==wallow.byreId||byre.ownerId!==wallow.ownerId||
     byre.placeCode!==wallow.placeCode||byre.wallowId!==wallow.id||!Number.isInteger(byre.capacity)||
     wallow.lanes.length<3||wallow.lanes.length>8||byre.capacity<wallow.lanes.length)return null;
  const code=`${wallow.placeCode}/HERD/BUFFALO/${byre.id}/${wallow.id}`,members:BuffaloMember[]=[];
  for(const [i,lane] of wallow.lanes.entries()){
    const route=resolveLane(lane,wallow.id,sample);
    if(!route)return null;
    // Each point on a segment is at most half a sample step from a knot.
    // With an extra full step of margin, clearance holds between knots too.
    if(members.some(m=>m.steps.some(a=>route.steps.some(b=>
      greatCircleDistance(a.position,b.position)<CENTRE_CLEARANCE_M+SAMPLE_STEP_M+.01))))return null;
    members.push(Object.freeze({...route,code:`${code}/${i}`}));
  }
  return Object.freeze({code,ownerId:byre.ownerId,byreId:byre.id,wallowId:wallow.id,members:Object.freeze(members)});
}

export function buffaloStatesAt(herd:BuffaloHerd,tick:number){
  if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError("Expected a non-negative Fantasy tick");
  const origin=herd.members[0].steps[0].position,second=localSecondOfDay(tick,origin.lon),
    day=localDayIndex(tick,origin.lon),key=digest(`${herd.code}/WALLOW/${day}`),
    first=12*3600+key%90,rotation=key%herd.members.length;
  return herd.members.map((m,i)=>{
    const elapsed=second-first-((i-rotation+herd.members.length)%herd.members.length)*SLOT_SECONDS,
      end=m.walkSeconds*2+WALLOW_SECONDS;
    if(elapsed<0||elapsed>=end)return {code:m.code,...m.steps[0],yaw:m.yaw,
      action:second>=6*3600&&second<18*3600?"graze" as const:"rest" as const};
    const loiter=elapsed>=m.walkSeconds&&elapsed<m.walkSeconds+WALLOW_SECONDS,
      returning=elapsed>=m.walkSeconds+WALLOW_SECONDS,
      t=loiter?1:returning?(end-elapsed)/m.walkSeconds:elapsed/m.walkSeconds,
      x=t*(m.steps.length-1),k=Math.min(m.steps.length-2,Math.floor(x)),f=x-k,
      a=m.steps[k],b=m.steps[k+1],delta=positionToEnu(b.position,a.position),
      geo=enuToPosition({east:delta.east*f,north:delta.north*f,up:0},a.position),
      depthM=a.depthM*(1-f)+b.depthM*f;
    return {code:m.code,position:{lon:geo.lon,lat:geo.lat,elevation:a.position.elevation*(1-f)+b.position.elevation*f},
      depthM,yaw:returning?(m.yaw+180)%360:m.yaw,
      action:loiter?"wallow" as const:depthM>0?"wade" as const:"walk" as const};
  });
}
