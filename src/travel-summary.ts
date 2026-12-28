import type { Place, Road } from "./geography.ts";
import { distanceLabel } from "./navigation.ts";
import {
  DIFFICULT_TERRAIN_WALK_SPEED_MPS,
  OPEN_GROUND_WALK_SPEED_MPS,
  fantasyDurationLabel,
  realDurationLabel,
  travelMetrics,
} from "./travel.ts";

/** Update the current summary only; physical junction endpoints are not villages. */
export function updateTravelSummary(
  summary: Pick<HTMLParagraphElement, "dataset" | "textContent">,
  selected: Pick<Place, "id" | "name"> | undefined,
  roads: readonly Pick<Road, "from" | "to" | "surfaceLengthM" | "fantasyWalkSeconds" | "realWalkSeconds">[],
  villages: readonly Pick<Place, "id" | "name">[],
) {
  // Each refresh owns these five metrics; never retain a previous selection.
  delete summary.dataset.distanceM;
  delete summary.dataset.fantasySeconds;
  delete summary.dataset.realSeconds;
  delete summary.dataset.openGroundFantasySeconds;
  delete summary.dataset.difficultTerrainFantasySeconds;
  if (!selected) {
    summary.textContent =
      "Travel uses canonical metres and fantasy-time walking speeds. Select a village to inspect a seeded route.";
    return;
  }
  const road = roads.find(
    (candidate) => candidate.from === selected.id || candidate.to === selected.id,
  );
  if (!road) {
    summary.textContent = `${selected.name} has no direct prototype road link yet; no travel time is invented.`;
    return;
  }
  const neighborId = road.from === selected.id ? road.to : road.from;
  const neighbor = villages.find((place) => place.id === neighborId);
  if (!neighbor) {
    summary.textContent = `${selected.name} has no named village at the end of this direct road segment; no village travel time is invented.`;
    return;
  }
  const openGround = travelMetrics(road.surfaceLengthM, "open-ground");
  const difficultTerrain = travelMetrics(road.surfaceLengthM, "difficult-terrain");
  summary.dataset.distanceM = String(road.surfaceLengthM);
  summary.dataset.fantasySeconds = String(road.fantasyWalkSeconds);
  summary.dataset.realSeconds = String(road.realWalkSeconds);
  summary.dataset.openGroundFantasySeconds = String(openGround.fantasySeconds);
  summary.dataset.difficultTerrainFantasySeconds = String(
    difficultTerrain.fantasySeconds,
  );
  summary.textContent =
    `${selected.name} → ${neighbor.name}: ${distanceLabel(road.surfaceLengthM)} · ` +
    `${fantasyDurationLabel(road.fantasyWalkSeconds)} on good road · ` +
    `${realDurationLabel(road.realWalkSeconds)} at 24×. ` +
    `Same distance: ${fantasyDurationLabel(openGround.fantasySeconds)} across open ground ` +
    `(${(OPEN_GROUND_WALK_SPEED_MPS * 3.6).toFixed(1)} km/fantasy h) · ` +
    `${fantasyDurationLabel(difficultTerrain.fantasySeconds)} on difficult terrain ` +
    `(${(DIFFICULT_TERRAIN_WALK_SPEED_MPS * 3.6).toFixed(1)} km/fantasy h).`;
}
