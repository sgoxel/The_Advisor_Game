import {roadDistanceAt,type Road,type Place} from "./geography.ts";
import {marketPropRecipe,seededMarketPropRecipe,type MarketPropKind} from "./market-prop-art.ts";
import {metresToSource,sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {ROAD_SHOULDER_M,roadWidthM} from "./road-dimensions.ts";
import {visibleSettlementStreetSegments,type SettlementExteriorPlan} from "./settlement-exterior.ts";
import {GENERATOR_VERSION,finalSurfaceAt,finalSurfaceLocalSlopeAt,tileForPosition,type featuresFor,type Tile} from "./world.ts";

type Point=Readonly<{x:number;z:number}>;
type Feature=ReturnType<typeof featuresFor>[number];
type GeometryWindow=Readonly<{mesh:Readonly<{indices:ArrayLike<number>;positions:ArrayLike<number>}>;start:number;end:number}>;
type TileExtent=Pick<Tile,"minX"|"minZ"|"size"|"level"|"key">;
type SquareProfile=Readonly<{civic:boolean;stalls:number;cafeSide:-1|1;decks:0|1|2}>;
export type TownSquareProp=Readonly<Point & {
 id:string;owner:string;zone:"square"|"verge";model:Readonly<{family:"market";kind:MarketPropKind;variant:0|1}>;
 y:number;yaw:number;footY:number;key:string;
}>;
const MAX_NATIVE_TRIANGLES=16_000,PAVEMENT=1.8;
const FINISH=.07,FLOOR_MATCH=.003;
const PERIMETER=1.10,MAIN_ROUTE=1.05;
const SOLID_BUFFER=.24;
const MAX_SQUARE=4;
const scopePlaceId="0/0/1",scopeSeed="ADVISOR-0126-ALDERWICK";
const finite=(...n:number[])=>n.every(Number.isFinite);
const sq=(x:number)=>x*x;
function frame(origin:Point,yaw=0){
 const m=sourceUnitsPerMetreAt(origin.z),c=Math.cos(yaw),s=Math.sin(yaw);
 return {
  local(p:Point){const x=wrapSourceX(p.x-origin.x)/m.x,z=(p.z-origin.z)/m.z;return {x:x*c-z*s,z:x*s+z*c};},
  source(x:number,z:number){return {x:wrapSourceX(origin.x+(x*c+z*s)*m.x),z:origin.z+(-x*s+z*c)*m.z};},
 };
}
const ownerKey=(seed:string,plan:SettlementExteriorPlan,tail:string)=>`${seed}/${GENERATOR_VERSION}/F/${plan.placeId}/${tail}`;
export function isNativeTownSquareOwner(seed:string,plan:SettlementExteriorPlan,f:Feature){
 if(seed!==scopeSeed||plan.placeId!==scopePlaceId||plan.kind!=="city"||
   !plan.placeCode.startsWith(seed+"/")||f.kind!=="park"||f.label!=="square"||f.fpsSupplement||
   f.code!==ownerKey(seed,plan,`${plan.placeCode}/PLOT/PARK/SQUARE`)||
   !finite(f.x,f.z,f.y,f.yawRad??NaN,f.widthM??NaN,f.depthM??NaN)||f.widthM!<24||f.depthM!<18)return false;
 const plot=plan.plots.find(p=>p.kind==="park"&&p.park==="square"&&p.id===`${plan.placeCode}/PLOT/PARK/SQUARE`);
 return !!plot&&plot.parkShape===f.parkShape&&Math.abs(plot.yawRad-f.yawRad!)<=1e-9&&
   Math.abs(plot.width*M-f.widthM!)<=.011&&Math.abs(plot.depth*M-f.depthM!)<=.011&&
   plot.candidates.some(p=>Math.abs(wrapSourceX(p.x-f.x))<.000001&&Math.abs(p.z-f.z)<.000001);
}
function row(seed:string,owner:string,zone:TownSquareProp["zone"],key:string,kind:MarketPropKind,p:Point,footY:number,yaw:number):TownSquareProp{
 const recipe=seededMarketPropRecipe(kind,seed,owner,Array.from(key).reduce((v,c)=>Math.imul(v^c.charCodeAt(0),16777619),2166136261));
 return {...p,id:JSON.stringify([seed,owner,"civic-pack-v1",key]),owner,zone,key,
  model:{family:"market",kind,variant:recipe.variant},footY,y:footY+recipe.sizeM[1]*.5,yaw};
}
type Vertex=Point&{y:number};
type Triangle=readonly [Vertex,Vertex,Vertex];
function visitWindow(w:GeometryWindow,local:(p:Point)=>Point,tile:TileExtent,visit:(t:Triangle)=>void){
 const {start,end,mesh:{indices,positions}}=w;
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>indices.length||end<=start||start%3||end%3||
    (end-start)/3>MAX_NATIVE_TRIANGLES||positions.length%3)return false;
 const tileX=tile.minX+tile.size/2,tileZ=tile.minZ+tile.size/2;
 const vertex=(j:number)=>{
  if(j*3+2>=positions.length)return;
  const x=positions[j*3],y=positions[j*3+1]*M,z=positions[j*3+2];
  if(!finite(x,y,z))return;
  return {...local({x:wrapSourceX(tileX+x),z:tileZ+z}),y};
 };
 for(let i=start;i<end;i+=3){
  const a=vertex(indices[i]),b=vertex(indices[i+1]),c=vertex(indices[i+2]);if(!a||!b||!c)return false;
  visit([a,b,c]);
 }
 return true;
}
const low=(t:Triangle,key:keyof Vertex)=>Math.min(...t.map(p=>p[key]));
const high=(t:Triangle,key:keyof Vertex)=>Math.max(...t.map(p=>p[key]));
const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
function onTriangle(p:Point,[a,b,c]:Triangle){
 if(Math.abs(cross(a,b,c))<1e-8)return false;
 const u=cross(a,b,p),v=cross(b,c,p),w=cross(c,a,p),eps=1e-5;
 return Math.min(u,v,w)>=-eps||Math.max(u,v,w)<=eps;
}
function footprint(x:number,z:number,w:number,d:number,yaw:number){
 const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw)),hx=(c*w+s*d)/2,hz=(s*w+c*d)/2;
 return {x,z,hx,hz};
}
function samples(b:ReturnType<typeof footprint>){
 return [-1,0,1].flatMap(i=>[-1,0,1].map(j=>({x:b.x+i*b.hx,z:b.z+j*b.hz})));
}
type Box=Readonly<{x0:number;x1:number;z0:number;z1:number;y0:number;y1:number}>;
const overlaps=(b:ReturnType<typeof footprint>,q:Box,margin:number)=>
 b.x+b.hx+margin>q.x0&&b.x-b.hx-margin<q.x1&&b.z+b.hz+margin>q.z0&&b.z-b.hz-margin<q.z1;
