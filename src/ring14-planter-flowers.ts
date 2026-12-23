/** Only the real Falconcross sidewalk planter checked in the Fordhand route. */
import type {TileGeometry} from "./geometry-core.ts";
import {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {Tile as WorldTile} from "./world.ts";

export const RING14_SEED="ADVISOR-0126-ALDERWICK";
export const RING14_TILE=RING14_SEED+"/PLANET/v5/F1/L21/1602380/610406/PATCH";
export const RING14_OWNER=RING14_SEED+"/v5/F/0/0/1/planter/"+RING14_SEED+
  "/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/1/STREET/RING-0/14";
export const RING14_VARIANT=2170081813;
export const RING14_STOCK_TRIANGLES=27;
export const RING14_DRAW_TRIANGLES=75;
const pavementKinds=new Set(["street","street-joint","path"]);
type Tile=Readonly<{key:string;size:number;level:number}>;
type Feature=Readonly<{kind:string;code:string;x:number;y:number;z:number;variant:number;
  yawRad?:number;widthM?:number;depthM?:number}>;
type Support=Readonly<{walkable:boolean;water:Readonly<{kind:string}>;deckHeight:number|null;
  groundMaterial:string;surfaceHeight:number}>;

/** The stock emitter has already disallowed occupied ring slots, crossings
 * and structures. For this tiny owner, refuse any contradictory physical
 * feature, duplicate, wrong size or non-flat/wet pad in its fine packet. */
export function ring14FlowerOwner(seed:string,tile:Tile,roster:readonly Feature[],
  support:(x:number,z:number)=>Support,metric:(z:number)=>Readonly<{x:number;z:number}>){
 if(seed!==RING14_SEED||tile.key!==RING14_TILE||tile.level!==17||tile.size!==2||roster.length>16)return;
 const matches=roster.filter(f=>f.code===RING14_OWNER);
 if(matches.length!==1||roster.some(f=>f!==matches[0]&&!pavementKinds.has(f.kind)))return;
 const f=matches[0],yaw=f.yawRad;
 if(f.kind!=="planter"||f.variant!==RING14_VARIANT||f.widthM!==1.4||f.depthM!==.7||
   yaw===undefined||![yaw,f.x,f.y,f.z].every(Number.isFinite))return;
 const m=metric(f.z),c=Math.cos(yaw),s=Math.sin(yaw);
 if(![m.x,m.z].every(v=>v>0&&Number.isFinite(v)))return;
 for(const a of [-.7,0,.7])for(const b of [-.35,0,.35]){
  const p=support(f.x+(a*c+b*s)*m.x,f.z+(-a*s+b*c)*m.z);
  if(!p.walkable||p.water.kind!=="none"||p.deckHeight!==null||p.groundMaterial!=="Settlement"||
    !Number.isFinite(p.surfaceHeight)||Math.abs(p.surfaceHeight-f.y)>.025)return;
 }
 return f;
}

/** A single bounded exact substitution; keep the old flower contacts in
 * their original order and always exclude all visually added triangles. */
export function restoreRing14Contact(data:TileGeometry){
 const d=data.inspectionRing14Contact,close=data.closeDetail,overlays=data.inspectionCloseGroundOverlays;
 if(!d||!close)return;
 const {start,end,stock,firstArtVertex}=d;
 if(!Number.isSafeInteger(start)||start<0||start%3||
   end!==start+RING14_DRAW_TRIANGLES*3||end>close.indices.length||
   !Number.isSafeInteger(firstArtVertex)||firstArtVertex<=0||
   firstArtVertex+RING14_DRAW_TRIANGLES*3!==close.positions.length/3||
   !(stock instanceof Uint32Array)||stock.length!==RING14_STOCK_TRIANGLES*3||
   stock.some(i=>i>=firstArtVertex)||overlays?.some(([a,b])=>b>start&&a<end))return;
 const delta=end-start-stock.length,indices=new Uint32Array(close.indices.length-delta);
 indices.set(close.indices.subarray(0,start));indices.set(stock,start);
 indices.set(close.indices.subarray(end),start+stock.length);
 if(indices.some(i=>i>=firstArtVertex))return;
 return {positions:close.positions.subarray(0,firstArtVertex*3),indices,groundOverlays:overlays?.map(([a,b])=>
   a>=end?[a-delta,b-delta] as const:[a,b] as const)};
}

/** Refuse art-only substitution if the actual final worker ground, not
 * merely the authored pad recipe, cannot certify all nine native contacts. */
export function confirmRing14FlowerTerrain(tile:WorldTile,data:TileGeometry,topVertices:number){
 const d=data.inspectionRing14Contact,close=data.closeDetail;
 if(!d||!close)return;
 const {owner:{x,y,z,yawRad},firstArtVertex}=d,m=sourceUnitsPerMetreAt(z),c=Math.cos(yawRad),s=Math.sin(yawRad);
 const index=tile.key===RING14_TILE&&tile.level===17&&tile.size===2?
  buildInspectionNativeIndex({...data.terrain,surfaceRanges:data.inspectionTerrainTops},topVertices,[],SCALE):undefined;
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 if(index&&[-.7,0,.7].every(a=>[-.35,0,.35].every(b=>{
  const p=frame.sourceToRender(x+(a*c+b*s)*m.x,z+(-a*s+b*c)*m.z),g=index.support(p.x*SCALE,p.z*SCALE);
  return g?.walkable&&Math.abs(g.heightM-y)<.012;
 })))return;
 const restored=restoreRing14Contact(data);
 if(!restored)throw Error("Invalid native Ring-0/14 contact");
 data.closeDetail={...close,positions:restored.positions,indices:restored.indices,
  normals:close.normals.subarray(0,firstArtVertex*3),colors:close.colors.subarray(0,firstArtVertex*4)};
 if(restored.groundOverlays)data.inspectionCloseGroundOverlays=restored.groundOverlays;
 delete data.inspectionRing14Contact;
}

type P=readonly [number,number,number];
type RGB=readonly [number,number,number];
type Face=Readonly<{a:P;b:P;c:P;rgb:RGB}>;
const mul=(v:RGB,m:number):RGB=>[Math.round(v[0]*m),Math.round(v[1]*m),Math.round(v[2]*m)];

/** Three rooted stems share the existing opaque close-detail palette. Each
 * set adds 25 small faces: 6 stem, 6 folded leaves, 10 scalloped petals and
 * 3 pollen-centre. A slit between adjacent petal tips reads in silhouette. */
export function ring14Blossom(seed:number,index:number,flower:RGB,leaf:RGB,leafLit:RGB):readonly Face[]{
 if(seed!==RING14_VARIANT||!Number.isInteger(index)||index<0||index>2)return [];
 const faces:Face[]=[],push=(a:P,b:P,c:P,rgb:RGB)=>faces.push({a,b,c,rgb});
 const up=(a:P,b:P,c:P,rgb:RGB)=>{
  if((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])<0)push(a,c,b,rgb);
  else push(a,b,c,rgb);
 };
 const turn=((seed>>>((index+2)*3))&15)*.17+index*.87;
 const stemTop=[.254,.285,.264][index],leanX=.038*Math.cos(turn),leanZ=.038*Math.sin(turn);
 const radial=(x:number,y:number,z:number,r:number,t:number):P=>[x+Math.cos(t)*r,y,z+Math.sin(t)*r];
 const stem=(y:number):P=>[leanX*y/stemTop,y,leanZ*y/stemTop];
 const fromStem=(y:number,r:number,t:number):P=>radial(...stem(y),r,t);
 for(let k=0;k<3;k++){
  const a=turn+k*Math.PI*2/3,b=turn+(k+1)*Math.PI*2/3;
  const p=fromStem(0,.014,a),q=fromStem(0,.014,b),r=fromStem(stemTop,.012,a),s=fromStem(stemTop,.012,b);
  push(p,r,q,leaf);push(r,s,q,leaf);
 }
 for(let k=0;k<3;k++){
  const y=.057+k*.041,h=.035+k*.004,t=turn+k*2.37,r=.144-k*.013,root=stem(y),tip=fromStem(y+h,r,t);
  const ridge=fromStem(y+h+.016,r*.47,t);
  const [x,Y,z]=stem(y+h*.48);
  const off=(k&1?1:-1)*Math.PI/2;
  const shoulder:P=[x+Math.cos(t)*r*.42+Math.cos(t+off)*.045,Y,z+Math.sin(t)*r*.42+Math.sin(t+off)*.045];
  // Three arched lance leaves grow from the stem at different heights.
  up(root,ridge,shoulder,k&1?leafLit:leaf);
  up(ridge,tip,shoulder,k&1?leaf:leafLit);
 }
 const root=(r:number,y:number,t:number)=>radial(leanX,y,leanZ,r,t);
 const inner:P[]=Array.from({length:5},(_,k)=>root(.029,stemTop-.008,turn+k*Math.PI*2/5-.628));
 for(let k=0;k<5;k++){
  const t=turn+k*Math.PI*2/5,mid=root(.020,stemTop-.012,t);
  const a=root(.088,stemTop+.014,t-.39),b=root(.125,stemTop+.035+(k%2)*.006,t+.035),
    c=root(.095,stemTop+.026,t+.39);
  // Narrow roots overlap the pollen centre, two broad shoulders fan
  // around a scalloped tip, and contrasting folds read from eye level.
  up(mid,a,b,mul(flower,.88+.035*k));
  up(mid,b,c,mul(flower,1+(k%2)*.055));
 }
 const pollen=index===1?[124,79,36] as const:[226,161,54] as const;
 for(let k=1;k<4;k++)up(inner[0],inner[k+1],inner[k],pollen);
 return faces;
}
