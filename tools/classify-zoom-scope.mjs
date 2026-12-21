import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const POLICY = new Set([".github/workflows/zoom-validation.yml", "tools/classify-zoom-scope.mjs", "tests/zoom-scope-routing.test.mjs"]);

const VEGETATION = new Set([
  "src/grass-preview-driver.ts",
  "src/ground-billboard-driver.ts",
  "tests/grass-default-sector.test.ts",
  "tests/grass-distance-density.test.ts",
  "tests/grass-preview-angles.test.ts",
  "tests/grass-preview-density.test.ts",
  "tests/grass-preview-slots.test.ts",
  "tests/ground-billboard.test.ts",
  "tests/billboard-edge-guard.test.ts",
  "tests/fixtures/grass-release/browser.mjs",
]);

// Only exact, previously reviewed vegetation wiring edits in the shared entry
// point qualify. A new statement, including a grass-related statement, is not
// automatically excluded from full zoom validation.
const SHARED_GRASS_EDITS = new Set([
  '-import type {createGroundBillboardDriver,BillboardInput} from "./ground-billboard-driver.ts";',
  '+import type {createGroundBillboardDriver,BillboardInput} from "./grass-preview-driver.ts";',
  '-      const grassDriver=grassPreview?import("./grass-preview-driver.ts"):import("./ground-billboard-driver.ts");',
  '+      const grassDriver=import("./grass-preview-driver.ts");',
  '-        groundBillboards=createGroundBillboardDriver(app,flatRoot,renderFrame);',
  '+        groundBillboards=createGroundBillboardDriver(app,flatRoot,renderFrame,grassPreview);',
]);

function reviewedMainHunks(patch) {
  if (typeof patch !== "string" || !patch.startsWith("diff --git a/src/main.ts b/src/main.ts\n")) return false;
  let inHunk = false;
  const changes = [];
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith("@@ ")) inHunk = true;
    else if (!inHunk) continue;
    else if (line.startsWith("+") || line.startsWith("-")) changes.push(line);
    else if (line && !line.startsWith(" ") && line !== "\\ No newline at end of file") return false;
  }
  return changes.length === SHARED_GRASS_EDITS.size &&
    new Set(changes).size === SHARED_GRASS_EDITS.size &&
    changes.every(line => SHARED_GRASS_EDITS.has(line));
}

export function classifyZoomScope({ event, files, sharedPatch }) {
  if (event !== "pull_request" || !Array.isArray(files) || !files.length) return "full";
  // Routing-only maintenance may validate itself without an unrelated visual matrix.
  // GitHub Pages' independent standard build still runs.
  if (files.length === POLICY.size &&
      new Set(files.map(entry => entry?.path)).size === POLICY.size &&
      files.every(entry => entry && ["M", "A"].includes(entry.status) && POLICY.has(entry.path))) return "policy";
  let driver = false;
  for (const entry of files) {
    if (!entry || !["M", "A"].includes(entry.status)) return "full";
    if (entry.path === "src/main.ts") {
      if (entry.status !== "M" || !reviewedMainHunks(sharedPatch)) return "full";
      continue;
    }
    if (!VEGETATION.has(entry.path)) return "full";
    if (entry.path === "src/grass-preview-driver.ts" || entry.path === "src/ground-billboard-driver.ts") driver = true;
  }
  return driver ? "grass" : "full";
}

export function detectZoomScope(event, base, head) {
  if (event !== "pull_request" || !/^[a-f0-9]{40}$/i.test(base ?? "") || !/^[a-f0-9]{40}$/i.test(head ?? "")) return "full";
  try {
    const diff = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1024 * 1024 });
    const start = diff("merge-base", base, head).trim();
    if (!/^[a-f0-9]{40}$/i.test(start)) return "full";
    const raw = diff("diff", "--name-status", "--no-renames", "-z", start, head, "--");
    if (!raw.endsWith("\0")) return "full";
    const tokens = raw.slice(0, -1).split("\0");
    if (tokens.length % 2) return "full";
    const files = Array.from({ length: tokens.length / 2 }, (_, i) => ({
      status: tokens[i * 2], path: tokens[i * 2 + 1],
    }));
    const sharedPatch = files.some(file => file.path === "src/main.ts")
      ? diff("diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=0", start, head, "--", "src/main.ts")
      : undefined;
    return classifyZoomScope({ event, files, sharedPatch });
  } catch {
    return "full";
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const scope = detectZoomScope(process.env.GITHUB_EVENT_NAME, process.env.BASE_SHA, process.env.HEAD_SHA);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `scope=${scope}\n`);
  console.log(scope);
}
