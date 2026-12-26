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
export const buildRosefenOriginalArt:RosefenEmitter=b=>{
 for(const {calls} of recipe)for(const q of calls){
  if(q.kind==="box")b.box(...q.center,...q.size,q.rgb,q.band);
  else b.quad(q.vertices[0],q.vertices[1],q.vertices[2],q.vertices[3],q.rgb,q.band);
 }
};
