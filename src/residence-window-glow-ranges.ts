import type {Geometry,NightGlowBuilding,NightGlowPane} from "./geometry-core.ts";
import {outwardWindowSpill} from "./residence-window-view.ts";
type Mode="solid"|"spill";
/** Original emitted, exact contiguous index spans, never reconstructed and
 * never copied vertices. Unexpected/foreign/overlapping ranges fail closed
 * rather than illuminating an unproven switched-OFF pane. */
export function validPaneGlowRanges(panes:readonly NightGlowPane[],g:Geometry,mode:Mode){
 const seen=new Set<string>();let cursor=0;
 if(!panes.length)return false;
 for(const p of panes){
  if(!p.id||seen.has(p.id))return false;seen.add(p.id);
  const r=mode==="solid"?p.solid:p.spill;if(!r)continue;
  if(r[0]!==cursor||!Number.isSafeInteger(r[1])||r[1]<=r[0]||r[1]>g.indices.length||r[0]%3!==0||r[1]%3!==0||
    r[1]-r[0]!== (mode==="solid"?6:48))return false;
  cursor=r[1];
 }
 return cursor===g.indices.length;
}
const selected=new WeakMap<Geometry,Map<string,Geometry|undefined>>();
const validity=new WeakMap<Geometry,{panes:readonly NightGlowPane[];mode:Mode;ok:boolean}>();
export function selectPaneGlow(building:NightGlowBuilding,mode:Mode,enabled:ReadonlySet<string>,interiorView=false):Geometry|undefined{
 const g=mode==="solid"?building.geometry:building.interiorGeometry,panes=building.panes;
 if(!g||!panes)return;
 let v=validity.get(g);if(!v||v.panes!==panes||v.mode!==mode){v={panes,mode,ok:validPaneGlowRanges(panes,g,mode)};validity.set(g,v);}if(!v.ok)return;
 const ranges=panes.flatMap(p=>{const range=mode==="solid"?p.solid:p.spill;return range&&enabled.has(p.id)?[{p,range}]:[];});
 if(!ranges.length)return;
 if(ranges.reduce((n,v)=>n+v.range[1]-v.range[0],0)===g.indices.length)return mode==="spill"&&interiorView?outwardWindowSpill(g):g;
 const key=ranges.map(x=>x.p.id).join("|")+(interiorView?"/inside":"");
 let cache=selected.get(g);if(!cache){cache=new Map();selected.set(g,cache);}
 if(cache.has(key))return cache.get(key);
 const n=ranges.reduce((sum,x)=>sum+x.range[1]-x.range[0],0),indices=new Uint32Array(n);
 let at=0;for(const {range:[a,b]} of ranges){indices.set(g.indices.subarray(a,b),at);at+=b-a;}
 const base:Geometry={...g,indices},result=mode==="spill"&&interiorView?outwardWindowSpill(base):base;
 // Only actual recent switch combinations; never retain an exponential mask cache.
 if(cache.size>=8)cache.delete(cache.keys().next().value!);
 cache.set(key,result);return result;
}
