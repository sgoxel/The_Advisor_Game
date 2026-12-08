/** World authority and the emitted mesh use the same farm-local metre layout.
 * +Z is the open front and no new area outside the farm is reserved. */
export function horseStableLayout(widthM: number, depthM: number) {
  if (!Number.isFinite(widthM) || !Number.isFinite(depthM) || widthM < 17.5 || depthM < 12) return null;
  const stalls = 3, partitionM = .28, storeWidthM = widthM * .44;
  const bayStartM = -widthM / 2 + storeWidthM, bayWidthM = (widthM - storeWidthM) / stalls;
  const bayCentresM = Array.from({ length: stalls }, (_, i) => bayStartM + (i + .5) * bayWidthM);
  return { stalls, partitionM, storeWidthM, bayStartM, bayWidthM, bayCentresM, openingHeightM: 3.65 };
}
