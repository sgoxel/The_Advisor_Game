import {selectThemedRenderProps,type ThemedPropQuality,type ThemedRenderCandidate} from "./themed-render-budget.ts";
export const MARSH_GROUP="marsh/marsh-driftwood-102/0";
/** Decide one whole alternate instancing batch before removing stock groups.
 * Admission failure reselects the source stock candidates, not a second ID. */
export function selectMarshReplacement<T extends ThemedRenderCandidate>(stock:readonly T[],alternates:readonly T[],quality:ThemedPropQuality,active:ReadonlySet<string>,
 admitAlternate:(rows:readonly T[])=>boolean){
 let selected=selectThemedRenderProps(alternates,quality,active).selected;
 const marsh=selected.filter(p=>p.group===MARSH_GROUP).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 if(marsh.length&&!admitAlternate(marsh))return {selected:selectThemedRenderProps(stock,quality,active).selected,retry:true};
 return {selected,retry:false};
}
