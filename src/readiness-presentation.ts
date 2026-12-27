/** Only presentation labels. SEED, terrain and Simulation own their own readiness. */
export function terrainProgressText(percent: number): string {
  return `Terrain ${Math.max(0, Math.min(100, Math.round(percent)))}%`;
}

/** 100% is coherent terrain, not an invented completed resident interaction. */
export function terrainLoadingMessage(percent: number, regularMessage: string): string {
  return percent >= 100
    ? "Terrain ready. Resident information loads separately."
    : regularMessage;
}

/** Pending means the exact current-view authoritative query has not completed.
 * `bounded` marks an answer that stopped at its actor evaluation budget: every
 * resident in it is exact, but the set is not the whole view, so it must not be
 * labelled as if the whole population settled. */
export function residentFactSuffix(requested: boolean, ready: boolean, bounded = false): string {
  if (!requested) return "";
  if (!ready) return " · residents pending";
  return bounded ? " · residents ready (bounded)" : " · residents ready";
}

/** Rendered terrain is not fully detailed just because a coarse preview exists. */
export function terrainDetailLabel(coherent: boolean, currentDetailSettled: boolean): string {
  if (!coherent) return "preparing terrain";
  return currentDetailSettled ? "ready" : "refining detail";
}

/** A retained old view is usable, but not the map scale just requested. */
export function zoomPreparationLabel(currentBlend: number, requestedBlend: number, destinationReady: boolean): string | undefined {
  if (destinationReady || Math.abs(requestedBlend - currentBlend) <= 0.001) return undefined;
  return requestedBlend < currentBlend ? "Preparing local map…" : "Preparing globe view…";
}

/** The initial 100% milestone is the first genuinely usable current view,
 * not merely an available coarse terrain preview. Keep player access open
 * while authoritative resident facts and required fine geometry settle. */
export function initialWorldReady(
  coherentTerrain: boolean,
  requiredDetailSettled: boolean,
  residentFactRequested: boolean,
  residentFactReady: boolean,
): boolean {
  return coherentTerrain && requiredDetailSettled &&
    (!residentFactRequested || residentFactReady);
}

/** Opening the map after a bounded wait is not the same as finishing it. */
export function initialLoadingTimeoutStatus(terrainReady: boolean, residentFactPending: boolean, inspectionPending=false) {
  const outstanding=[...(terrainReady?[]:["terrain detail"]),...(residentFactPending?["resident information"]:[]),...(inspectionPending?["first-person view"]:[])];
  const names=outstanding.length<2?outstanding[0]:outstanding.length===2?outstanding.join(" and "):outstanding.slice(0,-1).join(", ")+" and "+outstanding.at(-1);
  return {message: names?`Opening the map while ${names} ${outstanding.length===1?"loads":"load"}…`:"Opening the map while initial readiness is unconfirmed…"};
}
