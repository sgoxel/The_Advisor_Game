import raw from "./generated/harbor/harbor-grounded-net-mending-stand-open-144.json" with {type:"json"};
import {HARBOR_NET_SIZE,HARBOR_NET_TRIANGLES,type HarborArtEmitter} from "./harbor-art-metadata.ts";
import type {OrchardXYZ as XYZ,OrchardBand as Band} from "./orchard-art-metadata.ts";
type Call={kind:"quad";vertices:readonly XYZ[];rgb:XYZ;band:Band}|{kind:"box";center:XYZ;size:XYZ;rgb:XYZ;band:Band};
type Component={id:string;calls:readonly Call[]};
const triplet=(v:unknown):v is XYZ=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
export function validateHarborNetArt(input:unknown):readonly Component[]{
 const r=input as typeof raw;
 if(!r||r.schema!=="advisor-local-corrected-art-v1"||r.id!=="harbor-grounded-net-mending-stand-open-144"||r.groundY!==-.5||r.nonEmissive!==true||r.nativePlacement!==false||r.triangles!==HARBOR_NET_TRIANGLES||!triplet(r.sizeM)||r.sizeM.some((v,i)=>v!==HARBOR_NET_SIZE[i])||!Array.isArray(r.components)||r.components.length!==15)throw Error("Invalid Harbor original art");
 const ids=new Set<string>();
 for(const c of r.components){
  if(!c||!c.id||ids.has(c.id)||!Array.isArray(c.calls)||!c.calls.length||c.calls.length>16)throw Error("Invalid Harbor component");
  ids.add(c.id);
  for(const q of c.calls){
   if(!q||!triplet(q.rgb)||q.rgb.some(v=>!Number.isInteger(v)||v<0||v>255)||!(q.band===0||q.band===1||q.band===2))throw Error("Invalid Harbor material");
   if(q.kind==="box"){
    if(!("center" in q)||!("size" in q)||!triplet(q.center)||!triplet(q.size)||q.size.some((v,i)=>v<=0||Math.abs(q.center[i])+v/2>.500001))throw Error("Invalid Harbor box");
   }else if(q.kind==="quad"){
    if(!("vertices" in q)||!Array.isArray(q.vertices)||q.vertices.length!==4||q.vertices.some(v=>!triplet(v)||v.some(k=>Math.abs(k)>.500001)))throw Error("Invalid Harbor quad");
   }else throw Error("Invalid Harbor shape");
  }
 }
 return r.components as unknown as readonly Component[];
}
const components=validateHarborNetArt(raw);
export const buildHarborArt:HarborArtEmitter=b=>{
 for(const c of components)for(const q of c.calls)if(q.kind==="box")b.box(...q.center,...q.size,q.rgb,q.band);else b.quad(q.vertices[0],q.vertices[1],q.vertices[2],q.vertices[3],q.rgb,q.band);
};
