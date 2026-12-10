/** Recovery must clear the stricter budget basis before retrying urgent work.
 * Keep this main-thread presentation policy out of the native terrain worker. */
export function urgentTerrainTrimPressure(ledgerBytes:number,admissionEstimateBytes:number){
  return Math.max(ledgerBytes,admissionEstimateBytes);
}
