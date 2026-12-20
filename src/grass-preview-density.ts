/** Nested, reproducible density tiers; the cells only stratify priority. */
export type GrassDensityRoot=Readonly<{x:number;z:number;variant:number;kind:string}>;
const mix=(n:number)=>{n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return (n^(n>>>16))>>>0;};
export function grassDensityTiers<T extends GrassDensityRoot>(roots:readonly T[],cellSize:number){
 const cells=new Map<string,{phase:number; roots:T[]}>();
 const result=new Map<T,number>();
 for(const r of roots){
  if(r.kind==="shrub"){result.set(r,0);continue;}
  const x=Math.floor(r.x/cellSize),z=Math.floor(r.z/cellSize),key=x+":"+z;
  let cell=cells.get(key);
  if(!cell){cell={phase:mix(Math.imul(x,73856093)^Math.imul(z,19349663))&3,roots:[]};cells.set(key,cell);}
  cell.roots.push(r);
 }
 for(const cell of cells.values()){
  cell.roots.sort((a,b)=>mix(a.variant)-mix(b.variant)||a.x-b.x||a.z-b.z);
  cell.roots.forEach((r,i)=>result.set(r,(i+cell.phase)&3));
 }
 return result;
}
export class VisibleGrassFill<T extends GrassDensityRoot> {
 private readonly visible=new Set<T>();
 private waiting=new Map<T,{tier:number;due:number}>();
 count=0;
 private readonly cellSize:number; private readonly interval:number; private readonly budget:number;
 constructor(cellSize:number,interval=.085,budget=384){this.cellSize=cellSize;this.interval=interval;this.budget=budget;}
 select(roots:readonly T[],now:number){
  const wanted=new Set(roots),tiers=grassDensityTiers(roots,this.cellSize);
  for(const r of this.visible)if(!wanted.has(r))this.visible.delete(r);
  for(const r of this.waiting.keys())if(!wanted.has(r))this.waiting.delete(r);
  // Keep ready candidates in the current camera/near-first order, without
  // changing when already-admitted roots or pending tiers may appear.
  const next=new Map<T,{tier:number;due:number}>();
  for(const r of roots){
   if(this.visible.has(r))continue;
   const tier=tiers.get(r)!;
   next.set(r,this.waiting.get(r)??{tier,due:now+tier*this.interval});
  }
  this.waiting=next;this.count=roots.length;
 }
 advance(now:number){
  let added=0;
  // First sparse coverage across ready patches, then denser additions.
  for(let tier=0;tier<4;tier++){
   for(const [r,record] of this.waiting){
    if(record.tier!==tier||record.due>now)continue;
    this.visible.add(r);this.waiting.delete(r);
    if(++added>=this.budget)return added;
   }
  }
  return added;
 }
 roots(){return [...this.visible];}
 get admitted(){return this.visible.size;}
}