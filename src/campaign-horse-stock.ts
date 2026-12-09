import { campaignIdFor, readCampaign, validateCampaign, type CampaignRecord } from "./campaign.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import { registerHorseStable, type HorseStable } from "./domestic-horses.ts";
import type { Place } from "./geography.ts";
import { resolvedFarmHorseInfrastructureFor, type FarmHorseInfrastructure } from "./world.ts";

type ApprovedHorseStock = Readonly<{ stableId: string; ownerId: string; horses: number }>;
type Result = "recorded" | "existing" | "conflict" | "invalid" | "stale" | "unavailable";
type Environment = {
  current: () => CampaignRecord | undefined;
  storage: () => Pick<Storage, "getItem" | "setItem"> | undefined;
  lock: (key: string, write: () => Result) => Promise<Result>;
};

const version = "advisor.horse-stock.v1", maxRecordChars = 4096;
const validTick = (tick: unknown): tick is number => typeof tick === "number" && Number.isSafeInteger(tick) && tick >= 0;
const canonicalCampaign = (campaign: unknown): campaign is CampaignRecord => validateCampaign(campaign) &&
  campaign.seed === WORLD_SEED && campaignIdFor(campaign.seed, campaign.createdAtMs) === campaign.id;

const defaultEnvironment: Environment = {
  current: () => readCampaign().record,
  storage: () => globalThis.localStorage,
  async lock(key, write) {
    return globalThis.navigator?.locks
      ? globalThis.navigator.locks.request(key, { mode: "exclusive" }, write)
      : "unavailable";
  }
};

function record(campaign: CampaignRecord, stable: HorseStable, tick: number) {
  const { id, placeCode, ownerId, farmsteadId, paddockId, horses } = stable;
  return { version, campaignId: campaign.id, seed: campaign.seed, foundation: WORLD_FOUNDATION_VERSION,
    stableId: id, placeCode, farmsteadId, paddockId, ownerId, horses, tick };
}
const keyFor = (campaign: CampaignRecord, stable: FarmHorseInfrastructure) =>
  [version, WORLD_FOUNDATION_VERSION, campaign.id, encodeURIComponent(stable.id)].join(":");

function decode(raw: string, campaign: CampaignRecord, stable: FarmHorseInfrastructure) {
  if (raw.length > maxRecordChars) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value) || !validTick(value.tick)) return null;
    const registered = registerHorseStable(stable, { stableId: value.stableId, ownerId: value.ownerId, horses: value.horses });
    if (!registered) return null;
    const expected = record(campaign, registered, value.tick);
    if (Object.keys(value).length !== Object.keys(expected).length ||
        !Object.entries(expected).every(([key, expectedValue]) => value[key] === expectedValue)) return null;
    return { stable: registered, tick: value.tick };
  } catch { return null; }
}

/** Stores only upstream approved decisions. It neither populates the stable nor
 * mutates the shared campaign journal, decides sufficiency of water, or draws stock. */
export function createHorseStockStore(env: Environment = defaultEnvironment) {
  const current = (expected: CampaignRecord) => {
    const active = env.current();
    return canonicalCampaign(active) && active.id === expected.id && active.createdAtMs === expected.createdAtMs;
  };

  function at(campaign: CampaignRecord, place: Place, tick: number): HorseStable[] {
    try {
      if (!canonicalCampaign(campaign) || !validTick(tick) || !current(campaign)) return [];
      const store = env.storage();
      if (!store) return [];
      const physical = resolvedFarmHorseInfrastructureFor(place);
      const unique = new Set(physical.filter(a => physical.filter(b => a.id === b.id).length === 1).map(a => a.id));
      return physical.flatMap(stable => {
        if (!unique.has(stable.id)) return [];
        const raw = store.getItem(keyFor(campaign, stable));
        const found = raw === null ? null : decode(raw, campaign, stable);
        return found && found.tick <= tick ? [found.stable] : [];
      });
    } catch { return []; }
  }

  async function accept(campaign: CampaignRecord, place: Place, approved: ApprovedHorseStock, tick: number): Promise<Result> {
    try {
      if (!canonicalCampaign(campaign) || !validTick(tick)) return "invalid";
      const expected = { ...campaign };
      if (!current(expected)) return "stale";
      const physical = resolvedFarmHorseInfrastructureFor(place).filter(s => s.id === approved.stableId);
      const registered = physical.length === 1 ? registerHorseStable(physical[0], approved) : null;
      if (!registered) return "invalid";
      const key = keyFor(expected, physical[0]), payload = JSON.stringify(record(expected, registered, tick));
      if (payload.length > maxRecordChars) return "invalid";
      return await env.lock(key, () => {
        if (!current(expected)) return "stale";
        const store = env.storage();
        if (!store) return "unavailable";
        const previous = store.getItem(key);
        if (previous !== null) {
          const prior = decode(previous, expected, physical[0]);
          return prior?.tick === tick && prior.stable.horses === registered.horses ? "existing" : "conflict";
        }
        store.setItem(key, payload);
        return "recorded";
      });
    } catch { return "unavailable"; }
  }
  return { accept, at };
}
