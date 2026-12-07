import type { AssetMesh } from "./asset-meshes.ts";

export const RABBIT_POSES = ["rest", "forage", "tucked"] as const;
export type RabbitPose = typeof RABBIT_POSES[number];

function smoothstep(v: number) {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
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
    const weight = smoothstep((y - .105) / .105) * smoothstep((z + .012) / .108);
    if (!weight) continue;
    const angle = .67 * weight, c = Math.cos(angle), s = Math.sin(angle);
    positions[i + 1] = neckY + c * (y - neckY) - s * (z - neckZ);
    positions[i + 2] = neckZ + s * (y - neckY) + c * (z - neckZ);
  }
  return { ...source, positions };
}
