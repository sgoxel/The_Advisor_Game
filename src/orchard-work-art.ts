import ladder from "./generated/orchard/orchard-tripod-ladder-108.json" with {type:"json"};
import rack from "./generated/orchard/orchard-fruit-rack-176.json" with {type:"json"};
type XYZ=readonly [number,number,number];
type Band=0|1|2;
type Builder={quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,rgb:XYZ,band?:Band):void;box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:XYZ,band?:Band):void};
export type OrchardArtKind="tripod-ladder"|"fruit-drying-rack";
export type OrchardArtKey=Readonly<{family:"orchard";kind:OrchardArtKind;variant:0}>;
export const ORCHARD_ART_RECIPES=Object.freeze({
 "tripod-ladder":{id:"orchard-tripod-ladder-108",sizeM:[.55,1.45,.70] as const,triangles:108},
 "fruit-drying-rack":{id:"orchard-fruit-rack-176",sizeM:[.48,.46,.34] as const,triangles:176},
});
const triplet=(v:unknown):v is XYZ=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
type Call={kind:"quad";vertices:readonly XYZ[];rgb:XYZ;band:Band}|{kind:"box";center:XYZ;size:XYZ;rgb:XYZ;band:Band};
type Validated=readonly {id:string;calls:readonly Call[]}[];
function validate(src:typeof ladder|typeof rack,kind:OrchardArtKind):Validated{
 const r=ORCHARD_ART_RECIPES[kind],ids=new Set<string>();
 if(src.schema!=="advisor-local-corrected-art-v1"||src.id!==r.id||src.coordinateSystem!=="normalized XYZ y-up"||
  src.groundY!==-.5||!src.nonEmissive||src.nativePlacement||src.triangles!==r.triangles||
  !triplet(src.sizeM)||src.sizeM.some((q,i)=>q!==r.sizeM[i])||src.components.length>32)throw Error("Invalid corrected orchard recipe");
 for(const component of src.components){
  if(!component.id||ids.has(component.id)||component.calls.length>64)throw Error("Invalid orchard component");
  ids.add(component.id);
  for(const raw of component.calls){
   const q=raw as unknown as Call;
   if(!triplet(q.rgb)||q.rgb.some(v=>!Number.isInteger(v)||v<0||v>255)||!(q.band===0||q.band===1))throw Error("Invalid orchard material");
   if(q.kind==="quad"){
    if(q.vertices.length!==4||q.vertices.some(p=>!triplet(p)||p.some(v=>Math.abs(v)>.500001)))throw Error("Outside orchard normalized envelope");
   }else if(q.kind==="box"){
    if(!triplet(q.center)||!triplet(q.size)||q.size.some((v,i)=>v<=0||Math.abs(q.center[i])+v/2>.500001))throw Error("Invalid orchard box");
   }else throw Error("Unknown orchard geometry call");
  }
 }
 return src.components as unknown as Validated;
}
const originals={"tripod-ladder":validate(ladder,"tripod-ladder"),"fruit-drying-rack":validate(rack,"fruit-drying-rack")};
/** Use shared atlas timber for structural wood/trays, matte/ceramic band for
 * dry fruit, never metal for food. Original component geometry/RGB is intact. */
export function buildOrchardArt(b:Builder,kind:OrchardArtKind){
 for(const {id,calls} of originals[kind]){
  const band:Band=kind==="fruit-drying-rack"&&id.startsWith("slice-")?2:0;
  for(const q of calls){
   if(q.kind==="quad")b.quad(q.vertices[0],q.vertices[1],q.vertices[2],q.vertices[3],q.rgb,band);
   else b.box(...q.center,...q.size,q.rgb,band);
  }
 }
}
