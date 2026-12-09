// Native proof owner graph. Do not hash the whole game: unrelated UI, foliage
// presentation, docs, assets, or other actors must not disable this eagle.
import {createHash} from "node:crypto";
import {existsSync,readFileSync} from "node:fs";
import {dirname,normalize,resolve,relative,join,sep} from "node:path";
import ts from "typescript";

const ENTRY=["src/tile-render-worker.ts","src/highland-eagle-scene.ts","src/eagle-native-support-packet.ts"];
// Only these compositor declarations transform/upload native mesh coordinates.
// Main's unrelated UI, camera controls, actors and navigation are not inputs.
const COMPOSITOR_POLICY=["applyTileRenderTransform","uploadGeometry"];
const BUILDER_PACKAGES=["typescript","vite","rolldown","playcanvas"];
const REPOSITORY_TOOLING=["tools/eagle-proof-inputs.mjs","vite.config.ts"];
const sha=b=>createHash("sha256").update(b).digest("hex");
const slash=p=>p.split(sep).join("/");
const parse=(file,source)=>ts.createSourceFile(file,source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.TS);
export function eagleProofInputScope(root=process.cwd()){
  const files=new Set(),records=new Map(),external=new Set(BUILDER_PACKAGES);
  function record(name,bytes){records.set(name,sha(bytes));}
  function include(relativePath,inspect=false){
    const file=slash(normalize(relativePath));
    if(file.startsWith("../")||file.startsWith("/")||file===".."||!existsSync(join(root,file)))
      throw new Error("Unresolved native eagle proof input: "+file);
    if(files.has(file))return;
    const source=readFileSync(join(root,file));
    files.add(file);record(file,source);
    if(!inspect||!/\.[mc]?ts$/.test(file))return;
    const ast=parse(file,source.toString("utf8"));
    function follow(spec,relativeOnly=false){
      if(spec.startsWith(".")){
        const dep=slash(relative(root,resolve(root,dirname(file),spec)));
        if(dep==="src/main.ts")throw new Error("A whole-game dependency would defeat native proof scope");
        include(dep,true);
      }else if(!relativeOnly&&!spec.startsWith("node:"))
        external.add(spec.startsWith("@")?spec.split("/").slice(0,2).join("/"):spec.split("/")[0]);
    }
    function visit(node){
      if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)){
        const clause=node.importClause,b=clause?.namedBindings;
        const typesOnly=clause?.isTypeOnly||(!clause?.name&&b&&ts.isNamedImports(b)&&
          b.elements.length>0&&b.elements.every(e=>e.isTypeOnly));
        if(!typesOnly)follow(node.moduleSpecifier.text);
      }else if(ts.isExportDeclaration(node)&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)&&!node.isTypeOnly){
        const e=node.exportClause, typeOnly=e&&ts.isNamedExports(e)&&e.elements.length>0&&e.elements.every(x=>x.isTypeOnly);
        if(!typeOnly)follow(node.moduleSpecifier.text);
      }else if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword){
        const a=node.arguments[0];
        if(!a||!ts.isStringLiteral(a))throw new Error("Audit dynamic native proof input: "+file);
        // Audit-owned exclusion: this is an optional CONSUMER of already
        // emitted geometry. It packs dog observations and cannot modify the
        // native eagle input layers. Static imports of this module are never
        // exempt; additions/changes to renderer ownership require review.
        if(!(file==="src/tile-render-worker.ts"&&a.text==="./dog-stream-survey.ts"))follow(a.text);
      }else if(ts.isNewExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==="URL"){
        const args=node.arguments,a=args?.[0];
        if(a&&ts.isStringLiteral(a)&&args?.[1]?.getText(ast)==="import.meta.url"&&a.text.startsWith("."))
          follow(a.text,true);
      }
      ts.forEachChild(node,visit);
    }
    visit(ast);
  }
  for(const file of ENTRY)include(file,true);
  for(const file of REPOSITORY_TOOLING)include(file);
  const file="src/main.ts",main=parse(file,readFileSync(join(root,file),"utf8"));
  for(const name of COMPOSITOR_POLICY){
    const matches=main.statements.filter(s=>ts.isFunctionDeclaration(s)&&s.name?.text===name);
    if(matches.length!==1)throw new Error("Missing native compositor contract: "+name);
    // Canonical TypeScript print avoids line numbering and surrounding UI edits.
    record(file+"::"+name,ts.createPrinter({removeComments:true}).printNode(ts.EmitHint.Unspecified,matches[0],main));
  }
  const lock=JSON.parse(readFileSync(join(root,"package-lock.json"),"utf8"));
  const packages=lock.packages??{}, todo=[...external], visited=new Set();
  for(const name of todo){
    if(visited.has(name))continue;
    visited.add(name);
    const meta=packages["node_modules/"+name];
    if(!meta)throw new Error("Unresolved native proof toolchain package: "+name);
    record("package-lock.json::"+name,JSON.stringify(meta));
    todo.push(...Object.keys(meta.dependencies??{}),...Object.keys(meta.optionalDependencies??{}));
  }
  return Object.fromEntries([...records].sort(([a],[b])=>a<b?-1:a>b?1:0));
}
export function eagleProofInputHash(root=process.cwd()){
  return sha(JSON.stringify(eagleProofInputScope(root)));
}
if(process.argv[1]?.endsWith("/eagle-proof-inputs.mjs")){
  if(process.argv.includes("--list"))console.log(JSON.stringify(eagleProofInputScope(),null,2));
  else console.log(eagleProofInputHash());
}
