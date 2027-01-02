import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {staticTestTitles,validateReleaseSelectors} from "../tools/validate-release-selectors.mjs";

const {scripts} = JSON.parse(readFileSync(new URL("../package.json", import.meta.url),"utf8"));
const readTitles = path => staticTestTitles(ts,path,
  readFileSync(new URL("../"+path,import.meta.url),"utf8"));

test("every configured release selector fragment names a static test; a missing terrace fragment cannot silently pass",()=>{
  const rows = validateReleaseSelectors(scripts,readTitles);
  assert.ok(rows.some(row => row.script==="test:s006:focused"),"nested focused script must be checked");
  const terrace = rows.find(row => row.alternative==="terraces keep the door clear");
  assert.ok(terrace && terrace.matches.some(row =>
    row.path==="tests/town-props-geometry.test.ts" && row.title.includes("café terraces")));
  const missing = {...scripts,"test:release":scripts["test:release"].replace(
    "terraces keep the door clear","terraces missing title")};
  assert.throws(()=>validateReleaseSelectors(missing,readTitles),/matches zero static test titles.*terraces missing title/);
  const mojibake = {...scripts,"test:release":scripts["test:release"].replace(
    "terraces keep the door clear","town props: cafÃ© terraces keep the door clear")};
  assert.throws(()=>validateReleaseSelectors(mojibake,readTitles),/Unsupported release selector fragment/);
});

test("static selector audit rejects empty/unsupported selector grammar and missing test scripts instead of accepting partial scope",()=>{
  const fixture = name => ["valid test title"];
  for (const pattern of ["valid|missing","valid||title","valid.*title"]) {
    const source={"test:release":'node --test --test-name-pattern="'+pattern+'" tests/a.test.ts'};
    assert.throws(()=>validateReleaseSelectors(source,fixture));
  }
  assert.throws(()=>validateReleaseSelectors({"test:release":"npm run nonexistent"},fixture),/Missing test script/);
  assert.throws(()=>validateReleaseSelectors({"test:release":"npm run test:release"},fixture),/Cyclic test script/);
  assert.deepEqual(staticTestTitles(ts,"fixture.test.ts",
    'test("plain",()=>{});test.skip("skipped",()=>{});test.todo("todo");re.test("not a test");test(dynamic,()=>{});'),
    ["plain"]);
});
