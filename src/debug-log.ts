import { readBuildInfo } from "./build-info.ts";
import { debugMode } from "./debug-mode.ts";

const LABELS = {
  "loading-started": ["INFO", "Loading started"],
  "controls-ready": ["INFO", "Game controls ready"],
  "renderer-webgpu": ["INFO", "WebGPU renderer initialised"],
  "renderer-webgl2": ["INFO", "WebGL2 renderer initialised"],
  "renderer-lost": ["WARN", "Renderer lost"],
  "renderer-restored": ["INFO", "Renderer restored"],
  "runtime-error": ["ERROR", "Browser runtime error"],
  "promise-error": ["ERROR", "Unhandled operation failed"],
  "startup-error": ["ERROR", "Startup failed"],
  "physics-room-ready": ["INFO", "Millwell object physics ready to try"],
  "physics-push": ["INFO", "Object push applied"],
  "physics-toss": ["INFO", "Object toss applied"],
  "physics-unavailable": ["WARN", "Object physics could not start"],
  "physics-field-complete": ["INFO", "320-prop field sample completed"],
  "physics-field-invalid": ["WARN", "Physics field sample interrupted"],
} as const;

type EventCode = keyof typeof LABELS;
type RecordEntry = Readonly<{ time: string; kind: EventCode }>;

export function createDebugLog(capacity = 100, now = () => new Date()) {
  const entries: RecordEntry[] = [];
  const subscribers = new Set<() => void>();
  const cap = Number.isFinite(capacity) ? Math.max(1, Math.min(100, Math.floor(capacity))) : 100;
  return {
    record(kind: unknown): boolean {
      if (typeof kind !== "string" || !Object.hasOwn(LABELS, kind)) return false;
      entries.push(Object.freeze({ kind: kind as EventCode, time: now().toISOString() }));
      if (entries.length > cap) entries.shift();
      for (const subscriber of subscribers) subscriber();
      return true;
    },
    snapshot: (): readonly RecordEntry[] => entries.slice(),
    subscribe(subscriber: () => void) {
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    },
  };
}

export const debugLog = createDebugLog();

export function formatDebugLog(entries: readonly RecordEntry[], build = readBuildInfo()): string {
  const version = /^[0-9A-Za-z.+-]{1,40}$/.test(build.version) ? build.version : "unknown";
  const sha = /^(?:[a-f0-9]{7,40}|local)$/i.test(build.shortSha) ? build.shortSha : "unknown";
  return [
    `The Advisor Game | Build ${version} (${sha})`,
    ...entries.map(({ time, kind }) => {
      const [level, label] = LABELS[kind];
      return `${time} [${level}] ${label}`;
    }),
  ].join("\n");
}

export function mountDebugLog(doc: Document): void {
  const panel = doc.getElementById("region-panel");
  const pane = doc.getElementById("region-pane-debug-log");
  const output = doc.getElementById("debug-log-output") as HTMLTextAreaElement | null;
  const copy = doc.getElementById("debug-log-copy");
  const status = doc.getElementById("debug-log-copy-status");
  const toggle = doc.getElementById("debug-mode-switch") as HTMLInputElement | null;
  const modeStatus = doc.getElementById("debug-mode-status");
  const content = doc.getElementById("debug-log-content");
  if (!panel || !pane || !output || !copy || !status || !toggle || !modeStatus || !content) return;
  const visible = () => debugMode.enabled && !pane.hidden && !panel.classList.contains("minimized");
  const render = () => {
    if (!visible()) return;
    output.value = formatDebugLog(debugLog.snapshot());
  };
  const syncMode=()=>{
    toggle.checked=debugMode.enabled;
    content.hidden=!debugMode.enabled;
    modeStatus.textContent=debugMode.enabled?"On for this session. Locked game doors can be opened for testing.":
      "Off. Normal door permissions apply.";
    if(!debugMode.enabled){output.value="";status.textContent="";}
    render();
  };
  toggle.addEventListener("change",()=>debugMode.setEnabled(toggle.checked));
  debugMode.subscribe(syncMode);
  syncMode();
  const observer = new MutationObserver(render);
  observer.observe(panel, { attributes: true, attributeFilter: ["class"] });
  observer.observe(pane, { attributes: true, attributeFilter: ["hidden"] });
  debugLog.subscribe(render);
  copy.addEventListener("click", async () => {
    if (!visible()) return;
    render();
    try {
      const clipboard = doc.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('Clipboard unavailable');
      await clipboard.writeText(output.value);
      if(visible())status.textContent = "Copied.";
    } catch {
      if (!visible()) return;
      output.focus();
      output.select();
      status.textContent = "Selected. Use your browser's Copy command.";
    }
  });
}

