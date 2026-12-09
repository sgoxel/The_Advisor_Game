import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {localSecondOfDay} from "./clock.ts";
import {enuToPosition,greatCircleDistance,type CanonicalPosition} from "./planet.ts";
import {rabbitActionAt,type Rabbit} from "./rabbit-warren.ts";

type Route=Readonly<{knots:readonly CanonicalPosition[];east:number;north:number;yaw:number;duration:number}>;
export type RabbitForageCertificate=Readonly<{
  seed:string;foundation:string;code:string;route:Route;
}>;
declare const __RABBIT_NATIVE_ROUTES__: Readonly<Record<string,RabbitForageCertificate>>|undefined;
const certificates=typeof __RABBIT_NATIVE_ROUTES__==="object"?__RABBIT_NATIVE_ROUTES__:{};
export const hasRabbitForageCertificates=Object.keys(certificates).length>0;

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
export function rabbitForageStateAt(rabbit:Rabbit,tick:number,certificate:RabbitForageCertificate|null=certificates[rabbit.code]??null){
 const action=rabbitActionAt(rabbit,tick),world=certificate?.seed===WORLD_SEED&&certificate.foundation===WORLD_FOUNDATION_VERSION;
 const route=world&&certificate.code===rabbit.code&&certificate.route.knots.length===31&&
   sameCertifiedAnchor(rabbit.position,certificate.route.knots[0])?certificate.route:null;
 const idle={code:rabbit.code,action,position:rabbit.position,yaw:legacyYaw(rabbit.code),phase:"home" as const};
 if(!route||action!=="forage")return idle;
 const second=localSecondOfDay(tick,rabbit.position.lon)+digest(rabbit.code)%601-300;
 const from=second<8*3600?5*3600:16*3600,until=second<8*3600?8*3600:20*3600;
 const out=second-from,remaining=until-second;
 const phase=out<route.duration?"outbound" as const:remaining<=route.duration?"inbound" as const:"feeding" as const;
 const fraction=Math.min(out,remaining,route.duration)/route.duration;
 const j=(route.knots.length-1)*fraction,i=Math.min(route.knots.length-2,Math.floor(j)),alpha=j-i;
 const y=route.knots[i].elevation*(1-alpha)+route.knots[i+1].elevation*alpha;
 const p=enuToPosition({east:route.east*fraction,north:route.north*fraction,up:0},rabbit.position);
 return {code:rabbit.code,action,phase,position:fraction>0?{lon:p.lon,lat:p.lat,elevation:y}:rabbit.position,
   yaw:phase==="inbound"?(route.yaw+180)%360:route.yaw};
}
export type RabbitForageState=ReturnType<typeof rabbitForageStateAt>;
