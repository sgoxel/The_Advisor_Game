/** A legal route expressed in one local east/north frame. Each corner, stop,
 * and change of activity is a boundary at its actual Fantasy time. Do not
 * create these routes from rendered actors or extrapolate beyond their ends. */
export type TimedFootPoint = Readonly<{ tick: number; eastM: number; northM: number }>;
export type FaunaApproach = Readonly<{
  tick: number;
  separationM: number;
  awayEast: number;
  awayNorth: number;
}>;

function validPath(path: readonly TimedFootPoint[]) {
  return path.every((p, i) => Number.isFinite(p.tick) && Number.isFinite(p.eastM) &&
    Number.isFinite(p.northM) && (!i || path[i - 1].tick < p.tick));
}

/** First same-time entry into a proximity radius by an approaching resident.
 * Evaluates both trajectories on their intersecting time spans; never uses
 * the chord between the whole window's endpoints. Indoor/blocked portions
 * must be omitted by the caller as separate windows (not joined across gaps).
 * A stationary resident does not qualify even if the animal moves toward it. */
export function firstFaunaApproach(
  resident: readonly TimedFootPoint[], animal: readonly TimedFootPoint[], radiusM: number,
): FaunaApproach | null {
  if (!Number.isFinite(radiusM) || radiusM <= 0 || !validPath(resident) || !validPath(animal))
    throw new RangeError("Expected finite metric points in strictly increasing Fantasy time and a positive radius");
  let i = 1, j = 1;
  while (i < resident.length && j < animal.length) {
    const r0 = resident[i - 1], r1 = resident[i], a0 = animal[j - 1], a1 = animal[j];
    const start = Math.max(r0.tick, a0.tick), end = Math.min(r1.tick, a1.tick);
    if (start < end) {
      const rt = r1.tick - r0.tick, at = a1.tick - a0.tick,
        re = (r1.eastM - r0.eastM) / rt, rn = (r1.northM - r0.northM) / rt,
        ve = (a1.eastM - a0.eastM) / at - re, vn = (a1.northM - a0.northM) / at - rn,
        e = a0.eastM + (start - a0.tick) * (ve + re) - (r0.eastM + (start - r0.tick) * re),
        n = a0.northM + (start - a0.tick) * (vn + rn) - (r0.northM + (start - r0.tick) * rn),
        speed2 = ve * ve + vn * vn, radial = e * ve + n * vn,
        outside = e * e + n * n - radiusM * radiusM;
      if (speed2 > 0 && radial < 0) {
        const disc = radial * radial - speed2 * outside;
        // Stable form of the first quadratic root. A tangent doesn't enter.
        const t = outside <= 0 ? 0 : disc > 0 ? outside / (-radial + Math.sqrt(disc)) : Infinity;
        if (t < end - start) {
          const de = e + ve * t, dn = n + vn * t, separationM = Math.hypot(de, dn);
          if (re * de + rn * dn > 0)
            return { tick: start + t, separationM, awayEast: de / separationM, awayNorth: dn / separationM };
        }
      }
    }
    // Half-open intervals: a contact exactly at a turn belongs to the next
    // segment and uses the new direction. Neither path extrapolates its end.
    if (r1.tick <= a1.tick) i++;
    if (a1.tick <= r1.tick) j++;
  }
  return null;
}
