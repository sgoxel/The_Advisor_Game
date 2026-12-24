import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";

/** Explicit native render semantics, not the display colour classifier.
 * Existing vertex alpha packs two kind bits and six light bits. Every face
 * retains a single kind; interpolation is only within the six-bit level. */
export const MINE_SURFACE_KIND={earth:0,stone:1,timber:2,fixture:3} as const;
export type MineSurfaceKind=typeof MINE_SURFACE_KIND[keyof typeof MINE_SURFACE_KIND];
export function packedMineSurface(kind:MineSurfaceKind,emission:number){
 return kind*64+Math.round(63*Math.max(0,Math.min(1,Number.isFinite(emission)?emission:0)));
}
export function unpackMineSurface(byte:number){
 const kind=Math.floor(byte/64) as MineSurfaceKind;
 return {kind,emission:(byte-kind*64)/63};
}
/** Exact stock builder emits 24 vertices per certified timber AABB.
 * Native support ranges identify earth rather than guessed flat faces. */
export function mineNativeSurfaceKinds(base:Geometry,support:readonly StructureSurfaceRange[],timberCount:number){
 const n=base.positions.length/3,woodStart=n-24*timberCount;
 if(!Number.isInteger(n)||!Number.isInteger(timberCount)||timberCount<0||woodStart<0)return;
 const tags=new Uint8Array(n).fill(MINE_SURFACE_KIND.stone);
 for(const [a,b] of support){
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<=a||b>base.indices.length||a%3||b%3)return;
  for(let i=a;i<b;i++){const v=base.indices[i];if(v>=woodStart)return;tags[v]=MINE_SURFACE_KIND.earth;}
 }
 tags.fill(MINE_SURFACE_KIND.timber,woodStart);
 for(let i=0;i<base.indices.length;i+=3){
  const a=base.indices[i],b=base.indices[i+1],c=base.indices[i+2];
  if(Math.max(a,b,c)>=n||tags[a]!==tags[b]||tags[a]!==tags[c])return;
 }
 return tags;
}
export function mineSurfaceSeedPhase(owner:string){
 let h=2166136261;for(let i=0;i<owner.length;i++)h=Math.imul(h^owner.charCodeAt(i),16777619);
 return [((h>>>0)&255)/17,((h>>>8)&255)/13,((h>>>16)&255)/19] as const;
}
