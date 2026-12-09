/** From already-resolved farm plots only, associate a field with exactly one
 * farm. An explicit owner cannot borrow another owner's farm. An unowned
 * field has no authority to choose between multiple local farms. */
export function uniqueResolvedFarm<T extends Readonly<{ ownerId?: string }>>(
  farms: readonly T[], fieldOwnerId: string | undefined,
): T | undefined {
  let match: T | undefined;
  for (const farm of farms) {
    if (!farm.ownerId || (fieldOwnerId !== undefined && farm.ownerId !== fieldOwnerId)) continue;
    if (match) return undefined;
    match = farm;
  }
  return match;
}
