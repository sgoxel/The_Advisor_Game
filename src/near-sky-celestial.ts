export type NearSkyCelestial = {
  kind: "sun" | "moon" | "none";
  yawDeg: number;
  pitchDeg: number;
  strength: number;
};
/**
 * Authoritative near-camera caster, sampled from the existing local day.
 * This is the game's sky, not an Earth ephemeris. The gap between arcs
 * avoids two live casters and lets each fade independently at the horizon.
 */
export function nearSkyCelestial(localSecond: number, seedPhase: number): NearSkyCelestial {
  const hour = ((localSecond / 3600) % 24 + 24) % 24;
  const offset = 6 * Math.sin(seedPhase);
  const dayStart = 5.35, dayEnd = 19.85, moonStart = 20.20, moonEnd = 28.95;
  const moonHour = hour < 5 ? hour + 24 : hour;
  const arc = (kind: "sun" | "moon", t: number, peak: number, midYaw: number) => {
    const elevation = Math.sin(Math.PI * t) * peak;
    const fade = Math.min(1, elevation / 5);
    return {kind,yawDeg:midYaw+offset+(t-.5)*170,pitchDeg:90-elevation,strength:fade*fade*(3-2*fade)};
  };
  if (hour > dayStart && hour < dayEnd) return arc("sun", (hour-dayStart)/(dayEnd-dayStart), 46, -28);
  if (moonHour > moonStart && moonHour < moonEnd) return arc("moon", (moonHour-moonStart)/(moonEnd-moonStart), 38, 180);
  return {kind:"none",yawDeg:0,pitchDeg:90,strength:0};
}
