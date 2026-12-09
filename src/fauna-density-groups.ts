import { GAZELLE_FOOTPRINT_M, isGazelleHabitat, type Gazelle, type GazelleHerd, type GazelleSite } from "./gazelle-herd.ts";
import { enuToPosition, greatCircleDistance, lonLatToSource, type CanonicalPosition, type LonLat } from "./planet.ts";
import { isRabbitHabitat, type Rabbit, type RabbitSite, type RabbitWarren } from "./rabbit-warren.ts";
import { gazelleSiteAt } from "./world-gazelles.ts";
import { rabbitSiteAt } from "./world-rabbit-warrens.ts";
import { wildlifeLegOutsideIntercityRoad } from "./world-core.ts";

export type DensityGroupAnchor = Readonly<{
  groupId: string;
  territory: string;
  position: LonLat;
}>;

export type DensitySpecies = "rabbit" | "gazelle";

export type DensitySpeciesGroup =
  | Readonly<{ species: "rabbit"; footprintM: number; memberCount: number; group: RabbitWarren }>
  | Readonly<{ species: "gazelle"; footprintM: number; memberCount: number; group: GazelleHerd }>;

export type DensitySpeciesTerrain = Readonly<{
  rabbit(point: LonLat): RabbitSite | null;
  gazelle(point: LonLat): GazelleSite | null;
  legOutsideRoad(from: LonLat, to: LonLat, bodyRadiusM: number): boolean;
}>;

const worldTerrain: DensitySpeciesTerrain = Object.freeze({
  rabbit: rabbitSiteAt,
  gazelle: gazelleSiteAt,
  legOutsideRoad: (from: LonLat, to: LonLat, bodyRadiusM: number) =>
    wildlifeLegOutsideIntercityRoad(
      lonLatToSource(from.lon, from.lat), lonLatToSource(to.lon, to.lat), bodyRadiusM,
    ),
});

const RABBIT_BODY_RADIUS_M = .2;
const RABBIT_MIN_SEPARATION_M = 2;
const GAZELLE_MIN_SEPARATION_M = 2 * GAZELLE_FOOTPRINT_M;
const GAZELLE_MAX_SLOPE = Math.tan(20 * Math.PI / 180);
const GAZELLE_MAX_WALK_M = 1.5;
// gazelleStateAt uses six equally spaced height samples plus the anchor.
const GAZELLE_WALK_KNOTS = 6;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function hash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function positionAt(origin: CanonicalPosition, distanceM: number, angle: number) {
  if (distanceM === 0) return origin;
  return enuToPosition({ east: distanceM * Math.sin(angle), north: distanceM * Math.cos(angle), up: 0 }, origin);
}

function withGroundHeight(point: LonLat, elevation: number): Readonly<CanonicalPosition> {
  return Object.freeze({ lon: point.lon, lat: point.lat, elevation });
}

function validAnchor(a: DensityGroupAnchor) {
  return typeof a.groupId === "string" && a.groupId.length > 0 &&
    typeof a.territory === "string" && a.territory.length > 0 &&
    Number.isFinite(a.position.lon) && Math.abs(a.position.lon) <= Math.PI &&
    Number.isFinite(a.position.lat) && Math.abs(a.position.lat) <= Math.PI / 2;
}

function resolveRabbits(slot: DensityGroupAnchor, terrain: DensitySpeciesTerrain): DensitySpeciesGroup | null {
  const anchorSite = terrain.rabbit(slot.position);
  if (!anchorSite || !isRabbitHabitat(anchorSite) ||
    !terrain.legOutsideRoad(slot.position, slot.position, RABBIT_BODY_RADIUS_M)) return null;
  const anchor = withGroundHeight(slot.position, anchorSite.elevation),
    code = `${slot.groupId}/rabbits`,
    angle = hash(`${code}/ORIENTATION`) / 0x1_0000_0000 * 2 * Math.PI,
    rabbits: Rabbit[] = [];
  let footprintM = RABBIT_BODY_RADIUS_M;
  // The first member is the checked owner anchor. Four bounded offset slots
  // can supply the remaining two without migrating the group to another area.
  for (let i = 0; i < 5 && rabbits.length < 3; i++) {
    const point = positionAt(anchor, i ? 2.7 : 0, angle + (i - 1) * Math.PI / 2);
    const site = i === 0 ? anchorSite : terrain.rabbit(point);
    if (!site || !isRabbitHabitat(site) ||
      !terrain.legOutsideRoad(anchor, point, RABBIT_BODY_RADIUS_M) ||
      rabbits.some(member => greatCircleDistance(member.position, point) < RABBIT_MIN_SEPARATION_M)) continue;
    rabbits.push(Object.freeze({ code: `${code}/${i}`, position: withGroundHeight(point, site.elevation) }));
    footprintM = Math.max(footprintM, greatCircleDistance(anchor, point) + RABBIT_BODY_RADIUS_M);
  }
  if (rabbits.length !== 3) return null;
  return Object.freeze({ species: "rabbit", footprintM, memberCount: rabbits.length,
    group: Object.freeze({ code, territory: slot.territory, rabbits: Object.freeze(rabbits) }) });
}

