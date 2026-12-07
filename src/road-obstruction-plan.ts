/** Durable canonical description of one bounded world incident. Position and
 * footprint are reconstructed from the SEED road, not copied from a save. */
export type RoadObstructionPlan = Readonly<{
  kind: "fallen-log";
  segment: number;
  stationPermille: number;
  durationSeconds: number;
}>;

export function validRoadObstructionPlan(value: unknown): value is RoadObstructionPlan {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const plan = value as Partial<RoadObstructionPlan>;
  return Object.keys(plan).length === 4 &&
    plan.kind === "fallen-log" &&
    Number.isSafeInteger(plan.segment) && plan.segment! >= 0 && plan.segment! < 16384 &&
    Number.isSafeInteger(plan.stationPermille) && plan.stationPermille! > 0 && plan.stationPermille! < 1000 &&
    Number.isSafeInteger(plan.durationSeconds) && plan.durationSeconds! > 0 && plan.durationSeconds! <= 300;
}
