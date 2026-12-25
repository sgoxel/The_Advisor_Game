/** Startup-only stale Vite chunk recovery. A changed canonical entry AND an
 * actual missing old same-origin hashed chunk are required. No polling or
 * requests during healthy boot, no campaign/storage deletion. */
export const STALE_CHUNK_ATTEMPT_KEY = "advisor.staleChunkRecovery.v1";
const MAX_HTML = 512 * 1024;
const IMPORT_FAILURE = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|failed to load module script/i;
const HASHED_JS = /^[A-Za-z0-9][A-Za-z0-9_-]*-[A-Za-z0-9_-]{6,}\.js$/;
const GAME_JS = /^game-[A-Za-z0-9_-]{6,}\.js$/;

export function isDynamicImportFailure(raw: unknown): boolean {
  return IMPORT_FAILURE.test(raw instanceof Error ? raw.message : String(raw ?? ""));
}

/** The directory of the actual page, never a URL supplied by the failure or
 * remote HTML. Normal Pages navigation is already this bare canonical URL. */
export function canonicalGamePage(pageUrl: string): URL | undefined {
  try {
    const page = new URL(pageUrl);
    if (!/^https?:$/.test(page.protocol) || page.username || page.password) return;
    if (!page.pathname.endsWith("/") && !page.pathname.endsWith("/index.html")) return;
    return new URL("./", page);
  } catch { return; }
}

function assetUrl(raw: string, page: URL, gameOnly = false): URL | undefined {
  try {
    const url = new URL(raw, page), prefix = page.pathname + "assets/";
    if (url.origin !== page.origin || url.username || url.password || url.search || url.hash || !url.pathname.startsWith(prefix)) return;
    const basename = url.pathname.slice(prefix.length);
    if (!(gameOnly ? GAME_JS : HASHED_JS).test(basename)) return;
    return url;
  } catch { return; }
}

/** Only the precise missing asset from a browser dynamic-import failure is
 * probeable. An arbitrary URL, an ordinary fetch error, dev module, or query
 * is not authority to fetch another resource. */
export function missingChunk(raw: unknown, page: URL): URL | undefined {
  if (!isDynamicImportFailure(raw)) return;
  const message = raw instanceof Error ? raw.message : String(raw ?? "");
  const matches = message.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  if (matches.length !== 1) return;
  return assetUrl(matches[0], page);
}

export function currentGameEntry(sources: readonly string[], page: URL): URL | undefined {
  const entries = sources.flatMap(src => { const url = assetUrl(src, page, true); return url ? [url] : []; });
  return entries.length === 1 ? entries[0] : undefined;
}

/** Only read the Vite game module src from the fetched same-origin HTML; no
 * DOM insertion, script execution, external requests, or href traversal. */
