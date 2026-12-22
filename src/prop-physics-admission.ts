// Rendered objects are not solver bodies. Only the local active set and its
// interaction/stream candidates are passed here; there is no global scan.
export type PhysicsWakeRequest=Readonly<{
  id:string;
  reason:"direct"|"impact"|"ambient";
  distanceSquaredM:number;
  waitingTicks:number;
}>;
const priority={direct:0,impact:1,ambient:2} as const;
const compare=(a:PhysicsWakeRequest,b:PhysicsWakeRequest)=>
  priority[a.reason]-priority[b.reason]||b.waitingTicks-a.waitingTicks||
  a.distanceSquaredM-b.distanceSquaredM||(a.id<b.id?-1:a.id>b.id?1:0);

export function selectPropWakeups(
  activeIds:ReadonlySet<string>,requests:readonly PhysicsWakeRequest[],limit:number,
):Readonly<{admit:readonly string[];wait:readonly string[];remaining:number}>{
  const cap=Number.isSafeInteger(limit)?Math.max(0,limit):0;
  const slots=Math.max(0,cap-activeIds.size);
  const distinct=new Map<string,PhysicsWakeRequest>();
  for(const q of requests){
    if(!q.id||activeIds.has(q.id)||!Number.isFinite(q.distanceSquaredM)||q.distanceSquaredM<0||
      !Number.isSafeInteger(q.waitingTicks)||q.waitingTicks<0||!Object.hasOwn(priority,q.reason))continue;
    const seen=distinct.get(q.id);
    if(!seen||compare(q,seen)<0)distinct.set(q.id,q);
  }
  const ordered=[...distinct.values()].sort(compare);
  return {admit:ordered.slice(0,slots).map(q=>q.id),wait:ordered.slice(slots).map(q=>q.id),
    remaining:Math.max(0,slots-ordered.length)};
}
