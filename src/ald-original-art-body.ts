import lute from "./generated/ald-gallery/medieval-silent-lute-display-160.json" with {type:"json"};
import seal from "./generated/ald-gallery/castle-blank-wax-seal-display-148.json" with {type:"json"};
import {ALD_ART_RECIPES,type AldArtEmitter,type AldArtKind} from "./ald-original-art-metadata.ts";
import type {OrchardXYZ as XYZ,OrchardBand as Band} from "./orchard-art-metadata.ts";
const triplet=(v:unknown):v is XYZ=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
type Call={kind:"quad";vertices:readonly XYZ[];rgb:XYZ;band:Band}|{kind:"box";center:XYZ;size:XYZ;rgb:XYZ;band:Band};
type Validated=readonly {id:string;calls:readonly Call[]}[];
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
/** Data only: exact independently grounded source bytes, numeric normalized
 * mesh calls and shared atlas bands. No audio, dynamic prop or other action. */
export function validateAldOriginalArt(raw:unknown,kind:AldArtKind):Validated{
 const r=ALD_ART_RECIPES[kind],ids=new Set<string>();
 if(!isRecord(raw)||raw.schema!=="advisor-local-corrected-art-v1"||raw.id!==r.id||raw.coordinateSystem!=="normalized xyz"||raw.sourceRevision!=="c062648d50eaebd01cec405a2f0a1d514c4f66cf"||raw.sourceBlob!=="171d6a8f59ab5fe33df5cd60dca6e4bd6429accf"||raw.groundY!==-.5||raw.nonEmissive!==true||raw.nativePlacement!==false||raw.triangles!==r.triangles||!triplet(raw.sizeM)||raw.sizeM.some((v,i)=>v!==r.sizeM[i])||!Array.isArray(raw.components)||raw.components.length!==(kind==="silent-lute-display"?8:7))throw Error("Invalid exact native Ald original-art recipe");
 for(const component of raw.components){
  if(!isRecord(component)||typeof component.id!=="string"||!component.id||ids.has(component.id)||!Array.isArray(component.calls)||!component.calls.length||component.calls.length>64)throw Error("Invalid Ald original component");ids.add(component.id);
  for(const q of component.calls){
   if(!isRecord(q)||!triplet(q.rgb)||q.rgb.some(v=>!Number.isInteger(v)||v<0||v>255)||!(q.band===0||q.band===1||q.band===2))throw Error("Invalid Ald original material");
   if(q.kind==="quad"){
    if(!Array.isArray(q.vertices)||q.vertices.length!==4||q.vertices.some(p=>!triplet(p)||p.some(v=>Math.abs(v)>.500001)))throw Error("Outside Ald normalized envelope");
   }else if(q.kind==="box"){
    if(!triplet(q.center)||!triplet(q.size)||q.size.some((v,i)=>v<=0||Math.abs((q.center as XYZ)[i])+v/2>.500001))throw Error("Invalid Ald original box");
   }else throw Error("Unknown Ald numeric geometry call");
  }
 }
 return raw.components as unknown as Validated;
}
const original={"silent-lute-display":validateAldOriginalArt(lute,"silent-lute-display"),"blank-wax-seal-display":validateAldOriginalArt(seal,"blank-wax-seal-display")};
export const buildAldOriginalArt:AldArtEmitter=(b,kind)=>{
 for(const {calls} of original[kind])for(const q of calls){
  if(q.kind==="box")b.box(...q.center,...q.size,q.rgb,q.band);else b.quad(q.vertices[0],q.vertices[1],q.vertices[2],q.vertices[3],q.rgb,q.band);
 }
};
