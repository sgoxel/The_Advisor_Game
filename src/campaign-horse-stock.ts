import { appendCampaignEvent, createCampaignEvent, JOURNAL_VERSION, MAX_JOURNAL_EVENTS,
  validateCampaignEvent, type AppendResult, type CampaignJournal } from "./campaign-journal.ts";
import { registerHorseStable, type HorseStable } from "./domestic-horses.ts";
import type { Place } from "./geography.ts";
import { resolvedFarmHorseInfrastructureFor, type FarmHorseInfrastructure } from "./world.ts";

type NewStock = Readonly<{stableId:string;ownerId:string;horses:number}>;
const type="horse-stock-registered";
const validTick=(tick:number)=>Number.isSafeInteger(tick)&&tick>=0;

function detail(stable:HorseStable){
  const {placeCode,ownerId,farmsteadId,paddockId,horses}=stable;
  return JSON.stringify({placeCode,ownerId,farmsteadId,paddockId,horses});
}

function stableFor(infrastructure:readonly FarmHorseInfrastructure[], id:string) {
  const found=infrastructure.filter(s=>s.id===id);
  return found.length===1 ? found[0] : null;
}

/** Simulation registration command. The real canonical stable must match
 * the caller's stock assignment. This does not buy/create a horse, grant water
 * access, or publish a herd. Uses the existing journal for verified persistence. */
export function recordHorseStock(journal: CampaignJournal, place: Place, stock: NewStock, tick: number): AppendResult {
  const refuse=(reason:string,duplicate=false):AppendResult=>({applied:false,journal,reason,duplicate});
  if (!validTick(tick) || journal.version!==JOURNAL_VERSION || journal.events.length>=MAX_JOURNAL_EVENTS)
    return refuse("Horse registration cannot be recorded at this tick.");
  const physical=stableFor(resolvedFarmHorseInfrastructureFor(place),stock.stableId);
  const registered=physical && registerHorseStable(physical,stock);
  if (!registered) return refuse("The stable, owner or capacity does not match.");
  const created=createCampaignEvent(journal.campaignId,{type,tick,subject:registered.id,detail:detail(registered)});
  if (!created.ok) return refuse(created.reason);
  const prior=journal.events.filter(e=>e.type===type && e.subject===stock.stableId);
  if (prior.length)
    return refuse("The stable already has a registration.",prior.length===1 && prior[0].id===created.event.id);
  return appendCampaignEvent(journal,created.event);
}

/** Read only current-campaign and at-or-before-tick state. An ambiguous
 * stable or conflicting event history is unusable. Replay revalidates
 * canonical evidence even if the journal payload was structurally valid. */
export function horseStockAt(journal: CampaignJournal, place: Place, tick: number): readonly HorseStable[] {
  if (!validTick(tick) || journal.version!==JOURNAL_VERSION || journal.events.length>MAX_JOURNAL_EVENTS) return [];
  const physical=resolvedFarmHorseInfrastructureFor(place);
  return physical.flatMap(stable=>{
    if (!stableFor(physical,stable.id)) return [];
    const entries=journal.events.filter(e=>e.type===type && e.subject===stable.id && e.tick<=tick);
    if (entries.length!==1 || !validateCampaignEvent(entries[0],journal.campaignId)) return [];
    const fields=JSON.parse(entries[0].detail);
    if (fields.placeCode!==stable.placeCode || fields.farmsteadId!==stable.farmsteadId || fields.paddockId!==stable.paddockId) return [];
    const state=registerHorseStable(stable,{stableId:stable.id,ownerId:fields.ownerId,horses:fields.horses});
    return state ? [state] : [];
  });
}
