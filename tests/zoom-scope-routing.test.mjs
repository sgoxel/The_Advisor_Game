import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { classifyZoomScope, detectZoomScope } from "../tools/classify-zoom-scope.mjs";

const pr = (paths, patch) => classifyZoomScope({
  event: "pull_request", files: paths.map(path => ({ path, status: "M" })), sharedPatch: patch,
});
const vegetation = "src/grass-preview-driver.ts";
const main = "src/main.ts";
const release = "d1fd3ace4d323364f09a7a37723ab49c0033d782";
const git = (...args) => execFileSync("git", args, {encoding:"utf8"});

test("the exact previously published grass PR takes the short path", () => {
  const base = git("rev-parse", release + "^").trim();
  assert.equal(detectZoomScope("pull_request", base, release), "grass");
  assert.equal(pr([vegetation]), "grass");
});
test("a real navigation edit, mixed PR or unfamiliar shared wiring stays full", () => {
  assert.equal(pr(["src/navigation.ts"]), "full");
  const navigation = "9f9caa1733afdc3b80cae0469c6ab831eae03b29";
  const parent = git("rev-parse", navigation + "^").trim();
  assert(git("diff", "--name-only", parent, navigation).split(/\r?\n/).includes("src/navigation.ts"));
  assert.equal(detectZoomScope("pull_request", parent, navigation), "full");
  assert.equal(pr([vegetation, "src/navigation.ts"]), "full");
  assert.equal(pr([vegetation, main], "diff --git a/src/main.ts b/src/main.ts\n@@ -1 +1 @@\n-navigate();\n+navigate(2);"), "full");
  const patch = git("diff", "--unified=0", release+"^", release, "--", main);
  assert.equal(pr([vegetation, main], patch+"+navigate(2);\n"), "full");
  assert.equal(pr([vegetation, main], patch.replace('renderFrame,grassPreview','renderFrame,wrongFlag')), "full");
  assert.equal(pr([vegetation, main]), "full");
});
test("manual, missing, removal, rename, policy and tests-only cases stay full", () => {
  assert.equal(classifyZoomScope({event:"workflow_dispatch", files:[{path:vegetation,status:"M"}]}), "full");
  assert.equal(classifyZoomScope({event:"pull_request"}), "full");
  for (const status of ["D", "R", "?"]) assert.equal(classifyZoomScope({event:"pull_request", files:[{path:vegetation,status}]}), "full");
  assert.equal(pr([vegetation, ".github/workflows/zoom-validation.yml"]), "full");
  assert.equal(pr(["tests/grass-preview-angles.test.ts"]), "full");
  assert.equal(detectZoomScope("pull_request", "bad ref", release), "full");
});


test("exact classifier maintenance can verify routing without a visual matrix", () => {
  const policy = [".github/workflows/zoom-validation.yml", "tools/classify-zoom-scope.mjs", "tests/zoom-scope-routing.test.mjs"];
  assert.equal(pr(policy), "policy");
  assert.equal(pr([...policy, "src/navigation.ts"]), "full");
  assert.equal(pr(policy.slice(0, 2)), "full");
});
