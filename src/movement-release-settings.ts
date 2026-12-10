/** Verified movement releases are on at the ordinary game entry.
 * Historical opt-in links still work; explicit opt-outs remain useful for diagnostics.
 */
export function movementReleaseSettings(search?: string) {
  const query = new URLSearchParams(search);
  return {
    residentFocus: query.get("resident-focus") !== "0",
    animalFocus: query.get("animal-focus") !== "0",
  };
}
