import {residenceDressingRecipe} from "./residence-dressing-art.ts";
import {residenceDressingRooms} from "./residence-dressing-stream.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {windowSkySource,type ResidenceWindowSky,type WindowDirectAperture} from "./residence-window-skylight.ts";
import {WINDOW_CONTACT_LIMIT,type WindowContactShadow} from "./residence-window-contact-shadow.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";

type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type V=readonly [number,number,number];
const MARGIN=.065; // .045m ordinary frame plus .020m jamb/roundoff allowance
const finite=(v:readonly number[])=>v.every(Number.isFinite);
const near=(a:number,b:number,tol=.002)=>Math.abs(a-b)<=tol;

/** A ray toward the sun must remain inside the same real rectangular reveal
 * at both of its wall faces. Its interior and exterior cross-sections are
 * convex, so this proves the complete thickness segment, not just pane hit. */
export function rayThroughDirectAperture(p:V,sun:V,a:WindowDirectAperture):boolean{
 if(!finite([...p,...sun,...a.inner,a.width,a.height,a.thickness])||!Number.isInteger(a.side)||a.side<0||a.side>3||
  a.thickness<=0||a.thickness>.65||a.width<=MARGIN*2||a.height<=MARGIN*2||sun[1]<=.025)return false;
 const faceAxis=a.side%2===0?2:0,along=faceAxis===0?2:0,sign=a.side===0||a.side===3?-1:1;
 const incidence=sun[faceAxis]*sign;if(incidence<=.035)return false;
 const inner=(a.inner[faceAxis]-p[faceAxis])/sun[faceAxis],outer=inner+a.thickness/incidence;
 if(inner<=.001||outer<=inner||outer>30)return false;
 for(const t of [inner,outer]){
  const across=p[along]+sun[along]*t-a.inner[along],height=p[1]+sun[1]*t-a.inner[1];
  if(Math.abs(across)>a.width/2-MARGIN||Math.abs(height)>a.height/2-MARGIN)return false;
 }
 return true;
}

/** CPU-only eligibility, never activates a renderer or changes a light. The
 * caller supplies the already admitted contact rows, exact current roster and
 * real sun direction in this room's metre axes. Other exterior occluders and
 * true mesh silhouette remain the native directional shadow renderer's job. */
export function windowDirectShadowIds(packet:Packet,source:ThemedWorldSource|undefined,current:ThemedWorldSource|undefined,
 sky:ResidenceWindowSky|undefined,contacts:readonly WindowContactShadow[],rows:readonly ThemedWorldProp[],towardSun:V,daylight:boolean):readonly string[]{
 if(!daylight||!source||!sky||!windowSkySource(source,current,sky)||sky.gain[0]<=0||
  !sky.apertureAuthority||sky.apertureAuthority.serial!==source.serial||sky.apertureAuthority.tileKey!==packet.tileKey||
  !sky.apertures?.length||sky.apertures.length>2||sky.apertures.length!==sky.panes.length||!finite(towardSun))return [];
 let owner:unknown;try{owner=JSON.parse(packet.portalKey)[1];}catch{return [];}
 if(owner!==sky.owner)return [];
 const len=Math.hypot(...towardSun);if(len<.95||len>1.05)return [];
 const sun=towardSun.map(v=>v/len) as unknown as V;if(sun[1]<=.025)return [];
 const room=residenceDressingRooms(packet,sky.owner).find(r=>r.key===sky.room);if(!room)return [];
 const [l,n,r,f]=room.rect,cx=(l+r)/2,cz=(n+f)/2,roof=packet.shell.floors[room.storey+1]?.yM!==undefined?
  packet.shell.floors[room.storey+1].yM-packet.shell.slabThicknessM:packet.shell.ceiling.yM,cy=(roof+room.floorYM)/2;
 const half:V=[(r-l)/2,(roof-room.floorYM)/2,(f-n)/2];
 if(!finite(half)||half.some((v,i)=>v<=0||v>5||!near(v,sky.half[i])))return [];
 // Aperture metadata must correspond exactly to this installed diffuse pane
 // and the current room boundary. Ordinary frontage can be inset by its wall.
 const panes=sky.apertures.filter((a,i)=>{
  const p=sky.panes[i],k=a.side%2===0?2:0,sign=a.side===0||a.side===3?-1:1;
  if(a.id!==sky.ids[i]||!finite([...a.inner,a.width,a.height,a.thickness])||!a.inner.every((v,j)=>near(v,p[j],j===1?.002:.032))||
    !Number.isInteger(a.side)||a.side<0||a.side>3||a.width<=MARGIN*2||a.height<=MARGIN*2||
    !near((a.width-.09)*(a.height-.09),p[3])||Math.abs(a.inner[1])+a.height/2>half[1]+.003||
    Math.abs(a.inner[k===0?2:0])+a.width/2>half[k===0?2:0]+.003)return false;
  const edge=half[k]-sign*a.inner[k];return edge>=-.036&&edge<=(a.side===0?a.thickness+.036:.036);
 });
 if(!panes.length)return [];
 const owned=new Set(source.props),admitted=new Set(rows),result=new Set<string>();
 for(const c of contacts.slice(0,WINDOW_CONTACT_LIMIT)){
  if(result.has(c.id)||!finite([...c.foot,...c.axis]))continue;
  if(source.props.filter(p=>p.id===c.id).length!==1||rows.filter(p=>p.id===c.id).length!==1)continue;
  const row=source.props.find(p=>p.id===c.id&&admitted.has(p));
  if(!row||!owned.has(row)||row.art.family!=="residence"||row.residenceLight||row.woodTabletopHost||
   row.scale!==undefined&&row.scale!==1||row.heightScale!==undefined&&row.heightScale!==1||!finite([row.x,row.y,row.z,row.yaw]))continue;
  const recipe=residenceDressingRecipe(row.art.kind,row.art.variant===0?"maintained":"worn");if(recipe.anchor!=="ground-center")continue;
  const [w,h,d]=recipe.sizeM,loc=packet.placement.fromWorld(row),[x,z,hw,hd]=c.foot,[fx,fz]=c.axis;
  if(!near(hw,w/2)||!near(hd,d/2)||!near(x,loc.acrossM-cx)||!near(z,loc.inwardM-cz)||
   Math.abs(loc.aboveFloorM-h/2-room.floorYM)>.045||!near(Math.hypot(fx,fz),1))continue;
  const scale=sourceUnitsPerMetreAt(row.z),ahead=packet.placement.fromWorld({x:row.x+Math.sin(row.yaw)*scale.x,y:row.y,z:row.z+Math.cos(row.yaw)*scale.z});
  const dx=ahead.acrossM-loc.acrossM,dz=ahead.inwardM-loc.inwardM,m=Math.hypot(dx,dz);
  if(!Number.isFinite(m)||m<.95||m>1.05||!near(dx/m,fx)||!near(dz/m,fz))continue;
  // The previously certified contact footprint is reused, not resurveyed.
  // Interior bounded recipe samples let the actual caster determine the
  // silhouette. Do not extrapolate a shadow from a floating/mounted object.
  const base=loc.aboveFloorM-h/2-cy;
  let reaches=false;
  for(const a of [-.75,0,.75])for(const b of [-.75,0,.75])for(const y of [.50,.92,.98]){
   const q:V=[x+a*hw*fz+b*hd*fx,base+h*y,z-a*hw*fx+b*hd*fz];
   if(q.some((v,i)=>Math.abs(v)>half[i]-.01))continue;
   if(panes.some(p=>rayThroughDirectAperture(q,sun,p)))reaches=true;
  }
  if(reaches)result.add(c.id);
 }
 return [...result];
}
