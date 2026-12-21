/** Partition exactly one authored leaf without changing vertex or triangle order. */
export function splitResidenceDetailLeaf(
  indices:Uint32Array,
  leaves:readonly (readonly [start:number,end:number,id:string])[],
  selectedId:string,
):{remainder:Uint32Array;leaf:Uint32Array}|undefined {
  if(!selectedId||indices.length%3!==0)return;
  let end=0, selected:readonly [number,number,string]|undefined;
  const ids=new Set<string>();
  for(const entry of leaves){
    const [a,b,id]=entry;
    if(!id||ids.has(id)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||
       a%3!==0||b%3!==0||a<end||b<=a||b>indices.length)return;
    ids.add(id);end=b;
    if(id===selectedId)selected=entry;
  }
  if(!selected)return;
  const [a,b]=selected;
  const remainder=new Uint32Array(indices.length-(b-a));
  remainder.set(indices.subarray(0,a));
  remainder.set(indices.subarray(b),a);
  return {remainder,leaf:indices.slice(a,b)};
}
