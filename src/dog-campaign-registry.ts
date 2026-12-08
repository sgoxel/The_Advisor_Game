import { campaignIdFor, readCampaign, validateCampaign, type CampaignRecord } from "./campaign.ts";
import { WORLD_FOUNDATION_VERSION, WORLD_SEED } from "./config.ts";
import type { RegisteredDog } from "./domestic-dog.ts";
import { places } from "./geography.ts";
import { seededDogHousehold } from "./world-domestic-dog.ts";

const VERSION = "advisor-dog-registration-v1", maxBytes = 2048;
type Residence = Readonly<{ placeId: string; index: number }>;
/** An upstream Simulation decision, not a command to award a dog.
 * This boundary validates campaign and address, but does not decide adoption.
 * There is deliberately no live producer until gameplay authority is defined. */
export type ApprovedDogRegistration = Readonly<{
  id: string; ownerId: string; residence: Residence; tick: number;
}>;
type StoredDog = RegisteredDog & Readonly<{
  version: typeof VERSION; campaignId: string; seed: string; foundation: string; tick: number;
}>;
type Outcome = Readonly<{ state: "registered" | "existing"; record: RegisteredDog }>
  | Readonly<{ state: "missing" | "not-yet" | "stale" | "conflict" | "invalid" | "unavailable" }>;

type Environment = {
  current: () => {record?: CampaignRecord; problem?: string};
  storage: () => Pick<Storage, "getItem" | "setItem"> | undefined;
  lock: (key: string, work: () => Outcome) => Promise<Outcome>;
};

const browserEnvironment: Environment = {
  current: readCampaign,
  storage: () => globalThis.localStorage,
  async lock(key, work) {
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(key, {mode: "exclusive"}, work) : {state: "unavailable"};
  },
};
const placesById = new Map(places.map(place => [place.id, place]));
const validId = (id: unknown) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(id);
const validTick = (tick: unknown): tick is number =>
  typeof tick === "number" && Number.isSafeInteger(tick) && tick >= 0;
const address = (target: Residence) => {
  const place = placesById.get(target.placeId);
  return place ? seededDogHousehold(place, target.index) : null;
};
const getKey = (id: string, homeId: string) => VERSION + ":" + id + ":" + encodeURIComponent(homeId);
const asRegistered = ({id,settlementId,homeId,ownerId}: StoredDog): RegisteredDog =>
  Object.freeze({id,settlementId,homeId,ownerId});

function checkCampaign(expected: CampaignRecord, env: Environment): "valid" | "stale" | "unavailable" {
  const {record,problem} = env.current();
  if (problem || !record) return "unavailable";
  return validateCampaign(expected) && expected.seed === WORLD_SEED
    && expected.id === campaignIdFor(expected.seed,expected.createdAtMs)
    && record.version === expected.version && record.id === expected.id && record.seed === expected.seed
    && record.createdAtMs === expected.createdAtMs ? "valid" : "stale";
}

const invalid = "invalid" as const;
function decode(raw: string | null, campaign: CampaignRecord, home: NonNullable<ReturnType<typeof address>>): StoredDog | null | "invalid" {
  if (raw === null) return null;
  if (raw.length > maxBytes) return invalid;
  try {
    const d = JSON.parse(raw) as Partial<StoredDog> | null;
    if (!d || d.version !== VERSION || d.campaignId !== campaign.id || d.seed !== campaign.seed
      || d.foundation !== WORLD_FOUNDATION_VERSION || d.homeId !== home.homeId || d.ownerId !== home.ownerId
      || d.settlementId !== home.settlementId || !validTick(d.tick) || !validId(d.id)) return invalid;
    // Exact canonical encoding rejects unexpected fields, stale formats and partial records.
    const canonical: StoredDog = {version:VERSION,campaignId:campaign.id,seed:campaign.seed,foundation:WORLD_FOUNDATION_VERSION,
      id:d.id!,settlementId:home.settlementId,homeId:home.homeId,ownerId:home.ownerId,tick:d.tick};
    return JSON.stringify(canonical) === raw ? canonical : invalid;
  } catch { return invalid; }
}

export function dogCampaignRegistry(env = browserEnvironment) {
  return {
    at(campaign: CampaignRecord, residence: Residence, tick: number): Outcome {
      try {
        const active = checkCampaign(campaign,env);
        if (active !== "valid") return {state:active};
        if (!validTick(tick)) return {state:"invalid"};
        const home = address(residence);
        if (!home) return {state:"invalid"};
        const storage = env.storage();
        if (!storage) return {state:"unavailable"};
        const record = decode(storage.getItem(getKey(campaign.id,home.homeId)),campaign,home);
        return record === invalid ? {state:"invalid"} : !record ? {state:"missing"}
          : tick < record.tick ? {state:"not-yet"} : {state:"existing",record:asRegistered(record)};
      } catch { return {state:"unavailable"}; }
    },
    async recordApproved(campaign: CampaignRecord, decision: ApprovedDogRegistration): Promise<Outcome> {
      try {
        const active = checkCampaign(campaign,env);
        if (active !== "valid") return {state:active};
        const {id,ownerId,tick} = decision, home = address(decision.residence);
        if (!validId(id) || !validTick(tick) || !home || home.ownerId !== ownerId) return {state:"invalid"};
        // Snapshot before queueing; callers cannot mutate the decision while waiting.
        const expected = {...campaign};
        const entry: StoredDog = {version:VERSION,campaignId:expected.id,seed:expected.seed,foundation:WORLD_FOUNDATION_VERSION,
          id,settlementId:home.settlementId,homeId:home.homeId,ownerId,tick};
        const serialized = JSON.stringify(entry), key = getKey(expected.id,home.homeId);
        if (serialized.length > maxBytes) return {state:"invalid"};
        return await env.lock(key, () => {
          const current = checkCampaign(expected,env);
          if (current !== "valid") return {state:current};
          const storage = env.storage();
          if (!storage) return {state:"unavailable"};
          const raw = storage.getItem(key), prior = decode(raw,expected,home);
          if (prior === invalid) return {state:"invalid"};
          if (prior) return raw === serialized ? {state:"existing",record:asRegistered(prior)} : {state:"conflict"};
          storage.setItem(key,serialized);
          return storage.getItem(key) === serialized
            ? {state:"registered",record:asRegistered(entry)} : {state:"unavailable"};
        });
      } catch { return {state:"unavailable"}; }
    },
  };
}
