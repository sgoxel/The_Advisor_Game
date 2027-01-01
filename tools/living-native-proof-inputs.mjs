import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname,join,resolve,relative,sep} from 'node:path';
import ts from 'typescript';
import {eagleProofInputScope} from './eagle-proof-inputs.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const slash=p=>p.split(sep).join('/');
/** Native recipe revision shared by local certificates: exact geometry input
 * graph already audited by eagle + the species producer/dependencies, not
 * unrelated UI or build timestamp. New dependencies fail closed if unresolved. */
export function livingNativeProofInputScope(species,root=process.cwd()){
 // Reuse ONLY the two shared compositor declarations; a changed bird atlas
 // is unrelated to a rabbit route and must not invalidate its durable key.
 const shared=eagleProofInputScope(root),records=new Map();
 for(const name of ["src/main.ts::applyTileRenderTransform","src/main.ts::uploadGeometry"])records.set(name,shared[name]);
 const visited=new Set(),external=new Set(["typescript","vite","rolldown","playcanvas"]);
 const record=(file,bytes)=>records.set(file,hash(bytes));
 function include(file){
  if(file.startsWith('../')||file.startsWith('/')||file==='src/main.ts')throw Error('Invalid native certificate dependency '+file);
  if(visited.has(file))return;visited.add(file);
  const bytes=readFileSync(join(root,file));record(file,bytes);
  if(!/\.[mc]?ts$/.test(file))return;
  const ast=ts.createSourceFile(file,bytes.toString('utf8'),ts.ScriptTarget.ESNext,true,ts.ScriptKind.TS);
  function follow(spec,urlOnly=false){
   if(spec.startsWith('.'))include(slash(relative(root,resolve(root,dirname(file),spec))));
   else if(!urlOnly&&!spec.startsWith('node:'))external.add(spec.startsWith('@')?spec.split('/').slice(0,2).join('/'):spec.split('/')[0]);
  }
  function visit(n){
   if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)){
    const c=n.importClause,b=c?.namedBindings;
    if(!(c?.isTypeOnly||(!c?.name&&b&&ts.isNamedImports(b)&&b.elements.length&&b.elements.every(e=>e.isTypeOnly))))follow(n.moduleSpecifier.text);
   }else if(ts.isExportDeclaration(n)&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)&&!n.isTypeOnly){
    const e=n.exportClause;if(!(e&&ts.isNamedExports(e)&&e.elements.length&&e.elements.every(x=>x.isTypeOnly)))follow(n.moduleSpecifier.text);
   }else if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword){
    if(!n.arguments[0]||!ts.isStringLiteral(n.arguments[0]))throw Error('Unresolved native certificate dynamic dependency '+file);
    // Same audited non-geometry consumer exclusion as the existing eagle
    // scope: dog survey packs a separate observation from emitted geometry.
    if(!(file==="src/tile-render-worker.ts"&&n.arguments[0].text==="./dog-stream-survey.ts"))follow(n.arguments[0].text);
   }else if(ts.isNewExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==='URL'){
    const a=n.arguments?.[0];if(a&&ts.isStringLiteral(a)&&n.arguments?.[1]?.getText(ast)==='import.meta.url'&&a.text.startsWith('.'))follow(a.text,true);
   }
   ts.forEachChild(n,visit);
  }
  visit(ast);
 }
 const entries={rabbit:['src/rabbit-native-authority-worker.ts','src/world-rabbit-residency.ts','src/world-worker-foundation.ts','src/tile-render-worker.ts']};
 // Geometry/producer ownership, not other animal workers or UI. Audit the
 // native dispatch contract separately from unrelated resident/species logic.
 const selected=entries[species];if(!selected)throw Error('Unknown native certificate species');
 for(const file of selected)include(file);
 const workerFile='src/tile-worker.ts',workerText=readFileSync(join(root,workerFile),'utf8'),workerAst=ts.createSourceFile(workerFile,workerText,ts.ScriptTarget.ESNext,true,ts.ScriptKind.TS);
 const printer=ts.createPrinter({removeComments:true});const dispatch=[];
 function visitWorker(n){
  if(ts.isFunctionDeclaration(n)&&n.name?.text==='prepareWorkerFoundation')dispatch.push(printer.printNode(ts.EmitHint.Unspecified,n,workerAst));
  if(ts.isIfStatement(n)&&n.expression.getText(workerAst).includes('task.phase==="rabbit-nominate"'))dispatch.push(printer.printNode(ts.EmitHint.Unspecified,n.expression,workerAst),printer.printNode(ts.EmitHint.Unspecified,n.thenStatement,workerAst));
  if(ts.isTryStatement(n)&&n.tryBlock.getText(workerAst).includes('.renderTileJob(job, started)'))dispatch.push(printer.printNode(ts.EmitHint.Unspecified,n.tryBlock,workerAst));
  ts.forEachChild(n,visitWorker);
 }
 visitWorker(workerAst);if(dispatch.length!==4)throw Error('Unresolved native worker dispatch ownership');record(workerFile+'::native-rabbit-dispatch',JSON.stringify(dispatch));
 record('tools/living-native-proof-inputs.mjs',readFileSync(join(root,'tools/living-native-proof-inputs.mjs')));
 const lock=JSON.parse(readFileSync(join(root,'package-lock.json'),'utf8')).packages??{},todo=[...external];
 while(todo.length){const name=todo.pop(),key='package-lock.json::'+name;if(records.has(key))continue;const m=lock['node_modules/'+name];if(!m)throw Error('Unresolved native certificate package '+name);record(key,JSON.stringify(m));todo.push(...Object.keys(m.dependencies??{}),...Object.keys(m.optionalDependencies??{}));}
 return Object.fromEntries([...records].sort(([a],[b])=>a<b?-1:a>b?1:0));
}
export function livingNativeProofInputHash(species,root=process.cwd()){return hash(JSON.stringify(livingNativeProofInputScope(species,root)));}
