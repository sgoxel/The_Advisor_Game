import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {wrapSourceX,CANONICAL_METRES_PER_SOURCE_UNIT as M} from "./planet.ts";
import {ROAD_SHOULDER_M} from "./road-dimensions.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import {featuresFor,finalSurfaceAt,finalSurfaceLocalSlopeAt,intercityRoadFootprintClearance,tileForPosition,type Tile} from "./world.ts";
import {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {TileGeometry} from "./geometry-core.ts";
import type {StreetDressingReceipt} from "./street-themed-dressing.ts";

type Feature=ReturnType<typeof featuresFor>[number];
type Pt={x:number;z:number};
type Mesh=Readonly<{positions:ArrayLike<number>;indices:ArrayLike<number>}>;
type Window=Readonly<{start:number;end:number;mesh:Mesh}>;
const R=.55, MIN_EDGE=.65;
const [WIDTH,HEIGHT,DEPTH]=PROP_PHYSICS_PROFILES.barrel.sizeM;
const finite=(...values:number[])=>values.every(Number.isFinite);
type Access={path:Feature;end:Pt;carrier:string};
type Survey={accesses:Map<string,Access|null>;features:readonly Feature[]; byCode:ReadonlyMap<string,readonly Feature[]>;
 markets:readonly Feature[]; streetsByPlace:ReadonlyMap<string,readonly Feature[]>};
const cached=new Map<string,Survey|null>();
const metric=(p:Pt,f:Pt&{yawRad?:number})=>{
 const m=sourceUnitsPerMetreAt(f.z),x=wrapSourceX(p.x-f.x)/m.x,z=(p.z-f.z)/m.z,c=Math.cos(f.yawRad??0),s=Math.sin(f.yawRad??0);
 return {x:x*c-z*s,z:x*s+z*c};
};
const insert=(f:Pt&{yawRad?:number},x:number,z:number):Pt=>{
 const m=sourceUnitsPerMetreAt(f.z),c=Math.cos(f.yawRad??0),s=Math.sin(f.yawRad??0);
 return {x:wrapSourceX(f.x+(x*c+z*s)*m.x),z:f.z+(-x*s+z*c)*m.z};
};
const distance=(a:Pt,b:Pt)=>{const p=metric(a,b);return Math.hypot(p.x,p.z);};
const streetCode=(f:Feature)=>/^(.+\/F\/[^/]+\/[^/]+\/[^/]+)\/street\/\d+\/(.+)\/STREET\/[^/]+(?:\/part\/\d+)?$/.exec(f.code);
const streetPlace=(parts:RegExpExecArray)=>parts[1]+"/"+parts[2];
function survey(parent:Tile){
 if(cached.has(parent.key))return cached.get(parent.key);
 const features=featuresFor(parent,true);
 let result:Survey|null=null;
 if(features.length<=5_000){
  const byCode=new Map<string,Feature[]>(),markets:Feature[]=[],streetsByPlace=new Map<string,Feature[]>();
  const add=(map:Map<string,Feature[]>,key:string,f:Feature)=>{
   const entries=map.get(key);
   if(entries)entries.push(f);else map.set(key,[f]);
  };
  for(const f of features){
   if(f.fpsSupplement)continue;
   if(f.kind==="path"||f.kind==="street")add(byCode,f.code,f);
   if(f.kind==="service"&&f.service==="market")markets.push(f);
   if(f.kind==="street"){
    const parsed=streetCode(f);if(parsed)add(streetsByPlace,streetPlace(parsed),f);
   }
  }
  result={accesses:new Map(),features,byCode,markets,streetsByPlace};
 }
 cached.set(parent.key,result);
 if(cached.size>8)cached.delete(cached.keys().next().value!);
 return result;
}
const within=(p:Pt,t:Tile,m=0)=>{
 const u=sourceUnitsPerMetreAt(p.z),x=wrapSourceX(p.x-t.minX),z=p.z-t.minZ;
 return x>m*u.x&&x<t.size-m*u.x&&z>m*u.z&&z<t.size-m*u.z;
};
function away(p:Pt,f:Feature){
 const w=f.widthM??(f.footprintWidth??0)*M,d=f.depthM??(f.length??0)*M;
 if(!finite(f.x,f.z,w,d,f.yawRad??0))return false;
 if(f.kind==="gate")return distance(p,f)>10+R;
 if(f.kind==="street-joint")return distance(p,f)>Math.max(2.6,w/2+(f.pavementWidth??0)*M+.6)+R;
 if(f.kind==="tree"||f.kind==="roadside-tree")return distance(p,f)>.75+R;
 if(f.entranceX!==undefined&&f.entranceZ!==undefined&&distance(p,{x:f.entranceX,z:f.entranceZ})<2.3+R)return false;
 const q=metric(p,f),pad=f.kind==="path"?1.2:f.kind==="street"?.42+(f.pavementWidth??0)*M:
   f.service==="market"||f.service==="merchant"||f.service==="inn"?4.5:1.25;
 return Math.hypot(Math.max(0,Math.abs(q.x)-w/2-pad),Math.max(0,Math.abs(q.z)-d/2-pad))>R;
}
function at(mesh:Mesh,tile:Tile,p:Pt,i:number){
 const a=mesh.indices[i]*3,b=mesh.indices[i+1]*3,c=mesh.indices[i+2]*3,V=mesh.positions;
 if(![a,b,c].every(u=>Number.isSafeInteger(u)&&u>=0&&u+2<V.length))return NaN;
 const x=wrapSourceX(p.x-tile.minX-tile.size*.5)-V[a],z=p.z-tile.minZ-tile.size*.5-V[a+2],
  bx=V[b]-V[a],bz=V[b+2]-V[a+2],cx=V[c]-V[a],cz=V[c+2]-V[a+2],det=bx*cz-bz*cx;
 if(!finite(x,z,bx,bz,cx,cz,V[a+1],V[b+1],V[c+1]))return NaN;
 if(Math.abs(det)<1e-12)return;
 const u=(x*cz-z*cx)/det,v=(bx*z-bz*x)/det;
 return u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7?(V[a+1]+u*(V[b+1]-V[a+1])+v*(V[c+1]-V[a+1]))*M:undefined;
}
function pane(w:Window,tile:Tile,p:Pt){
 let top=-Infinity;
 for(let i=w.start;i<w.end;i+=3){const y=at(w.mesh,tile,p,i);if(y!==undefined)top=Math.max(top,y);}
 return top;
}
/** One stock barrel for one genuine merchant access, attached to the canonical
 * street packet and never drawn over guessed pavement or a second place. */
export function nativeMerchantVerge(input:Readonly<{
 seed:string;tile:Tile;street:Feature;paving:Window;stock:readonly Mesh[];existing:readonly Pt[];
}>):StreetDressingReceipt|undefined{
 const {seed,tile,street,paving,stock,existing}=input;
 const code=streetCode(street);
 if(!code||!code[1].startsWith(seed+"/")||!code[2].startsWith(seed+"/")||
  street.kind!=="street"||street.fpsSupplement||tile.level!==17||tile.size!==2||
  tileForPosition(street.x,street.z,17).key!==tile.key||
  !finite(street.x,street.z,street.y,street.yawRad??NaN,street.length??NaN,street.footprintWidth??NaN,street.pavementWidth??NaN)||
  street.length!*M<10||street.length!*M>24||Math.abs(street.pavementWidth!*M-1.8)>.003||
  !Number.isSafeInteger(paving.start)||!Number.isSafeInteger(paving.end)||paving.start<0||paving.end>paving.mesh.indices.length||
  paving.start%3||paving.end%3||paving.end-paving.start<6||paving.end-paving.start>2700||stock.length>8||
  !stock.includes(paving.mesh)||existing.length>200||stock.reduce((sum,m)=>sum+m.indices.length,0)>70_000)return;
 const parent=tileForPosition(street.x,street.z,13);
 if(!within(street,parent,33))return;
 const local=survey(parent);
 if(!local?.byCode.get(street.code)?.some(f=>f.kind==="street"&&f.x===street.x&&f.z===street.z))return;
 const {features,byCode,markets,streetsByPlace}=local;
 const prefix=code[1]+"/",city=code[2]+"/";
 const matches: {market:Feature;path:Feature;end:Pt}[]=[];
 for(const market of markets){
  if(market.kind!=="service"||market.service!=="market"||market.fpsSupplement||!market.code.startsWith(prefix+city)||
    !market.ownerId?.startsWith(city+"RESIDENT/")||!finite(market.x,market.z,market.y,market.widthM??NaN,market.depthM??NaN,
       market.entranceX??NaN,market.entranceZ??NaN,market.yawRad??NaN)||distance(market,street)>40)continue;
  if(!local.accesses.has(market.code)){
   const access=(()=>{
    const suffix=market.code.slice(prefix.length);
    const paths=byCode.get(prefix+"path/"+suffix)?.filter(f=>f.kind==="path"&&f.ownerId===market.ownerId)??[];
    if(paths.length!==1)return null;
    const path=paths[0],half=(path.length??NaN)*M/2;
    if(!finite(path.x,path.z,path.yawRad??NaN,half,path.footprintWidth??NaN)||half<2||half>20||
       Math.abs(path.footprintWidth!*M-1.2)>.003||
       distance(insert(path,0,-half),{x:market.entranceX!,z:market.entranceZ!})>.8)return null;
    const end=insert(path,0,half),carriers=(streetsByPlace.get(streetPlace(code))??[]).filter(f=>{
     if(!finite(f.yawRad??NaN,f.footprintWidth??NaN,f.length??NaN))return false;
     const along=metric(end,f);
     return Math.abs(along.x)<f.footprintWidth!*M/2+.10&&Math.abs(along.z)<f.length!*M/2-.65;
    });
    return carriers.length===1?{path,end,carrier:carriers[0].code}:null;
   })();
   local.accesses.set(market.code,access);
  }
  const access=local.accesses.get(market.code);
  if(access?.carrier===street.code)matches.push({market,path:access.path,end:access.end});
 }
 if(matches.length!==1)return;
 const {market,path,end}=matches[0],arrival=metric(end,street),inside=metric(market,street);
 if(Math.abs(arrival.z)<2||Math.abs(inside.x)<6||Math.sign(inside.x)!==Math.sign(arrival.x))return;
 const sign=Math.sign(inside.x),along=-Math.sign(arrival.z)*3,edge=(street.footprintWidth!*.5+street.pavementWidth!)*M,
   p=insert(street,sign*(edge+1.30),along),probe=insert(street,sign*(street.footprintWidth!*.5*M+.45),along);
 if(!within(p,tile,R+.18)||!within(p,parent,28)||!within(probe,tile,.15)||
  !features.every(f=>f===street||f.code===street.code||f.fpsSupplement||distance(p,f)>50||away(p,f))||
  !existing.every(f=>finite(f.x,f.z)&&distance(p,f)>R+1.30))return;
 // Closed platform apron, merchant approach and the actual doors are reserved
 // by the broad venue/path checks above. The street edge is checked separately.
 const paver=finalSurfaceAt(probe.x,probe.z),drawn=pane(paving,tile,probe);
 const beyond=insert(street,sign*(edge+1.30-R-MIN_EDGE),along);
 if(!paver.walkable||!finite(drawn)||Math.abs(drawn-paver.groundHeight-.05)>.007||
     !within(beyond,tile,.05)||pane(paving,tile,beyond)!==-Infinity)return;
 if(!intercityRoadFootprintClearance(p.x,p.z,ROAD_SHOULDER_M+R+MIN_EDGE).clear)return;
 const footprint=[p,...[-1,1].flatMap(a=>[-1,1].map(b=>insert({...p,yawRad:street.yawRad},a*WIDTH/2,b*DEPTH/2)))];
 const floor=footprint.map(q=>finalSurfaceAt(q.x,q.z));
 if(!floor.every((s,i)=>s.walkable&&s.traversal==="open"&&s.water.kind==="none"&&s.deckHeight===null&&s.reservedUse===code[2]&&
   finite(s.groundHeight)&&finalSurfaceLocalSlopeAt(footprint[i].x,footprint[i].z)<=.08&&pane(paving,tile,footprint[i])===-Infinity))return;
 const ys=floor.map(s=>s.groundHeight),y=Math.min(...ys);
 if(Math.max(...ys)-y>.025||Math.abs(ys[0]-street.y)>.12)return;
 // Sweep the complete stock mesh for conservative above-ground occupancy.
 const u=sourceUnitsPerMetreAt(p.z),ox=p.x-tile.minX-tile.size*.5,oz=p.z-tile.minZ-tile.size*.5;
 for(const mesh of stock)for(let i=0;i<mesh.indices.length;i+=3){
  const ids=[mesh.indices[i],mesh.indices[i+1],mesh.indices[i+2]].map(k=>k*3),v=mesh.positions;
  if(!ids.every(k=>Number.isSafeInteger(k)&&k>=0&&k+2<v.length&&finite(v[k],v[k+1],v[k+2])))return;
  if(ids.every(k=>v[k]<ox-R*u.x)||ids.every(k=>v[k]>ox+R*u.x)||
     ids.every(k=>v[k+2]<oz-R*u.z)||ids.every(k=>v[k+2]>oz+R*u.z)||
     ids.every(k=>v[k+1]*M<y+.025)||ids.every(k=>v[k+1]*M>y+HEIGHT+.10))continue;
  return;
 }
 const id=JSON.stringify([seed,street.code,"market-delivery-v1",market.code]);
 const variant:0|1=id.split("").reduce((state,c)=>Math.imul(state^c.charCodeAt(0),16777619),2166136261)&1?1:0;
 return {...p,id,ownerCode:market.code,routeCode:path.code,kind:"barrel",model:{family:"medieval",kind:"barrel",variant},
  y,yaw:street.yawRad!,physics:"static-dressing"};
}

// The detail worker replaces the disposable base ground. Require all five
// contacts on the same final ENU terrain policy used by ordinary locomotion.
export function confirmMerchantVergeTerrain(tile:Tile,data:TileGeometry,topVertices:number){
 const rows=data.streetDressing;
 const delivery=(row:StreetDressingReceipt)=>row.id.includes(',"market-delivery-v1",');
 if(!rows?.some(delivery))return;
 const index=buildInspectionNativeIndex({...data.terrain,surfaceRanges:data.inspectionTerrainTops},topVertices,[],M);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 data.streetDressing=rows.filter(row=>{
  if(!delivery(row))return true;
  const foot=[row,...[-1,1].flatMap(a=>[-1,1].map(b=>insert({...row,yawRad:row.yaw},a*WIDTH/2,b*DEPTH/2)))];
  return !!index&&foot.every(p=>{
   const at=frame.sourceToRender(p.x,p.z);
   const ground=index.support(at.x*M,at.z*M);
   return !!ground?.walkable&&Math.abs(ground.heightM-row.y)<.012;
  });
 });
}