type SquareInput=Readonly<{seed:string;plan:SettlementExteriorPlan;feature:Feature;tile:TileExtent;
 program:SquareProfile;paving:GeometryWindow;furnishings:GeometryWindow;
 /** Optional installed-obstacle or extra support veto. */
 veto?:(x:number,z:number)=>boolean;
}>;
/** Native square owner only. No copies of geometry packets, nor a floor guessed
 * from feature height: acceptance uses the actual nine emitted paver probes. */
export function nativeTownSquareDressing(input:SquareInput):readonly TownSquareProp[]{
 const {seed,plan,feature:f,tile,paving,furnishings,program,veto}=input;
 if(!isNativeTownSquareOwner(seed,plan,f)||tile.level!==17||tile.size!==2||tile.key!==tileForPosition(f.x,f.z,17).key||
    !program.civic||!Number.isInteger(program.stalls)||program.stalls<0||program.stalls>4||
    ![-1,1].includes(program.cafeSide)||![0,1,2].includes(program.decks))return [];
 const F=frame(f,f.yawRad!),top:Triangle[]=[],boxes:Box[]=[],expected=f.y+FINISH;
 if(!visitWindow(paving,F.local,tile,t=>{if(t.every(p=>Math.abs(p.y-expected)<=FLOOR_MATCH)&&
   Math.abs(cross(...t))>1e-6)top.push(t);})||!top.length||top.length>32)return [];
 // Store only bounded AABBs from this one stock furniture layer. Horizontal
 // floor seams are ignored; any swept footprint near solid art is refused.
 if(!visitWindow(furnishings,F.local,tile,t=>{
   const y0=low(t,"y"),y1=high(t,"y");
   if(y1>expected+.025&&y0<expected+2.6)boxes.push({x0:low(t,"x"),x1:high(t,"x"),z0:low(t,"z"),z1:high(t,"z"),y0,y1});
 })||!boxes.length)return [];
 const W=f.widthM!/2,D=f.depthM!/2,market=-program.cafeSide,
   anchors:ReadonlyArray<Readonly<{key:string;kind:MarketPropKind;heading:number;points:readonly (readonly [number,number])[]}>>=[
    ...(program.stalls?[{key:"market/empty-basket/rear",kind:"woven-basket" as const,heading:0,
     points:[[market*(W-3),-D+2.75],[market*(W-4.7),-D+2.2],[market*(W-3.15),-D+4.4],[market*(W-6.4),-D+2.22]] as const},
     {key:"market/empty-basket/side",kind:"woven-basket" as const,heading:Math.PI/2*market,
      points:[[market*(W-2.42),-D*.32],[market*(W-2.8),-D*.56],[market*(W-2.45),D*.34],[market*(W-4),-D*.42]] as const}]:[]),
    {key:"civic/seating/outer",kind:"street-bench",heading:Math.PI/2*market,
      points:[[market*(W-2.3),D*.49],[market*(W-4.2),D*.62],[market*(W-2.8),D*.72],[-market*(W-2.85),D*.32]]},
    {key:"civic/notice/approach",kind:"street-sign",heading:Math.PI,
      points:[[-market*W*.48,D-2.3],[market*W*.38,D-2.1],[-market*W*.52,D-3.8],[market*W*.60,D-2.9]]}
   ];
 const placed:TownSquareProp[]=[],used:Box[]=[];
 for(const a of anchors){
  if(placed.length>=MAX_SQUARE)break;
  const recipe=marketPropRecipe(a.kind,0);
  const [w,h,d]=recipe.sizeM;
  for(const [x,z] of a.points){
   const b=footprint(x,z,w,d,a.heading),pts=samples(b);
   if(Math.abs(x)-b.hx<MAIN_ROUTE||Math.abs(z)-b.hz<MAIN_ROUTE||
     Math.abs(x)+b.hx>W-PERIMETER||Math.abs(z)+b.hz>D-PERIMETER||
     boxes.some(q=>q.y0<expected+h+.14&&overlaps(b,q,SOLID_BUFFER))||
     used.some(q=>overlaps(b,q,.58))||
     pts.some(p=>{
      if(!top.some(t=>onTriangle(p,t)))return true;
      const q=F.source(p.x,p.z),s=finalSurfaceAt(q.x,q.z);
      return !s.walkable||s.water.kind!=="none"||s.deckHeight!==null||s.reservedUse!==plan.placeCode||veto?.(q.x,q.z);
     }))continue;
   const support=top.find(t=>onTriangle(b,t))![0].y; // flat stock paving, not terrain or an upturned kerb.
   const q=F.source(x,z);
   used.push({x0:x-b.hx,x1:x+b.hx,z0:z-b.hz,z1:z+b.hz,y0:support,y1:support+h});
   placed.push(row(seed,f.code,"square",a.key,a.kind,q,support,f.yawRad!+a.heading)); break;
  }
 }
 return placed;
}