function gazelleWalk(member: Gazelle, group: readonly Gazelle[], terrain: DensitySpeciesTerrain): Gazelle["forageWalk"] {
  const closest = Math.min(...group.filter(other => other !== member).map(other =>
    greatCircleDistance(member.position, other.position)));
  // Both neighbours use at most half the remaining clearance; even the
  // simultaneous opposite-time endpoints retain their body-radius separation.
  const distanceM = Math.min(GAZELLE_MAX_WALK_M, (closest - GAZELLE_MIN_SEPARATION_M - .01) / 2);
  if (distanceM < .55) return;
  const direction = hash(`${member.code}/FORAGE_WALK`) % 360, angle = direction * Math.PI / 180,
    heights = [member.position.elevation];
  let previous: LonLat = member.position, maxGrade = member.groundGrade ?? Infinity;
  for (let i = 1; i <= GAZELLE_WALK_KNOTS; i++) {
    const point = positionAt(member.position, distanceM * i / GAZELLE_WALK_KNOTS, angle);
    if (!terrain.legOutsideRoad(previous, point, GAZELLE_FOOTPRINT_M)) return;
    const site = terrain.gazelle(point);
    if (!site || !isGazelleHabitat(site) ||
      Math.abs(site.elevation - heights[i - 1]) > GAZELLE_MAX_SLOPE * distanceM / GAZELLE_WALK_KNOTS) return;
    heights.push(site.elevation);
    maxGrade = Math.max(maxGrade, site.gradient);
    previous = point;
  }
  return Object.freeze({
    east: distanceM * Math.sin(angle), north: distanceM * Math.cos(angle),
    yaw: (540 - direction) % 360, heights: Object.freeze(heights), maxGrade,
  });
}

function resolveGazelles(slot: DensityGroupAnchor, terrain: DensitySpeciesTerrain): DensitySpeciesGroup | null {
  const anchorSite = terrain.gazelle(slot.position);
  if (!anchorSite || !isGazelleHabitat(anchorSite) ||
    !terrain.legOutsideRoad(slot.position, slot.position, GAZELLE_FOOTPRINT_M)) return null;
  const anchor = withGroundHeight(slot.position, anchorSite.elevation),
    code = `${slot.groupId}/gazelles`,
    desired = 5 + hash(`${code}/COUNT`) % 4,
    angle = (hash(`${code}/ORIENTATION`) % 360) * Math.PI / 180,
    members: Gazelle[] = [];
  for (let i = 0; i < 12 && members.length < desired; i++) {
    const point = positionAt(anchor, 3 * Math.sqrt(i), angle + GOLDEN_ANGLE * i);
    const site = i === 0 ? anchorSite : terrain.gazelle(point);
    if (!site || !isGazelleHabitat(site) ||
      !terrain.legOutsideRoad(anchor, point, GAZELLE_FOOTPRINT_M) ||
      members.some(member => greatCircleDistance(member.position, point) < GAZELLE_MIN_SEPARATION_M)) continue;
    const id = `${code}/${i}`;
    members.push(Object.freeze({ code: id, position: withGroundHeight(point, site.elevation),
      yaw: hash(`${id}/YAW`) % 360, groundGrade: site.gradient }));
  }
  if (members.length < 5) return null;
  let walkers = 0, footprintM = GAZELLE_FOOTPRINT_M;
  const routed = members.map(member => {
    const forageWalk = gazelleWalk(member, members, terrain);
    const reach = forageWalk ? Math.hypot(forageWalk.east, forageWalk.north) : 0;
    footprintM = Math.max(footprintM, greatCircleDistance(anchor, member.position) + GAZELLE_FOOTPRINT_M + reach);
    if (!forageWalk) return member;
    walkers++;
    return Object.freeze({ ...member, forageWalk });
  });
  // Supplemental herds must contribute observable normal movement, not merely
  // inflate the world count with an entirely inert mix of props.
  if (walkers === 0) return null;
  const group = Object.freeze({ code, territory: slot.territory, anchor, members: Object.freeze(routed) });
  return Object.freeze({ species: "gazelle", footprintM, memberCount: routed.length, group });
}

/**
 * Resolve one allotted persistent group, using canonical terrain by default.
 * Coordinates and ID come from the world's SEED slot, not the viewport. This
 * never writes world state, claims capacity for other groups, or changes any
 * legacy group. The density owner must use footprintM to reject boundary or
 * neighbouring-footprint conflicts before admitting the result.
 */
export function resolveDensitySpeciesGroup(slot: DensityGroupAnchor, species: DensitySpecies,
  terrain: DensitySpeciesTerrain = worldTerrain): DensitySpeciesGroup | null {
  if (!validAnchor(slot)) return null;
  if (species === "rabbit") return resolveRabbits(slot, terrain);
  if (species === "gazelle") return resolveGazelles(slot, terrain);
  return null;
}
