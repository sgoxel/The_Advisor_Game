/** Draft persistence adapter. Live Simulation must supply the native receipt
 * reader, and only Simulation-approved decisions may be saved. */
import { appendCampaignEvent, createCampaignEvent, validateCampaignEvent, type CampaignJournal } from "./campaign-journal.ts";
import { restoreWildlifeChaseLedger, type ReadCertifiedChaseRoute, type WildlifeChaseLedger,
  type WildlifeChaseOutcome, type WildlifeChaseScope } from "./wildlife-chase-outcome.ts";

export function replayWildlifeChaseJournal(journal: CampaignJournal, scope: WildlifeChaseScope,
  readRoute: ReadCertifiedChaseRoute): WildlifeChaseLedger | null {
  if (journal.campaignId !== scope.campaignId) return null;
  const events: WildlifeChaseOutcome[] = [];
  for (const event of journal.events) {
    if (event.type !== "wildlife-chase-decided") continue;
    if (!validateCampaignEvent(event, scope.campaignId)) return null;
    const { seed, foundation, eventId, predatorId, homeId, branch, endTick, escape, caught } = JSON.parse(event.detail);
    if (seed !== scope.seed || foundation !== scope.foundation) return null;
    events.push({ eventId, predatorId, preyId: event.subject, homeId, branch,
      startTick: event.tick, endTick, routeRefs: { escape, caught } });
  }
  return restoreWildlifeChaseLedger(scope, { version: 2, scope, events }, readRoute);
}

/** No partial write. The returned journal may be committed with commitJournal.
 * Only an exact content match is a harmless duplicate, not a changed decision. */
export function stageWildlifeChaseOutcome(journal: CampaignJournal, scope: WildlifeChaseScope,
  outcome: WildlifeChaseOutcome, readRoute: ReadCertifiedChaseRoute) {
  if (journal.campaignId !== scope.campaignId) return { ok: false as const, journal };
  const { eventId, predatorId, preyId, homeId, startTick, branch, endTick, routeRefs } = outcome;
  const asRef = ({ id, version }: WildlifeChaseOutcome["routeRefs"]["escape"]) => ({ id, version });
  const created = createCampaignEvent(scope.campaignId, {
    type: "wildlife-chase-decided", tick: startTick, subject: preyId,
    detail: JSON.stringify({ seed: scope.seed, foundation: scope.foundation,
      eventId, predatorId, homeId, branch, endTick,
      escape: asRef(routeRefs.escape), caught: asRef(routeRefs.caught) }),
  });
  if (!created.ok) return { ok: false as const, journal };
  const added = appendCampaignEvent(journal, created.event);
  if ((!added.applied && !added.duplicate) || !replayWildlifeChaseJournal(added.journal, scope, readRoute))
    return { ok: false as const, journal };
  return { ok: true as const, journal: added.journal, added: added.applied };
}
