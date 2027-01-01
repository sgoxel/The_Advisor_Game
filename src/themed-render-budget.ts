export type ThemedPropQuality="auto"|"low"|"medium"|"high";
export type ThemedRenderCandidate=Readonly<{id:string;group:string;distanceM:number;triangles:number;essential?:true;supplemental?:true;requiresHost?:string}>;
export const THEMED_PROP_BUDGETS={
 auto:{count:160,triangles:36000,groups:24,radiusM:92},
 low:{count:120,triangles:24000,groups:16,radiusM:64},
 medium:{count:160,triangles:36000,groups:24,radiusM:92},
 high:{count:160,triangles:36000,groups:24,radiusM:92},
} as const;
const ord=(a:string,b:string)=>a<b?-1:a>b?1:0;
/** Select one shared visual envelope across all admitted owners; distance is
 * horizontal world metres. Authority/scene/section filtering happens before
 * this step. Existing active IDs win an exact tie only. */
export function selectThemedRenderProps<T extends ThemedRenderCandidate>(
 candidates:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>=new Set(),
){
 const limits=THEMED_PROP_BUDGETS[quality];
 const valid=candidates.filter(c=>Boolean(c.id)&&Boolean(c.group)&&Number.isFinite(c.distanceM)&&
  c.distanceM>=0&&c.distanceM<=limits.radiusM&&Number.isSafeInteger(c.triangles)&&c.triangles>0);
 // Decorative café servings use only capacity left by established native art.
 valid.sort((a,b)=>Number(Boolean(b.essential))-Number(Boolean(a.essential))||Number(Boolean(a.supplemental))-Number(Boolean(b.supplemental))||Number(Boolean(a.requiresHost))-Number(Boolean(b.requiresHost))||a.distanceM-b.distanceM||Number(active.has(b.id))-Number(active.has(a.id))||ord(a.id,b.id)||ord(a.group,b.group)||a.triangles-b.triangles);
 const ids=new Set<string>(),groups=new Set<string>(),selected:T[]=[];
 let submittedTriangles=0;
 for(const c of valid){
  if(selected.length===limits.count)break;
  if(c.requiresHost&&(!c.supplemental||!ids.has(c.requiresHost))||ids.has(c.id)||submittedTriangles+c.triangles>limits.triangles||(!groups.has(c.group)&&groups.size===limits.groups))continue;
  ids.add(c.id);groups.add(c.group);selected.push(c);submittedTriangles+=c.triangles;
 }
 return {selected,groups:groups.size,submittedTriangles,limits};
}
