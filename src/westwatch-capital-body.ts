import raw from "./generated/ruin-capital/ruin-fallen-carved-capital-fragment-108.json" with {type:"json"};
import {WESTWATCH_CAPITAL_SIZE,WESTWATCH_CAPITAL_TRIANGLES,type WestwatchEmitter} from "./westwatch-capital-metadata.ts";
type V=readonly [number,number,number];
type Call={kind:"quad";vertices:[V,V,V,V];rgb:V;band:0}|{kind:"box";center:V;size:V;rgb:V;band:0};
const vec=(v:unknown):v is V=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
export function validateWestwatchCapital(input:unknown){
 const q=input as typeof raw;
 if(!q||q.schema!=="advisor-local-corrected-art-v1"||q.id!=="ruin-fallen-carved-capital-fragment-108"||q.nativePlacement!==false||q.nonEmissive!==true||q.triangles!==WESTWATCH_CAPITAL_TRIANGLES||q.groundY!==-.5||!vec(q.sizeM)||q.sizeM.some((n,i)=>n!==WESTWATCH_CAPITAL_SIZE[i])||!Array.isArray(q.components)||q.components.length!==5)throw Error("Invalid exact Westwatch art");
 const ids=new Set<string>(),calls:Call[]=[];
 for(const c of q.components){if(!c.id||ids.has(c.id)||!Array.isArray(c.calls)||!c.calls.length||c.calls.length>32)throw Error("Invalid component");ids.add(c.id);
 for(const a of c.calls){const v=a as unknown as Call;if(!vec(v.rgb)||v.rgb.some(n=>!Number.isInteger(n)||n<0||n>255)||v.band!==0)throw Error("Invalid material");
 if(v.kind==="quad"){if(!Array.isArray(v.vertices)||v.vertices.length!==4||v.vertices.some(p=>!vec(p)||p.some(n=>Math.abs(n)>.500001)))throw Error("Invalid vertices");}
 else if(v.kind==="box"){if(!vec(v.center)||!vec(v.size)||v.size.some((n,i)=>n<=0||Math.abs(v.center[i])+n/2>.500001))throw Error("Invalid box");}
 else throw Error("Invalid call");calls.push(v);}}
 return calls;
}
const calls=validateWestwatchCapital(raw);
export const buildWestwatchCapital:WestwatchEmitter=b=>{
 // This stone art's original band 0 is mapped to the existing native POI stone band (2).
 for(const q of calls)if(q.kind==="box")b.box(...q.center,...q.size,q.rgb,2);else b.quad(...q.vertices,q.rgb,2);
};
