import original from "./generated/rosefen-shrine/shrine-glazed-bronze-collar-incense-dish-144.json" with {type:"json"};
import {ROSEFEN_SIZE,ROSEFEN_TRIANGLES,type RosefenEmitter} from "./rosefen-original-art.ts";
import type {OrchardXYZ as XYZ,OrchardBand as Band} from "./orchard-art-metadata.ts";
type Call={kind:"quad";vertices:readonly XYZ[];rgb:XYZ;band:Band}|{kind:"box";center:XYZ;size:XYZ;rgb:XYZ;band:Band};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const triplet=(v:unknown):v is XYZ=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
export function validateRosefenArt(raw:unknown):readonly {id:string;calls:readonly Call[]}[]{
 if(!record(raw)||raw.schema!=="advisor-local-corrected-art-v1"||raw.id!=="shrine-glazed-bronze-collar-incense-dish-144"||
  raw.sourceRevision!=="21c7d37d654cfecaaa1c8223e1deb934494df5af"||raw.sourceBlob!=="f3940370c9faf4af98803380929dd885b57e0800"||
  raw.coordinateSystem!=="normalized xyz"||raw.groundY!==-.5||raw.nativePlacement!==false||raw.nonEmissive!==true||
  raw.triangles!==ROSEFEN_TRIANGLES||!triplet(raw.sizeM)||raw.sizeM.some((n,i)=>n!==ROSEFEN_SIZE[i])||
  !Array.isArray(raw.components)||raw.components.length!==4)throw Error("Invalid Rosefen original recipe");
 const ids=new Set<string>();
 for(const c of raw.components){
  if(!record(c)||typeof c.id!=="string"||!c.id||ids.has(c.id)||!Array.isArray(c.calls)||!c.calls.length||c.calls.length>48)throw Error("Invalid Rosefen component");
  ids.add(c.id);
  for(const q of c.calls){
   if(!record(q)||!triplet(q.rgb)||q.rgb.some(n=>!Number.isInteger(n)||n<0||n>255)||!(q.band===1||q.band===2))throw Error("Invalid Rosefen material");
   if(q.kind==="quad"){
    if(!Array.isArray(q.vertices)||q.vertices.length!==4||q.vertices.some(p=>!triplet(p)||p.some(n=>Math.abs(n)>.500001)))throw Error("Rosefen quad outside envelope");
   }else if(q.kind==="box"){
    if(!triplet(q.center)||!triplet(q.size)||q.size.some((n,i)=>n<=0||Math.abs((q.center as XYZ)[i])+n/2>.500001))throw Error("Rosefen box outside envelope");
   }else throw Error("Unknown Rosefen builder call");
  }
 }
 return raw.components as unknown as readonly {id:string;calls:readonly Call[]}[];
}
const recipe=validateRosefenArt(original);
/** Preserve the exact original validated recipe bytes as provenance. The
 * eligible near renderer uses a lower open collar and three dry reeds: remove
 * one redundant six-facet flare strip (12 triangles), reinvest those triangles
 * in a third closed reed. Existing foot, support pose, slot and atlas stay. */
export const buildRosefenOriginalArt:RosefenEmitter=b=>{
 const bowl=recipe[0],foot=recipe[1];
 if(bowl.id!=="continuous-glazed-ceramic-bowl-with-bronze-collar"||bowl.calls.length!==42||
    foot.id!=="grounded-closed-annular-ring-foot"||foot.calls.length!==24)
  throw Error("Unexpected Rosefen presentation profile");
 const lower=(p:XYZ):XYZ=>{
  if(p[1]===.09)return [p[0],-.065,p[2]];
  if(p[1]===.17)return [p[0]*(.5/.474),.06,p[2]*(.5/.474)];
  if(p[1]===.23)return [p[0],.06,p[2]];
  if(p[1]===-.05)return [p[0],-.14,p[2]];
  return p;
 };
 for(let i=0;i<bowl.calls.length;i++){
  const q=bowl.calls[i];if(q.kind!=="quad")throw Error("Unexpected Rosefen bowl call");
  if(i>=12&&i<18)continue; // merge the two outer lip strips into one bronze collar
  b.quad(lower(q.vertices[0]),lower(q.vertices[1]),lower(q.vertices[2]),lower(q.vertices[3]),q.rgb,q.band);
 }
 for(const q of foot.calls){
  if(q.kind!=="quad")throw Error("Unexpected Rosefen foot call");
  b.quad(q.vertices[0],q.vertices[1],q.vertices[2],q.vertices[3],q.rgb,q.band);
 }
 // Actual floor is y=-.14; each reed starts inside that closed shell.
 for(const [x,z,top] of [[-.14,.02,.12],[0,.05,.13],[.14,.02,.124]] as const){
  const bottom=-.17,y=top/.13-.5;
  b.box(x,(y+bottom)/2,z,.0095/.24,y-bottom,.0095/.23,[177,137,85],2);
 }
};
