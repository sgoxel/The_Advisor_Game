import {livingWindowContains} from "./living-schedule-window.ts";
import {localDayIndex,localSecondOfDay} from "./clock.ts";
import {enuToPosition,type CanonicalPosition} from "./planet.ts";

type Offset=Readonly<{east:number;north:number;up:number}>;
export type PigeonRoost=Readonly<{
  placeCode:string; featureCode:string; origin:CanonicalPosition;
  widthM:number; depthM:number; yawRad:number;
}>;
/** Return the top of an actual known obstacle at this position. An unknown
 * air column is null, not "clear". Roof support and terrain use the same datum. */
type ObstacleAt=(position:CanonicalPosition)=>number|null;
export type Pigeon=Readonly<{code:string;across:number;along:number;rangeM:number;liftM:number}>;
export type PigeonFlock=Readonly<{code:string;roost:PigeonRoost;members:readonly Pigeon[]}>;
export const PIGEON_NATIVE_FLIGHT_SECONDS=12, PIGEON_FLIGHT_SEGMENTS=48;
const SLOT=.57, EDGE=.25, FLIGHT=PIGEON_NATIVE_FLIGHT_SECONDS, CYCLE=150, AIR_SAMPLES=PIGEON_FLIGHT_SEGMENTS, EPS=.015;
const SLOTS=[[1,1],[1,-1],[-1,1],[-1,-1]] as const;

function digest(s:string){
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return h>>>0;
}

function atLocal(roost:PigeonRoost,x:number,z:number,up:number):Offset{
  const c=Math.cos(roost.yawRad),s=Math.sin(roost.yawRad);
  return {east:x*c+z*s,north:x*s-z*c,up};
}

/** Distinct corners lead into distinct flight sectors. The small crosswind
 * arc gives each bird a turn without cutting across another roost lane. */
function trajectory(roost:PigeonRoost,bird:Pigeon,p:number):Offset {
  const flight=Math.sin(Math.PI*p), drift=.55*flight*Math.sin(2*Math.PI*p),
    range=bird.rangeM*flight/Math.SQRT2,
    x=bird.across*(SLOT+range)-bird.along*drift,
    z=bird.along*(SLOT+range)+bird.across*drift;
  return atLocal(roost,x,z,bird.liftM*flight);
}

function position(roost:PigeonRoost,offset:Offset):CanonicalPosition {
  const point=enuToPosition({...offset,up:0},roost.origin);
  return {...point,elevation:roost.origin.elevation+offset.up};
}

export function resolvePigeonFlock(roost:PigeonRoost,obstacleAt:ObstacleAt,
  certifies?:(a:CanonicalPosition,b:CanonicalPosition)=>boolean):PigeonFlock|null {
  const {origin,placeCode,featureCode,widthM,depthM,yawRad}=roost;
  if(!placeCode || !featureCode || ![origin.lon,origin.lat,origin.elevation,widthM,depthM,yawRad].every(Number.isFinite) ||
    Math.abs(origin.lon)>Math.PI || Math.abs(origin.lat)>=Math.PI/2 ||
    Math.min(widthM,depthM)<2*(SLOT+EDGE)) return null;
  const code=`${placeCode}/FAUNA/PIGEONS/${encodeURIComponent(featureCode)}`,
    count=3+digest(code+"/COUNT")%2,members:Pigeon[]=[];
  for(const [a,b] of SLOTS){
    const id=`${code}/${a+1}/${b+1}`,h=digest(id);
    const member:Pigeon={code:id,across:a,along:b,rangeM:4.8+(h%9)*.1,liftM:2.6+((h>>>9)%8)*.1};
    let clear=true,previous:CanonicalPosition|undefined;
    for(let j=0;j<=AIR_SAMPLES;j++){
      const q=position(roost,trajectory(roost,member,j/AIR_SAMPLES)),obstacle=obstacleAt(q);
      if((previous && certifies && !certifies(previous,q)) || obstacle===null || !Number.isFinite(obstacle) ||
        (j===0||j===AIR_SAMPLES ? Math.abs(q.elevation-obstacle)>EPS : obstacle+EPS>=q.elevation)){
        clear=false;break;
      }
      previous=q;
    }
    if(!clear)continue;
    members.push(Object.freeze(member));
    if(members.length===count)return Object.freeze({code,
      roost:Object.freeze({...roost,origin:Object.freeze({...origin})}),members:Object.freeze(members)});
  }
  return null;
}

export type PigeonFlightAction="perch"|"takeoff"|"fly"|"land";

/** Evaluate the exact certified arc, not a chord replacement over roofs. */
export function pigeonAtFlightProgress(flock:PigeonFlock,bird:Pigeon,progress:number,action:PigeonFlightAction){
  const r=flock.roost,state=trajectory(r,bird,progress);
  const a=trajectory(r,bird,Math.max(0,progress-.001)),b=trajectory(r,bird,Math.min(1,progress+.001));
  return {code:bird.code,position:position(r,state),action,
    bearing:Math.atan2(b.east-a.east,b.north-a.north)};
}

export function pigeonFlightAction(progress:number):PigeonFlightAction {
  return progress<2/FLIGHT?"takeoff":progress>=(FLIGHT-2)/FLIGHT?"land":"fly";
}

export function pigeonFlightIntents(flock:PigeonFlock,tick:number){
  if(!Number.isSafeInteger(tick)||tick<0)throw new RangeError("Expected a non-negative Fantasy tick");
  const r=flock.roost,day=localDayIndex(tick,r.origin.lon),second=localSecondOfDay(tick,r.origin.lon);
  const daylight=second>=7*3600 && second<18*3600,phase=second% CYCLE;
  return flock.members.map(bird=>{
    const depart=15+digest(`${bird.code}/${day}/DEPART`)%91,
      elapsed=phase-depart,airborne=daylight && livingWindowContains(elapsed,0,FLIGHT);
    return {airborne,progress:airborne?elapsed/FLIGHT:0};
  });
}

/** Native flight remains absolute Fantasy Time and independent of the camera. */
export function pigeonsAt(flock:PigeonFlock,tick:number){
  return pigeonFlightIntents(flock,tick).map(({airborne,progress},i)=>
    pigeonAtFlightProgress(flock,flock.members[i],progress,airborne?pigeonFlightAction(progress):"perch"));
}
