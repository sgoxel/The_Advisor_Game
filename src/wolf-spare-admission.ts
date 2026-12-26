/** Optional native wolf authority may use the existing spare-worker slot in
 * a settled FPS view, but never before current resident/detail readiness.
 * Map-only optional prefetch retains its original policy. */
export function wolfSpareViewAllowed(residentInspection:boolean,settledFps:boolean,residentReady:boolean){
 return !residentInspection||(settledFps&&residentReady);
}
