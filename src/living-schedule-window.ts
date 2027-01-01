/** A common half-open out-and-back activity window. Callers keep the FANTASY
 * tick, SEED/day jitter, home/territory, legal route and actual movement
 * authority. No entity is generated, moved, or made visible by this helper. */
export type LivingWindowPhase="idle"|"outbound"|"dwell"|"returning";
export function livingWindowContains(t:number,start:number,end:number):boolean{return t>=start&&t<end;}
export function livingWindowPhase(t:number,legSeconds:number,dwellSeconds:number):LivingWindowPhase{
 if(livingWindowContains(t,0,legSeconds))return "outbound";
 if(livingWindowContains(t,legSeconds,legSeconds+dwellSeconds))return "dwell";
 if(livingWindowContains(t,legSeconds+dwellSeconds,2*legSeconds+dwellSeconds))return "returning";
 return "idle";
}
