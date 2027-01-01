import {canonicalJson,foundationDigest,type FoundationCache,type FoundationKey} from "./foundation-cache.ts";
import {hydrateResidenceDressingDescriptors,planResidenceThemedDressing,type ResidenceDressingDescriptor,type ResidenceDressingInput,type ResidenceDressingPlacement} from "./residence-themed-dressing.ts";

/** Immutable room-local planning data only. No native owner lease, current
 * access, player delta, light switch or render object is serialized here.
 * The caller remains responsible for current native admission. */
export const RESIDENCE_DRESSING_FOUNDATION_VERSION="residence-dressing-v1";
type Record=Readonly<{input:string;rows:readonly ResidenceDressingDescriptor[]}>;
export function residenceDressingFoundationKey(input:ResidenceDressingInput,version=RESIDENCE_DRESSING_FOUNDATION_VERSION):FoundationKey{
 return {seed:input.seed,family:"residence-dressing/"+encodeURIComponent(input.interiorId)+"/"+encodeURIComponent(input.room.key)+"/"+input.room.storey+"/"+foundationDigest(input),version};
}
export async function readResidenceDressingFoundation(cache:FoundationCache,input:ResidenceDressingInput,options:{
 version?:string;generate?:(input:ResidenceDressingInput)=>readonly ResidenceDressingPlacement[];
}={}):Promise<{rows:readonly ResidenceDressingPlacement[];source:"persisted"|"generated"}>{
 const generate=options.generate??planResidenceThemedDressing;
 // Clone before asynchronous storage access: later mutable caller changes
 // cannot change the validated recipe while the read is in flight.
 const stable:ResidenceDressingInput=structuredClone(input);
 const fingerprint=canonicalJson(stable),key=residenceDressingFoundationKey(stable,options.version);
 // Narrow inputs are at most the existing room planner limits. Never persist
 // oversized serialized authoring data; use the original bounded generator.
 if(fingerprint.length>131072)return {rows:generate(stable),source:"generated"};
 let hydrated:readonly ResidenceDressingPlacement[]|undefined;
 try{
  await cache.load<Record>(key,record=>{
   if(!record||record.input!==fingerprint)return false;
   hydrated=hydrateResidenceDressingDescriptors(stable,record.rows);
   return hydrated!==undefined;
  });
 }catch{/* cache unavailable/corrupt: regenerate */}
 if(hydrated!==undefined)return {rows:hydrated,source:"persisted"};
 const rows=generate(stable),descriptors=rows.map(r=>({slotKey:r.slotKey,kind:r.recipe.key}));
 const validated=hydrateResidenceDressingDescriptors(stable,descriptors);
 // Do not persist invalid input or a diverging custom generator result.
 if(validated&&canonicalJson(validated)===canonicalJson(rows)){
  try{await cache.save(key,{input:fingerprint,rows:descriptors});}catch{/* optional cache */}
 }
 return {rows,source:"generated"};
}
