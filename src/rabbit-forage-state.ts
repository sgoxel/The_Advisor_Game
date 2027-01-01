import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {localSecondOfDay} from "./clock.ts";
import {enuToPosition,greatCircleDistance,type CanonicalPosition} from "./planet.ts";
import {rabbitActionAt,type Rabbit} from "./rabbit-warren.ts";
import {livingWindowPhase} from "./living-schedule-window.ts";

export type RabbitForageRoute=Readonly<{knots:readonly CanonicalPosition[];east:number;north:number;yaw:number;duration:number}>;
export type RabbitForageCertificate=Readonly<{
  seed:string;foundation:string;code:string;route:RabbitForageRoute;
}>;
declare const __RABBIT_NATIVE_ROUTES__: Readonly<Record<string,RabbitForageCertificate>>|undefined;
declare const __KERRAN_RABBIT_FOCUS_ROUTE__:RabbitForageCertificate|null|undefined;
const certificates=typeof __RABBIT_NATIVE_ROUTES__==="object"?__RABBIT_NATIVE_ROUTES__:{};
export const hasRabbitForageCertificates=Object.keys(certificates).length>0;
const kFocus=typeof __KERRAN_RABBIT_FOCUS_ROUTE__==="object"?__KERRAN_RABBIT_FOCUS_ROUTE__:null;
export const hasKerranRabbitFocusRoute=kFocus?.seed===WORLD_SEED&&kFocus.foundation===WORLD_FOUNDATION_VERSION;

function legacyYaw(code:string){
  let h=0;for(let i=0;i<code.length;i++)h=(Math.imul(31,h)+code.charCodeAt(i))|0;
  return (h>>>0)%360;
}
function digest(value:string){
 let h=2166136261;
 for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);
 return h>>>0;
}
function sameCertifiedAnchor(a:CanonicalPosition,b:CanonicalPosition){
 // The same canonical query can pass through a different cube-cell point
 // on worker and build paths. Allow only sub-micrometre floating roundoff.
 return greatCircleDistance(a,b)<=1e-7&&Math.abs(a.elevation-b.elevation)<=1e-7;
}
function certifiedRoute(rabbit:Rabbit,certificate:RabbitForageCertificate|null) {
 const world=certificate?.seed===WORLD_SEED&&certificate.foundation===WORLD_FOUNDATION_VERSION;
 return world&&certificate.code===rabbit.code&&certificate.route.knots.length===31&&
   sameCertifiedAnchor(rabbit.position,certificate.route.knots[0])?certificate.route:null;
}

export function certifiedKerranRabbitFocusRoute(rabbit:Rabbit) {
 return hasKerranRabbitFocusRoute?certifiedRoute(rabbit,kFocus):null;
}
/** Preserve existing native routes before asking for any new corridor in the warren. */
export function existingRabbitForageRoute(rabbit:Rabbit){
 return certifiedRoute(rabbit,certificates[rabbit.code]??null)??certifiedKerranRabbitFocusRoute(rabbit);
}

type RabbitPhase="home"|"outbound"|"inbound"|"feeding";
export function rabbitForageIntentAt(rabbit:Rabbit,route:RabbitForageRoute,tick:number) {
 const active=rabbitActionAt(rabbit,tick)==="forage";
 if(!active)return {portion:0,target:0 as const,phase:"home" as const};
 const second=localSecondOfDay(tick,rabbit.position.lon)+digest(rabbit.code)%601-300;
 const from=second<8*3600?5*3600:16*3600,until=second<8*3600?8*3600:20*3600;
 const out=second-from,remaining=until-second;
 // The actual certified lane uses whole Fantasy seconds. For an unknown
 // custom duration preserve the original unrounded boundary comparison.
 const shared=Number.isSafeInteger(route.duration)&&route.duration>0&&2*route.duration<=until-from
   ?livingWindowPhase(out,route.duration,until-from-2*route.duration):undefined;
 const phase=shared==="outbound"?"outbound" as const:shared==="returning"?"inbound" as const:shared==="dwell"?"feeding" as const:
   out<route.duration?"outbound" as const:remaining<=route.duration?"inbound" as const:"feeding" as const;
 return {portion:Math.min(out,remaining,route.duration)/route.duration,target:phase==="inbound"?0 as const:1 as const,phase};
}

export function rabbitAtForagePortion(rabbit:Rabbit,route:RabbitForageRoute,fraction:number,phase:RabbitPhase){
 const j=(route.knots.length-1)*fraction,i=Math.min(route.knots.length-2,Math.floor(j)),alpha=j-i;
 const y=route.knots[i].elevation*(1-alpha)+route.knots[i+1].elevation*alpha;
 const p=enuToPosition({east:route.east*fraction,north:route.north*fraction,up:0},rabbit.position);
 return {code:rabbit.code,action:phase==="home"?"rest" as const:"forage" as const,phase,
   position:fraction>0?{lon:p.lon,lat:p.lat,elevation:y}:rabbit.position,
   yaw:phase==="home"?legacyYaw(rabbit.code):phase==="inbound"?(route.yaw+180)%360:route.yaw};
}

export function rabbitStateOnCertifiedRoute(rabbit:Rabbit,tick:number,route:RabbitForageRoute|null) {
 const action=rabbitActionAt(rabbit,tick);
 if(!route||action!=="forage")return {code:rabbit.code,action,position:rabbit.position,yaw:legacyYaw(rabbit.code),phase:"home" as const};
 const intent=rabbitForageIntentAt(rabbit,route,tick);
 return rabbitAtForagePortion(rabbit,route,intent.portion,intent.phase);
}
export function rabbitForageStateAt(rabbit:Rabbit,tick:number,certificate:RabbitForageCertificate|null=certificates[rabbit.code]??null){
 return rabbitStateOnCertifiedRoute(rabbit,tick,certifiedRoute(rabbit,certificate));
}
export type RabbitForageState=ReturnType<typeof rabbitForageStateAt>;
