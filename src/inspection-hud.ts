import type {InspectionPose} from "./inspection-locomotion.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,type LonLat} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";

const DEG=180/Math.PI;
export const wrapHeading=(degrees:number)=>((degrees%360)+360)%360;
export function headingBetween(a:LonLat,b:LonLat):number{
  const d=b.lon-a.lon;
  return wrapHeading(Math.atan2(Math.sin(d)*Math.cos(b.lat),
    Math.cos(a.lat)*Math.sin(b.lat)-Math.sin(a.lat)*Math.cos(b.lat)*Math.cos(d))*DEG);
}
export function inspectionHudReading(frame:LocalRenderFrame,pose:InspectionPose){
  const {feet,yaw}=pose;
  const at=frame.renderToLonLat(feet.x/SCALE,feet.z/SCALE);
  // Horizontal projection of the very same forward ray used by the FPS camera.
  // Geographic bearing stays correct away from the render anchor and at longitude wrap.
  const ahead=frame.renderToLonLat((feet.x+Math.sin(yaw)*4)/SCALE,(feet.z-Math.cos(yaw)*4)/SCALE);
  const heading=headingBetween(at,ahead);
  const lat=at.lat*DEG,lon=at.lon*DEG;
  return {heading,position:`${Math.abs(lat).toFixed(6)}°${lat<0?"S":"N"}  ${Math.abs(lon).toFixed(6)}°${lon<0?"W":"E"}  ${feet.y.toFixed(1)} m`};
}
const cardinals=["N","NE","E","SE","S","SW","W","NW"];
export const headingLabel=(degree:number)=>{
  const d=wrapHeading(degree);
  return d%45===0?cardinals[d/45]:String(d);
};
export const RULER_SPAN=120, RULER_TRACK_SPAN=720;
export const rulerOffsetPercent=(heading:number)=>(wrapHeading(heading)+180)/RULER_TRACK_SPAN*100;
// The ruler consists of periodic labels spanning -180..540 degrees; the visible
// 120° strip is always well inside that track even at the seam. One translation
// moves precreated ticks; rounding the number never changes their actual position.
export function mountInspectionHud(seed:string){
  const doc=document, root=doc.createElement("aside");
  root.id="inspection-navigation-hud";root.hidden=true;root.setAttribute("aria-label","First-person navigation");
  const ruler=doc.createElement("div");ruler.className="inspection-compass-ruler";ruler.setAttribute("aria-hidden","true");
  const track=doc.createElement("div");track.className="inspection-compass-track";
  track.style.width=`${RULER_TRACK_SPAN/RULER_SPAN*100}%`;
  for(let degree=-180;degree<=540;degree+=15){
    const d=wrapHeading(degree),tick=doc.createElement("span");
    tick.className="inspection-compass-tick";
    tick.style.left=`${(degree+180)/RULER_TRACK_SPAN*100}%`;
    if(d%45===0||d%30===0){tick.classList.add("major");if(d%45===0)tick.classList.add("cardinal");tick.textContent=headingLabel(d);}
    track.append(tick);
  }
  ruler.append(track);
  const marker=doc.createElement("span");marker.className="inspection-compass-marker";
  ruler.append(marker);root.append(ruler);
  const heading=doc.createElement("div");heading.className="inspection-heading";
  const position=doc.createElement("div");position.className="inspection-position";
  const identity=doc.createElement("div");identity.className="inspection-seed";identity.textContent=`SEED ${seed}`;
  root.append(heading,position,identity);
  (doc.querySelector(".masthead")??doc.body).append(root);
  let lastPose:InspectionPose|undefined,lastFrame:LocalRenderFrame|undefined,lastRebase=-1,
    lastHeading=-1,lastHeadingLabel="",lastPosition="";
  return {
    update(frame:LocalRenderFrame,pose:InspectionPose){
      if(!root.hidden&&lastPose===pose&&lastFrame===frame&&lastRebase===frame.stats.rebases)return;
      root.hidden=false;lastPose=pose;lastFrame=frame;lastRebase=frame.stats.rebases;
      const reading=inspectionHudReading(frame,pose);
      const h=Math.round(reading.heading*4)/4;
      if(h!==lastHeading){
        lastHeading=h;
        track.style.transform=`translateX(-${rulerOffsetPercent(h)}%)`;
      }
      const label=`${String(Math.round(reading.heading)%360).padStart(3,"0")}° ${cardinals[Math.round(reading.heading/45)%8]}`;
      if(label!==lastHeadingLabel){lastHeadingLabel=label;heading.textContent=label;}
      if(reading.position!==lastPosition){lastPosition=reading.position;position.textContent=reading.position;}
    },
    hide(){if(!root.hidden)root.hidden=true;}
  };
}
