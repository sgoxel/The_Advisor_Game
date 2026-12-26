import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {criticalSites} from "../src/sites.ts";
import {tileForPosition} from "../src/world-core.ts";
import {appendCriticalSiteGeometry} from "../src/site-geometry.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {WESTWATCH_OWNER,WESTWATCH_TILE,WESTWATCH_ID,WESTWATCH_CAPITAL_GROUP,WESTWATCH_CAPITAL_SIZE,WESTWATCH_STOCK,westwatchSlot,westwatchReplacement} from "../src/westwatch-capital-metadata.ts";
import {buildWestwatchCapital} from "../src/westwatch-capital-body.ts";
import {createDeferredWestwatchCapital,selectWestwatchCapital} from "../src/westwatch-capital-loader.ts";
const empty=()=>({positions:new Float32Array(0),normals:new Float32Array(0),colors:new Uint8Array(0),indices:new Uint32Array(0)});
test("native Westwatch exact singleton preserves stock identity, support and all other rows",async()=>{
 const site=criticalSites.find(s=>s.code===WESTWATCH_OWNER)!;assert(site?.archetype==="old-watch");const tile=tileForPosition(site.x,site.z);assert.equal(tile.key,WESTWATCH_TILE);
 const mesh:import("../src/geometry-core.ts").TileGeometry={terrain:empty(),structures:empty(),detail:empty(),nature:empty()};assert.deepEqual(appendCriticalSiteGeometry(tile,mesh).codes,[WESTWATCH_OWNER]);
 const stock=mesh.poiDressing!;assert.equal(stock.length,5);
 const props=stock.map(row=>({id:row.id,x:row.x,z:row.z,y:row.y,yaw:row.yaw,art:{family:"poi" as const,kind:row.model,variant:row.variant}})).map((p,i)=>({...p,y:stock[i].y}));
 const source={id:"exterior/"+tile.key,serial:3};const matches=props.filter(p=>westwatchSlot(source,p));assert.equal(matches.length,1);const row=matches[0];assert.equal(row.id,WESTWATCH_ID);assert.equal(props.filter(p=>p.art.kind==="fallen-capital"&&p.art.variant===1).length,1);
 assert.equal(westwatchSlot({...source,id:"exterior/foreign"},row),undefined);assert.equal(westwatchSlot(source,{...row,x:row.x+.001}),undefined);
 const alt=westwatchReplacement(row);assert.equal(alt.id,row.id);assert.equal(alt.x,row.x);assert.equal(alt.z,row.z);assert.equal(alt.yaw,row.yaw);
 assert(Math.abs((alt.y-WESTWATCH_CAPITAL_SIZE[1]/2)-(row.y-WESTWATCH_STOCK.height/2))<1e-10);
 const bytes=await readFile(new URL("../src/generated/ruin-capital/ruin-fallen-carved-capital-fragment-108.json",import.meta.url));assert.equal(createHash("sha256").update(bytes).digest("hex"),"828384e0bb7225b8342fb90232dcd447bae7c5985770608a7179e792906f800b");
 assert.equal(themedArtGeometry(alt.art),undefined);
 const g=themedArtGeometry(alt.art,undefined,undefined,buildWestwatchCapital)!;assert.equal(g.triangles,108);assert.equal(themedArtGeometry(row.art)!.triangles,88);assert.deepEqual(g.sizeM,WESTWATCH_CAPITAL_SIZE);
 assert(g.positions.every(n=>Number.isFinite(n)&&Math.abs(n)<=.500001));assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5);
});
test("deferred exact one group loads only near, rejects peer/foreign and preserves selection and stock pending/failure",async()=>{
 let loads=0;const loader=createDeferredWestwatchCapital(()=>{},e=>assert.fail(String(e)),async()=>{loads++;return{buildWestwatchCapital};});
 type R={id:string;group:string;distanceM:number;triangles:number;westwatch?:number};
 const a:R={id:WESTWATCH_ID,group:"poi/fallen-capital/1",distanceM:8,triangles:88,westwatch:3},b:R={id:"other",group:"other/0",distanceM:4,triangles:50};
 const run=(rows:R[],admit=true)=>selectWestwatchCapital(rows,"low",new Set(),loader,p=>({...p,group:WESTWATCH_CAPITAL_GROUP,triangles:108}),()=>admit);
 for(const rows of [[{...a,distanceM:13},b],[{...a,westwatch:undefined},b],[a,{...b,group:a.group}]]){
 assert.equal(run(rows).rows,rows);assert.equal(loader.state,"idle");}
 assert.equal(loads,0);const near=[a,b];assert.equal(run(near).rows,near);await loader.ensure();assert.equal(loads,1);
 assert.equal(run(near,false).rows,near);const selected=run(near).rows;assert.deepEqual(selected.map(p=>p.id),near.map(p=>p.id));assert.equal(selected[0].triangles-a.triangles,20);assert.equal(selected[1],b);
});
test("failed or disposed deferred body cannot replace proven stock",async()=>{
 const near=[{id:WESTWATCH_ID,group:"poi/fallen-capital/1",distanceM:8,triangles:88,westwatch:3}];
 let failed=0;const loader=createDeferredWestwatchCapital(()=>assert.fail("unexpected ready"),()=>failed++,async()=>{throw Error("offline");});
 const run=()=>selectWestwatchCapital(near,"low",new Set(),loader,p=>({...p,triangles:108}),()=>assert.fail("must not upload"));
 assert.equal(run().rows,near);await loader.ensure();assert.equal(loader.state,"failed");assert.equal(failed,1);assert.equal(run().rows,near);
 const real=createDeferredWestwatchCapital(()=>{},e=>assert.fail(String(e)),undefined,emitter=>themedArtGeometry({family:"ruin-capital",kind:"westwatch",variant:0},undefined,undefined,emitter)?.triangles===108);
 assert.equal(real.emitter,undefined);await real.ensure();assert.equal(real.state,"ready");real.dispose();assert.equal(real.emitter,undefined);
});
