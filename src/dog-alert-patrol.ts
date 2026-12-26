import {DOG_WALK_MPS,dogPresentationAtDistance,type DomesticDog} from "./domestic-dog.ts";
/** Extra owner-local alert patrol only along the existing fully certified
 * frontage lane. No geometry discovery, new household, transform or route.
 * Caller begins only at the authoritative stationary home cursor and keeps
 * it until it returns. Caller must never snap to a different native schedule. */
export function createOwnedDogAlertPatrol(dog:DomesticDog){
 const lane=dog.lane,last=lane.at(-1),len=last?.distance??0;
 if(!dog.code||!dog.homeId||!dog.ownerId||lane.length<2||len<3||len>45||lane[0].distance!==0||!lane.every((q,i)=>[q.x,q.z,q.elevation,q.distance].every(Number.isFinite)&&(i===0||q.distance>lane[i-1].distance)))return null;
 let cursor=0,phase:"home"|"outbound"|"returning"="home",armed=true;
 const read=()=>({distanceM:cursor,phase,active:phase!=="home",...dogPresentationAtDistance(dog,cursor,phase)});
 return {read,step(elapsedSeconds:number,alert:boolean,current:DomesticDog,nativeHome:boolean,certified:boolean){
  if(!Number.isFinite(elapsedSeconds)||elapsedSeconds<0)throw new RangeError("invalid patrol elapsed time");
  // Exact receipt object and lawful installed lane are supplied by owner.
  // If either changes no additional pose is authorized, not even a guessed return.
  if(current!==dog||!certified)return null;
  if(!alert)armed=true;
  if(phase==="home"){
   if(!armed||!alert||!nativeHome)return read();
   armed=false;phase="outbound";
  }
  if(phase==="outbound"&&!alert)phase="returning";
  const step=DOG_WALK_MPS*Math.min(.25,elapsedSeconds);
  if(phase==="outbound"){
   cursor=Math.min(len,cursor+step);if(cursor===len)phase="returning";
  }else{
   cursor=Math.max(0,cursor-step);if(cursor===0)phase="home";
  }
  return read();
 }};
}
