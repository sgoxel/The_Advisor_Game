// Browser presentation preference only; never belongs to campaign or world state.
export const GRAPHICS_PREFERENCES_KEY = "advisor.graphics.v1";
export const FPS_DISTANCES = [60, 90, 120, 150, 180, 250, 750, 1_000, 1_500, 2_000] as const;
export const GRAPHICS_QUALITIES = ["auto", "low", "medium", "high"] as const;
export type FpsDistance = typeof FPS_DISTANCES[number];
export type GraphicsQuality = typeof GRAPHICS_QUALITIES[number];
export type GraphicsPreferences = { distanceM: FpsDistance; quality: GraphicsQuality };
export const DEFAULT_GRAPHICS = Object.freeze({ distanceM: 1_000, quality: "auto" } satisfies GraphicsPreferences);

export function validGraphicsPreferences(value: unknown): GraphicsPreferences {
  const input = (typeof value === "object" && value !== null ? value : {}) as Partial<GraphicsPreferences>;
  return {
    // Retired 500 m saves (and malformed distances) use the current FPS default.
    distanceM: FPS_DISTANCES.includes(input.distanceM as FpsDistance) ? input.distanceM! : DEFAULT_GRAPHICS.distanceM,
    quality: GRAPHICS_QUALITIES.includes(input.quality as GraphicsQuality) ? input.quality! : DEFAULT_GRAPHICS.quality,
  };
}
export function readGraphicsPreferences(read: () => string | null): GraphicsPreferences {
  try { return validGraphicsPreferences(JSON.parse(read() ?? "null")); }
  catch { return { ...DEFAULT_GRAPHICS }; }
}
export function storeGraphicsPreferences(write: (value: string) => void, value: GraphicsPreferences): boolean {
  try { write(JSON.stringify(validGraphicsPreferences(value))); return true; }
  catch { return false; }
}
export function fixedGraphicsRatio(quality: GraphicsQuality, nativeRatio: number): number | undefined {
  if (quality === "auto") return undefined;
  const scale = { low: .5, medium: .75, high: 1 }[quality];
  return Math.max(.25, (nativeRatio || 1) * scale);
}
