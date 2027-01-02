/**
 * Static release-selector integrity check. It deliberately validates the
 * project's current simple ASCII substring alternatives, not arbitrary shell
 * syntax or regexes. No test module is imported/executed. Unsupported selector
 * grammar fails closed rather than appearing to cover zero tests.
 *
 * Run on a changed release manifest or selected test names:
 *   node tools/validate-release-selectors.mjs
 * This is not runtime evidence that a selected test ran instead of skipping.
 */
import {readFileSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";

export function staticTestTitles(ts, path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length) throw Error("Invalid test source: "+path);
  const titles = [];
  const visit = node => {
    if (ts.isCallExpression(node) && /^(?:test|it)(?:\.only)?$/.test(node.expression.getText(source))) {
      const title = node.arguments[0];
      if (title && ts.isStringLiteralLike(title)) titles.push(title.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return titles;
}

export function validateReleaseSelectors(scripts, readTitles, entry = "test:release") {
  const rows = [], active = new Set();
  function visit(name) {
    if (active.has(name)) throw Error("Cyclic test script: "+name);
    const script = scripts[name];
    if (typeof script !== "string") throw Error("Missing test script: "+name);
    active.add(name);
    try {
      for (const command of script.split(" && ")) {
        const nested = /^npm run ([\w:-]+)$/.exec(command);
        if (nested) { visit(nested[1]); continue; }
        if (!command.includes("--test-name-pattern")) continue;
        const options = [...command.matchAll(/--test-name-pattern=(?:"([^"]+)"|'([^']+)')(?=\s|$)/g)];
        if (options.length !== 1 || !/\bnode\b.*(?:\s--test\s)/.test(command) ||
            (command.match(/--test-name-pattern/g) ?? []).length !== 1)
          throw Error("Unsupported test selector command in "+name+": "+command);
        const alternatives = (options[0][1] ?? options[0][2]).split("|");
        const paths = command.match(/(?:^|\s)(tests\/[\w./-]+\.(?:ts|mjs|js))(?=\s|$)/g)
          ?.map(path => path.trim()) ?? [];
        if (!paths.length || paths.some(path => path.split("/").includes("..")))
          throw Error("Missing or invalid selector test paths in "+name);
        const titles = paths.flatMap(path => readTitles(path).map(title => ({path,title})));
        for (const alternative of alternatives) {
          // The current release contract uses unanchored, simple literal ASCII
          // fragments. For that subset String.includes equals Node's regex
          // match semantics. Reject more complex input explicitly.
          if (!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(alternative))
            throw Error("Unsupported release selector fragment in "+name+": "+alternative);
          const matches = titles.filter(row => row.title.includes(alternative));
          if (!matches.length)
            throw Error("Release selector matches zero static test titles in "+name+": "+alternative);
          rows.push({script:name,alternative,matches});
        }
      }
    } finally { active.delete(name); }
  }
  visit(entry);
  if (!rows.length) throw Error("No release selector fragments discovered");
  return rows;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {default:ts} = await import("typescript");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const {scripts} = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const rows = validateReleaseSelectors(scripts, path =>
    staticTestTitles(ts,path,readFileSync(resolve(root,path),"utf8")));
  console.log("Static release selectors:",rows.length,"fragments, all match at least one test title");
}