const measured=(f:Feature)=>[f.widthM??(f.footprintWidth??0)*M,f.depthM??(f.footprintDepth??f.length??0)*M] as const;
const distanceFrom=(p:Point,f:Feature,margin:number)=>{
 const q=frame(f,f.yawRad??0).local(p),[w,d]=measured(f);
 return w&&d?Math.hypot(Math.max(0,Math.abs(q.x)-w/2-margin),Math.max(0,Math.abs(q.z)-d/2-margin)):
  Math.hypot(q.x,q.z)-margin;
};
type VergeInput=Readonly<{seed:string;place:Place;plan:SettlementExteriorPlan;square:Feature;street:Feature;tile:TileExtent;
 /** Complete public route/parcel/fixture survey covering the bay with a 25m margin. */
 survey:Readonly<{tile:TileExtent;features:readonly Feature[]}>;
 roads:readonly Road[];
 additionalClearance?:(p:Point,radiusM:number)=>boolean;
}>;
/** One compact object per genuine selected native segment, outside the full
 * sidewalk. Neighboring road/path/gate/building authority always wins. */
export function nativeSquareStreetVerge(input:VergeInput):readonly TownSquareProp[]{
 const {seed,place,plan,square,street,tile,survey,roads,additionalClearance}=input;
 if(!isNativeTownSquareOwner(seed,plan,square)||place.id!==plan.placeId||place.code!==plan.placeCode||tile.level!==17||tile.size!==2||
   tile.key!==tileForPosition(street.x,street.z,17).key||street.kind!=="street"||street.fpsSupplement||
   !finite(street.x,street.z,street.yawRad??NaN,street.pavementWidth??NaN)||
   Math.abs(street.pavementWidth!*M-PAVEMENT)>.01||!roads.length||survey.tile.level!==13||survey.tile.size!==32||
   survey.features.length>5000||!survey.features.some(f=>f.code===square.code&&f.x===square.x&&f.z===square.z)||
   !survey.features.some(f=>f.code===street.code&&f.x===street.x&&f.z===street.z))return [];
 const squareFrame=frame(square),dist=(p:Point)=>{const q=squareFrame.local(p);return Math.hypot(q.x,q.z);};
 if(dist(street)>37)return [];
 const nearby=survey.features.filter(f=>dist(f)<68);
 for(const i of [0,7]){
  const st=plan.streets[i]; if(!st||!street.code.includes(`/${st.id}`)||!Number.isFinite(st.width)||st.width<=0)continue;
  // Single intended segment per route: closest real, full native segment to
  // the plaza. This avoids repeated scatter down a 1 km market street.
  const candidates:Readonly<{feature:Feature;a:Point;b:Point;len:number}>[]=[];
  for(let index=1;index<st.points.length;index++){
   if(st.sharedSegments?.includes(index))continue;
   const segments=visibleSettlementStreetSegments(place,plan,st.points[index-1],st.points[index]);
   for(const [part,[a,b]] of segments.entries()){
    const prefix=ownerKey(seed,plan,`street/${index}/${st.id}${segments.length>1?`/part/${part}`:""}`);
    const f=nearby.find(f=>f.kind==="street"&&f.code===prefix);
    if(!f||dist(f)>37||Math.abs(st.width-f.footprintWidth!)>1e-8)continue;
    const c=squareFrame.local(a),d=squareFrame.local(b),cent=squareFrame.local(f),len=Math.hypot(d.x-c.x,d.z-c.z);
    if(len>=8&&len<=25&&Math.hypot(cent.x-(c.x+d.x)/2,cent.z-(c.z+d.z)/2)<.008)candidates.push({feature:f,a,b,len});
   }
  }
  // Precedent for this pilot: no unsupported guessed segment, no forced
  // occupancy of the nearest segment. Search two adjacent native options max.
  const slots=candidates.sort((a,b)=>dist(a.feature)-dist(b.feature)||(a.feature.code<b.feature.code?-1:1)).slice(0,2);
  if(!slots.some(s=>s.feature.code===street.code))continue;
  for(const slot of slots){
   const U=frame(slot.feature),B=U.local(slot.b),A=U.local(slot.a),len=Math.hypot(B.x-A.x,B.z-A.z),ux=(B.x-A.x)/len,uz=(B.z-A.z)/len;
   const nearbyRoads=roads.filter(r=>r.maxZ>=square.z-metresToSource(75)&&r.minZ<=square.z+metresToSource(75));
   const paver=st.width*M/2+PAVEMENT;
   /** Include visible ends, crossing roadway, exact plaza outline reservation,
    * leaves, gates and all furniture. Size-aware radius guards full footprint. */
   for(const side of [1,-1])for(const phase of [.50,.63,.37]){
    const kind=i===0?"street-bench":"street-sign", [w,,d]=marketPropRecipe(kind,0).sizeM,
      r=Math.hypot(w/2,d/2)+.20,offset=paver+r+.46;
    const p=U.source(A.x+(B.x-A.x)*phase-uz*offset*side,A.z+(B.z-A.z)*phase+ux*offset*side);
    const fp=frame(p),clear=survey.tile,x=wrapSourceX(p.x-clear.minX),m=sourceUnitsPerMetreAt(p.z);
    if(Math.min(x,clear.size-x)<25*m.x||Math.min(p.z-clear.minZ,clear.minZ+clear.size-p.z)<25*m.z||
       plan.gates.some(g=>{const q=fp.local(g);return Math.hypot(q.x,q.z)<10+r;})||
       nearbyRoads.some(q=>{
        const limit=metresToSource(roadWidthM(q)/2+ROAD_SHOULDER_M+PAVEMENT+r+.45);
        return roadDistanceAt(p.x,p.z,q,limit)<limit;
       })||nearby.some(f=>{
        if(f.code===slot.feature.code||f.fpsSupplement)return false;
        if(f.kind==="street"){
         const ff=frame(f,f.yawRad??0).local(p);
         const w=(f.footprintWidth??0)*M/2+(f.pavementWidth??0)*M;
         return w>0&&Math.hypot(Math.max(0,Math.abs(ff.x)-w),Math.max(0,Math.abs(ff.z)-(f.length??0)*M/2))<=r+.42;
        }
        if(f.kind==="gate")return distanceFrom(p,f,9)<=r;
        if(f.kind==="street-joint")return distanceFrom(p,f,Math.max(2.6,(f.footprintWidth??0)*M*.5+PAVEMENT+.6))<=r;
        if(f.entranceX!==undefined&&f.entranceZ!==undefined){
         const q=fp.local({x:f.entranceX,z:f.entranceZ});if(Math.hypot(q.x,q.z)<2.3+r)return true;
        }
        const margin=f.kind==="path"?1.2:f.kind==="park"?1.6:f.service==="market"||f.service==="inn"?4.5:
         f.kind==="residence"||f.kind==="service"?1.25:1;
        return distanceFrom(p,f,margin)<=r;
       })||additionalClearance?.(p,r)===false)continue;
    const yaw=Math.atan2(uz*side,-ux*side), b=footprint(0,0,w,d,yaw);
    const support=samples(b).map(({x,z})=>{
      const q=fp.source(x,z),a=finalSurfaceAt(q.x,q.z),s=finalSurfaceLocalSlopeAt(q.x,q.z);
      return a.walkable&&a.traversal==="open"&&a.water.kind==="none"&&a.deckHeight===null&&
       a.reservedUse===plan.placeCode&&finite(a.groundHeight,s)&&s<=.10?a.groundHeight:NaN;
    });
    if(!support.every(Number.isFinite)||Math.max(...support)-Math.min(...support)>.04)continue;
    return slot.feature.code===street.code?[row(seed,street.code,"verge",`public-furnishing/${i}`,kind,p,Math.min(...support),yaw)]:[];
   }
  }
 }
 return [];
}
