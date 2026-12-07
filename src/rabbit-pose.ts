import type { AssetMesh } from "./asset-meshes.ts";

export const RABBIT_POSES = ["rest", "forage", "tucked", "hop-gather", "hop-flight", "hop-land"] as const;
export type RabbitPose = typeof RABBIT_POSES[number];

function smoothstep(v: number) {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
}

/** Render-only gait for the already-proved outside route. An integer number of
 * cycles fits each leg of the trip, so both ends are on the ground. */
export function rabbitForageHop(elapsed: number, duration: number): { pose: RabbitPose; liftM: number; pitch: number } {
  if (elapsed <= 0 || elapsed >= duration) return { pose: "rest", liftM: 0, pitch: 0 };
  const cycles = Math.max(1, Math.round(duration / 24)), step = elapsed * cycles / duration,
    phase = step - Math.floor(step);
  if (phase === 0) return { pose: "rest", liftM: 0, pitch: 0 };
  if (phase < .26) return { pose: "hop-gather", liftM: 0, pitch: 0 };
  if (phase >= .76) return { pose: "hop-land", liftM: 0, pitch: 0 };
  const flight = (phase - .26) / .50, liftM = .105 * 4 * flight * (1 - flight);
  return { pose: "hop-flight", liftM, pitch: 3 * (1 - 2 * flight) * (liftM / .105) };
}

/** Shared lowered-head pose for the baked metric rabbit at either LOD.
 * Blend around the neck, not the terrain: legs, hindquarters and the ground
 * contact origin do not follow the head. Identical positions across material
 * primitives receive identical transforms. No rig or transform per rabbit. */
export function rabbitPoseMesh(source: AssetMesh, pose: RabbitPose): AssetMesh {
  if (pose === "rest") return source;
  const positions = source.positions.slice(), neckY = .17, neckZ = .036;
  for (let i = 0; i < positions.length; i += 3) {
    if (pose === "tucked") {
      // Keep the planted feet, lower the chest and fold the ear silhouette.
      const y = positions[i + 1];
      if (y > .08) positions[i + 1] = .08 + (y - .08) * .56;
      continue;
    }
    const y = positions[i + 1], z = positions[i + 2];
    if (pose === "hop-gather" || pose === "hop-flight" || pose === "hop-land") {
      if (pose === "hop-flight") {
        // Fold the hind feet beneath the body in flight; no root motion here.
        const paw = (1 - smoothstep(y / .15)) * (1 - smoothstep((z + .055) / .12));
        positions[i + 1] = y + .044 * paw;
        positions[i + 2] = z + .055 * paw;
      } else if (y > .055) {
        const fore = smoothstep((z + .05) / .17),
          compress = pose === "hop-gather" ? .22 - .1 * fore : .09 + .16 * fore;
        positions[i + 1] = .055 + (y - .055) * (1 - compress);
      }
      continue;
    }
    const weight = smoothstep((y - .105) / .105) * smoothstep((z + .012) / .108);
    if (!weight) continue;
    const angle = .67 * weight, c = Math.cos(angle), s = Math.sin(angle);
    positions[i + 1] = neckY + c * (y - neckY) - s * (z - neckZ);
    positions[i + 2] = neckZ + s * (y - neckY) + c * (z - neckZ);
  }
  return { ...source, positions };
}
