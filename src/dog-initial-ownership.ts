import type { CampaignRecord } from "./campaign.ts";
import { dogCampaignRegistry } from "./dog-campaign-registry.ts";
import type { RegisteredDog } from "./domestic-dog.ts";
import { places } from "./geography.ts";
import { canonicalSettlementPopulation } from "./settlement-exterior.ts";
import { residentFoundationAt } from "./simulation.ts";
import { digest, type featuresFor } from "./world.ts";
import { ownedDogFrontageCertificate, seededDogHousehold } from "./world-domestic-dog.ts";

type Residence = Readonly<{ placeId: string; index: number }>;
type ReadRegistry = Pick<ReturnType<typeof dogCampaignRegistry>, "at">;
const placesById = new Map(places.map(place => [place.id, place]));
const initialRegistrationId = "seed-home-dog-v1";
function householdRank(homeId: string) {
  let rank = digest(homeId + "/DOG/INITIAL/v1");
  // Mix the high bits before thresholding; adjacent decimal house IDs otherwise
  // share long prefix/suffix runs and cluster unrealistically into whole rows.
  rank = Math.imul(rank ^ (rank >>> 16), 0x85ebca6b);
  rank = Math.imul(rank ^ (rank >>> 13), 0xc2b2ae35);
  return (rank ^ (rank >>> 16)) >>> 0;
}

/** Starting household ecology, not a random spawn or an adoption event. Cities
 * select one eighth, villages one quarter of the stable identity hash space.
 * These are shares of eligible identities, not quotas, not a minimum on any
 * tile. Camera/tile order cannot choose the residents or force a replacement. */
export function initialDogOwnership(residence: Residence): RegisteredDog | null {
  const place = placesById.get(residence.placeId), index = residence.index;
  if (!place || !Number.isInteger(index) || index < 0 || index >= canonicalSettlementPopulation(place)) return null;
  const homeId = `${place.code}/RESIDENCE/${index}`;
  const threshold = place.kind === "village" ? 0x40000000 : 0x20000000;
  if (householdRank(homeId) >= threshold) return null;
  const home = seededDogHousehold(place,index);
  if (!home || home.homeId !== homeId) return null;
  const resident = residentFoundationAt(place,index);
  if (resident.homeBuilding !== home.homeId || resident.homeOwner !== home.ownerId
    || resident.code !== home.ownerId || resident.settlement !== place.id) return null;
  return Object.freeze({id:initialRegistrationId,settlementId:home.settlementId,homeId:home.homeId,ownerId:home.ownerId});
}

/** Project current ownership for a real approached residence. Read only;
 * adopting, selling or creating a dog is not a renderer responsibility.
 * A receipt takes priority from its effective tick. A storage problem is not absence.
 * A positive result still does not grant movement: the full-width legal,
 * dry and emitted-occupancy checks run independently when planning a lane. */
export function currentDogForOwnedFrontage(campaign: CampaignRecord, residence: Residence, tick: number,
  emitted: ReturnType<typeof featuresFor>, registry: ReadRegistry = dogCampaignRegistry()): RegisteredDog | null {
  if (!Number.isSafeInteger(tick) || tick < 0) return null;
  const place = placesById.get(residence.placeId);
  if (!place) return null;
  const facts = registry.at(campaign,residence,tick);
  if (facts.state !== "existing" && facts.state !== "missing" && facts.state !== "not-yet") return null;
  const record = facts.state === "existing" ? facts.record : initialDogOwnership(residence);
  if (!record) return null;
  const home = seededDogHousehold(place,residence.index);
  if (!home || record.homeId !== home.homeId || record.ownerId !== home.ownerId
    || record.settlementId !== home.settlementId || !ownedDogFrontageCertificate(place,residence.index,emitted)) return null;
  return record;
}
