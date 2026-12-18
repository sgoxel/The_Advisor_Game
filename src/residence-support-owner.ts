/** Picks one candidate support for an already active portal. It cannot activate
 * a portal, change door authority, or install a surface into the world. */
export function chooseResidenceSupport<T>(
  activePortalKey: string | undefined,
  room: Readonly<{ portalKey: string; halfWidthM: number; depthM: number }> | undefined,
  acrossM: number,
  inwardM: number,
  stock: T | undefined,
  sampleOwnedRoom: () => T | undefined,
): T | undefined {
  if (!activePortalKey || !room || room.portalKey !== activePortalKey ||
      ![room.halfWidthM, room.depthM, acrossM, inwardM].every(Number.isFinite) ||
      room.halfWidthM <= 0 || room.depthM <= 0 ||
      Math.abs(acrossM) >= room.halfWidthM || inwardM <= 0 || inwardM >= room.depthM) return stock;
  return sampleOwnedRoom() ?? stock;
}
