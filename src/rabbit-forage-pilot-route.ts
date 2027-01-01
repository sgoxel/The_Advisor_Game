import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import {canonicalCell,enuToPosition,lonLatToSource, type CanonicalPosition} from "./planet.ts";
import {isRabbitHabitat,RABBIT_TERRITORY_LEVEL,type Rabbit,type RabbitSite} from "./rabbit-warren.ts";

/** Versioned bounded native-route pilot; never changes canonical warren ownership.
 * The bound territory and existing slots are the witnessed owners only. Route
 * position/angle come from the current owner and #859's first SEED heading.
 */
export const FORAGE_CERT_OWNER="ADVISOR-0126-ALDERWICK/PLANET/v5/F5/L12/2264/3655/WILD/rabbits/HERD/0/8";
export const FORAGE_CERT_SIBLING=FORAGE_CERT_OWNER.replace(/\/8$/, "/3");
export const KERRAN_RABBIT_SEED="ADVISOR-0126-KERRAN";
export const KERRAN_RABBIT_FORAGE_OWNER="ADVISOR-0126-KERRAN/PLANET/v5/F3/L12/73/2632/WILD/rabbits/HERD/0/0";
// Locator selects an existing SEED territory. It is not a rabbit position.
export const KERRAN_RABBIT_WARREN={lat:-0.7825958627504461,lon:-1.2829157858514952};
const STEP=.25,STEPS=30,MAX_GRADE=Math.tan(25*Math.PI/180);
export function rabbitForageDigest(value:string){
 let h=2166136261;
 for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);
 return h>>>0;
}
export function deriveRabbitForagePilotRoute(rabbit:Rabbit, territory:string,sample:(p:CanonicalPosition)=>RabbitSite,
 road:(a:ReturnType<typeof lonLatToSource>,b:ReturnType<typeof lonLatToSource>)=>boolean){
 const authorized= WORLD_SEED===KERRAN_RABBIT_SEED ? rabbit.code===KERRAN_RABBIT_FORAGE_OWNER
   : rabbit.code===FORAGE_CERT_OWNER || rabbit.code===FORAGE_CERT_SIBLING;
 return authorized?deriveRabbitForageCandidate(rabbit,territory,sample,road):null;
}

/** A proposed local lane only, never an admission or a render certificate.
 * The caller must verify actual emitted support and collision before use. */
export function deriveRabbitForageCandidate(rabbit:Rabbit, territory:string,sample:(p:CanonicalPosition)=>RabbitSite,
 road:(a:ReturnType<typeof lonLatToSource>,b:ReturnType<typeof lonLatToSource>)=>boolean){
 if(!rabbit.code.startsWith(territory+"/WILD/")||!isRabbitHabitat(sample(rabbit.position))||
    canonicalCell(rabbit.position.lon,rabbit.position.lat,RABBIT_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id!==territory)return null;
 const degrees=rabbitForageDigest(rabbit.code+"/FORAGE")%360, bearing=degrees*Math.PI/180;
 const e=Math.sin(bearing),n=Math.cos(bearing),knots:CanonicalPosition[]=[rabbit.position];
 for(let i=1;i<=STEPS;i++){
   const p=enuToPosition({east:e*STEP*i,north:n*STEP*i,up:0},rabbit.position),prior=knots[i-1],s=sample(p);
   if(canonicalCell(p.lon,p.lat,RABBIT_TERRITORY_LEVEL,WORLD_SEED,WORLD_FOUNDATION_VERSION).id!==territory||
     !isRabbitHabitat(s)||Math.abs(s.elevation-prior.elevation)>MAX_GRADE*STEP||
     !road(lonLatToSource(prior.lon,prior.lat),lonLatToSource(p.lon,p.lat)))return null;
   knots.push(Object.freeze({lon:p.lon,lat:p.lat,elevation:s.elevation}));
 }
 return Object.freeze({knots:Object.freeze(knots),east:e*STEP*STEPS,north:n*STEP*STEPS,yaw:(540-degrees)%360,duration:240});
}
