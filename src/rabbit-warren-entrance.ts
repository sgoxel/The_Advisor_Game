import { canonicalCell, enuToPosition, type CanonicalPosition, type LonLat } from "./planet.ts";
import { isRabbitHabitat, RABBIT_TERRITORY_LEVEL, type RabbitSite, type RabbitWarren } from "./rabbit-warren.ts";

const SAMPLE_M = .25;
const APPROACH_STEPS = 8;
const MAX_GRADE = Math.tan(25 * Math.PI / 180);
const MIN_LANDING_SPACING_M = .7;

export type RabbitEntrance = Readonly<{
  code: string;
  mouth: CanonicalPosition;
  bearing: number;
  approaches: readonly Readonly<{ rabbitCode: string; points: readonly CanonicalPosition[] }>[];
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
      const approaches: RabbitEntrance["approaches"][number][] = [];
      const landings: { east: number; north: number }[] = [];
      for (let slot = 0; slot < count; slot++) {
        const angle = (bearing - 80 + 160 * slot / (count - 1)) * Math.PI / 180,
          east = Math.sin(angle), north = Math.cos(angle), points: CanonicalPosition[] = [mouth];
        const landing = { east: east * APPROACH_STEPS * SAMPLE_M, north: north * APPROACH_STEPS * SAMPLE_M };
        if (landings.some(p => Math.hypot(p.east - landing.east, p.north - landing.north) < MIN_LANDING_SPACING_M)) break;
        for (let step = 1; step <= APPROACH_STEPS; step++) {
          const p = enuToPosition({ east: east * SAMPLE_M * step, north: north * SAMPLE_M * step, up: 0 }, mouth),
            ground = read(p);
          if (!ground || Math.abs(ground.elevation - points[step - 1].elevation) > SAMPLE_M * MAX_GRADE) break;
          points.push(Object.freeze({ lon: p.lon, lat: p.lat, elevation: ground.elevation }));
        }
        if (points.length !== APPROACH_STEPS + 1) break;
        approaches.push(Object.freeze({ rabbitCode: existing[slot], points: Object.freeze(points) }));
        landings.push(landing);
      }
      if (approaches.length === count)
        return Object.freeze({ code, mouth, bearing, approaches: Object.freeze(approaches) });
    }
  }
  return null;
}