export function canonicalGameEntry(html: string, page: URL): URL | undefined {
  if (html.length > MAX_HTML) return;
  const sources: string[] = [];
  for (const match of html.matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = match[1];
    if (!/(?:^|\s)type\s*=\s*["']module["'](?:\s|$)/i.test(attrs)) continue;
    const src = /(?:^|\s)src\s*=\s*(["'])(.*?)\1/i.exec(attrs)?.[2];
    if (src) sources.push(src);
  }
  return currentGameEntry(sources, page);
}

type SessionMarker = Pick<Storage, "getItem" | "setItem">;
type Request = (url: string, init: RequestInit) => Promise<Response>;
export type StaleChunkOutcome =
  | { readonly action: "ignore" }
  | { readonly action: "report"; readonly reason: "offline" | "retry-used" | "unconfirmed" | "storage" | "network" }
  | { readonly action: "reload"; readonly canonical: string };
export type StaleChunkInput = Readonly<{
  raw: unknown; pageUrl: string; runningEntry: string; entrySources: readonly string[]; build: string;
  online: boolean; store: SessionMarker | undefined; request: Request;
  isReady?: () => boolean; timeoutMs?: number;
}>;

/** One auto-reload maximum between genuine world-ready completions, even if
 * deployment is changing repeatedly. A marker must be durably readable before
 * any navigation. A manual Retry never clears the user's saves. */
export async function recoverStaleChunk(input: StaleChunkInput): Promise<StaleChunkOutcome> {
  if (!isDynamicImportFailure(input.raw) || input.isReady?.()) return { action: "ignore" };
  if (!input.online) return { action: "report", reason: "offline" };
  const page = canonicalGamePage(input.pageUrl), old = page && missingChunk(input.raw, page), entry = page && currentGameEntry(input.entrySources, page), running = page && assetUrl(input.runningEntry, page, true);
  if (!page || !old || !entry || !running || running.href !== entry.href || !/^[0-9a-f]{40}$/i.test(input.build) || old.href === entry.href) return { action: "report", reason: "unconfirmed" };
  if (!input.store) return { action: "report", reason: "storage" };
  try { if (input.store.getItem(STALE_CHUNK_ATTEMPT_KEY) !== null) return { action: "report", reason: "retry-used" }; }
  catch { return { action: "report", reason: "storage" }; }
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const proof = async (): Promise<URL | undefined> => {
    const options: RequestInit = { cache: "no-store", credentials: "same-origin", mode: "same-origin", redirect: "error", signal: abort.signal };
    const missing = await input.request(old.href, { ...options, method: "HEAD" });
    if (abort.signal.aborted || (missing.status !== 404 && missing.status !== 410) || (missing.url && missing.url !== old.href)) return;
    const index = await input.request(page.href, { ...options, method: "GET", headers: { Accept: "text/html" } });
    if (abort.signal.aborted || !index.ok || (index.url && index.url !== page.href) || !/^text\/html(?:\s*;|$)/i.test(index.headers.get("content-type") ?? "") || Number(index.headers.get("content-length")) > MAX_HTML) return;
    const next = canonicalGameEntry(await index.text(), page);
    if (abort.signal.aborted || !next || next.href === entry.href || next.href === old.href) return;
    const available = await input.request(next.href, { ...options, method: "HEAD" });
    return !abort.signal.aborted && available.status === 200 && /^(?:application|text)\/(?:javascript|ecmascript)(?:\s*;|$)/i.test(available.headers.get("content-type") ?? "") && (!available.url || available.url === next.href) ? next : undefined;
  };
  try {
    const next = await Promise.race([proof(), new Promise<undefined>((resolve) => { timer = setTimeout(() => { abort.abort(); resolve(undefined); }, input.timeoutMs ?? 8000); })]);
    if (input.isReady?.()) return { action: "ignore" };
    if (!next) return { action: "report", reason: abort.signal.aborted ? "network" : "unconfirmed" };
    try {
      // Recheck after await: another failure handler could have won the race.
      if (input.store.getItem(STALE_CHUNK_ATTEMPT_KEY) !== null) return { action: "report", reason: "retry-used" };
      const marker = JSON.stringify({ failedBuild: input.build, failedEntry: entry.pathname, nextEntry: next.pathname });
      input.store.setItem(STALE_CHUNK_ATTEMPT_KEY, marker);
      if (input.store.getItem(STALE_CHUNK_ATTEMPT_KEY) !== marker) return { action: "report", reason: "storage" };
    } catch { return { action: "report", reason: "storage" }; }
    return { action: "reload", canonical: page.href };
  } catch { return input.isReady?.() ? { action: "ignore" } : { action: "report", reason: "network" }; }
  finally { if (timer !== undefined) clearTimeout(timer); abort.abort(); }
}

/** Called only by the existing genuine terrain/detail/resident readiness gate.
 * The loading timeout, import completion and visibility events cannot reset
 * the guard. A later independent stale deployment may then recover once. */
export function finishStaleChunkRecovery(ready: boolean, store: Pick<Storage, "getItem" | "removeItem"> | undefined): void {
  if (!ready || !store) return;
  try { if (store.getItem(STALE_CHUNK_ATTEMPT_KEY) !== null) store.removeItem(STALE_CHUNK_ATTEMPT_KEY); } catch { /* keep conservative guard */ }
}
