import { canonicalCell, enuToPosition, positionToEnu, type CanonicalPosition, type LonLat } from "./planet.ts";
import { isRabbitHabitat, proveForagePath, RABBIT_TERRITORY_LEVEL, type ForagePath, type Rabbit, type RabbitSite, type RabbitWarren } from "./rabbit-warren.ts";

const SAMPLE_M = .25;
const APPROACH_STEPS = 8;
export const RABBIT_THROAT_STEPS = 3;
export const RABBIT_STRAIGHT_EXIT_STEPS = 2;
const THROAT_DEPTH_M = [.41, .24, .07] as const;
const MAX_GRADE = Math.tan(25 * Math.PI / 180);
const MIN_LANDING_SPACING_M = .7;

export type RabbitEntrance = Readonly<{
  code: string;
  mouth: CanonicalPosition;
  bearing: number;
  throat: readonly CanonicalPosition[];
  approaches: readonly Readonly<{ rabbitCode: string; points: readonly CanonicalPosition[]; forage?: ForagePath }>[];
}>;

/** Prove a shared mouth and separate outside landing spots, before replacing
 * the independent live rabbit anchors. Paths may meet at the mouth: the
 * future movement schedule must reserve that crossing, not open all at once. */
export function proveRabbitEntrance(warren: RabbitWarren, seed: string, generation: string,
  sample: (point: LonLat) => RabbitSite): RabbitEntrance | null {
  const code = `${warren.code}/ENTRANCE/0`;
  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) hash = Math.imul(hash ^ code.charCodeAt(i), 16777619);
  const digest = hash >>> 0, count = 4 + (digest >>> 16) % 2;
  const existing = warren.rabbits.map(rabbit => rabbit.code);
  for (let i = existing.length; i < count; i++) existing.push(`${warren.code}/MEMBER/${i}`);

  const read = (point: LonLat): RabbitSite | null => {
    if (canonicalCell(point.lon, point.lat, RABBIT_TERRITORY_LEVEL, seed, generation).id !== warren.territory) return null;
    const site = sample(point);
    return isRabbitHabitat(site) ? site : null;
  };

  // Pick an existing proven home as a candidate, in stable order. A bad
  // approach cancels the whole fan, not just one of its den members.
  for (const { position } of warren.rabbits) {
    const site = read(position);
    if (!site) continue;
    const mouth = Object.freeze({ lon: position.lon, lat: position.lat, elevation: site.elevation });
    for (const turn of [0, 120, 240]) {
      const bearing = (digest % 360 + turn) % 360;
      const rad = bearing * Math.PI / 180, alongE = Math.sin(rad), alongN = Math.cos(rad);
      const throat: CanonicalPosition[] = [];
      for (let step = RABBIT_THROAT_STEPS; step >= 1; step--) {
        const p = enuToPosition({ east: -alongE * step * SAMPLE_M, north: -alongN * step * SAMPLE_M, up: 0 }, mouth),
          sampled = read(p), lastY = throat.at(-1)?.elevation;
        if (!sampled || (lastY !== undefined && Math.abs(sampled.elevation - lastY) > MAX_GRADE * SAMPLE_M)) break;
        throat.push(Object.freeze({ lon: p.lon, lat: p.lat, elevation: sampled.elevation }));
      }
      if (throat.length !== RABBIT_THROAT_STEPS || Math.abs(throat[throat.length - 1].elevation - mouth.elevation) > MAX_GRADE * SAMPLE_M) continue;
      const approaches: RabbitEntrance["approaches"][number][] = [];
      const landings: { east: number; north: number }[] = [];
      for (let slot = 0; slot < count; slot++) {
        const angle = (bearing - 80 + 160 * slot / (count - 1)) * Math.PI / 180,
          east = Math.sin(angle), north = Math.cos(angle), points: CanonicalPosition[] = [mouth];
        const straightM = RABBIT_STRAIGHT_EXIT_STEPS * SAMPLE_M,
          measure = (step: number) => {
            const lead = Math.min(step * SAMPLE_M, straightM), leg = Math.max(0, step * SAMPLE_M - straightM);
            return { east: alongE * lead + east * leg, north: alongN * lead + north * leg };
          };
        const landing = measure(APPROACH_STEPS);
        if (landings.some(p => Math.hypot(p.east - landing.east, p.north - landing.north) < MIN_LANDING_SPACING_M)) break;
        for (let step = 1; step <= APPROACH_STEPS; step++) {
          const p = enuToPosition({ ...measure(step), up: 0 }, mouth),
            ground = read(p);
          if (!ground || Math.abs(ground.elevation - points[step - 1].elevation) > SAMPLE_M * MAX_GRADE) break;
          points.push(Object.freeze({ lon: p.lon, lat: p.lat, elevation: ground.elevation }));
        }
        if (points.length !== APPROACH_STEPS + 1) break;
        approaches.push(Object.freeze({ rabbitCode: existing[slot], points: Object.freeze(points) }));
        landings.push(landing);
      }
      if (approaches.length === count) {
        const members = approaches.map(({ rabbitCode, points }): Rabbit => ({ code: rabbitCode, position: points[points.length - 1] })),
          routed: Rabbit[] = [];
        const group = approaches.map((route, i) => {
          const p = route.points, direction = positionToEnu(p[p.length - 1], p[p.length - 2]),
            heading = (Math.atan2(direction.east, direction.north) * 180 / Math.PI + 360) % 360,
            others = members.filter((_, j) => j !== i),
            lanes = approaches.filter((_, j) => j !== i).map(path => path.points),
            forage = proveForagePath(members[i], warren.territory, seed, generation, sample, others, routed,
              { bearing: heading, lanes });
          routed.push(forage ? { ...members[i], foragePath: forage } : members[i]);
          return forage ? Object.freeze({ ...route, forage }) : route;
        });
        return Object.freeze({ code, mouth, bearing,
          throat: Object.freeze(throat.map((p, i) => Object.freeze({ ...p, elevation: p.elevation - THROAT_DEPTH_M[i] }))),
          approaches: Object.freeze(group) });
      }
    }
  }
  return null;
}
