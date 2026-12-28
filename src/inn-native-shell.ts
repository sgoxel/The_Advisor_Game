import {INN_CLEAR_SHELL_HEIGHT} from "./inn-portal.ts";
import {planResidenceShell,type ResidenceShell} from "./residence-shell.ts";
import type {ResidenceEntryPlan} from "./residence-entry-plan.ts";
/** Native walls retain their original exterior envelope; use the stock 2F
 * stair/slab planner then translate only its centre-based support panels to
 * the exact doorway coordinates. This does not claim furnished lodgings. */
export function planInnShell(base:ResidenceEntryPlan,across:number):ResidenceShell|undefined{
 const {halfWidthM:w,depthM:d,lateral}=base.floor;
 if(!Number.isFinite(across)||Math.abs(across)>.65||w!==8.2||d!==18.7||!lateral||
    Math.abs(lateral[0]+w+across)>1e-8||Math.abs(lateral[1]-w+across)>1e-8)return;
 const {lateral:_,...centred}=base.floor;
 const stock=planResidenceShell({...base,floor:centred},2,INN_CLEAR_SHELL_HEIGHT);
 if(!stock||stock.stairs.length!==1)return;
 const shift=(r:readonly[number,number,number,number])=>[r[0]-across,r[1],r[2]-across,r[3]] as const;
 return {...stock,floors:stock.floors.map(f=>({...f,panels:f.panels.map(shift),...(f.stairOpening?{stairOpening:shift(f.stairOpening)}:{})})),
  stairs:stock.stairs.map(s=>({...s,opening:shift(s.opening),steps:s.steps.map(t=>({...t,tread:shift(t.tread)}))})),
  ceiling:{...stock.ceiling,panels:stock.ceiling.panels.map(shift)},roomPlan:{rooms:[{id:base.portalKey+"/COMMON",near:0,far:d,lateral,purpose:"shared-living"}],partitions:[]}};
}
