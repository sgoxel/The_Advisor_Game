import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {ALD_ART_RECIPES,type AldArtKind} from "../src/ald-original-art-metadata.ts";
import {buildAldOriginalArt,validateAldOriginalArt} from "../src/ald-original-art-body.ts";
import {createDeferredAldOriginalArt} from "../src/ald-original-art-loader.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
type V=readonly [number,number,number];
type Call=Readonly<{kind:"quad";vertices:readonly V[];rgb:V;band:0|1|2}|{kind:"box";center:V;size:V;rgb:V;band:0|1|2}>;
const quant=(p:V)=>p.map(v=>Math.round(v*1e8)).join(",");
const cross=(a:V,b:V,c:V)=>[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
function componentMesh(calls:readonly Call[]){
 const triangles:V[][]=[];
 const tri=(a:V,b:V,c:V)=>{if(Math.hypot(...cross(a,b,c))>=1e-10)triangles.push([a,b,c]);};
 const quad=(a:V,b:V,c:V,d:V)=>{if(quant(a)===quant(b)){tri(a,c,d);return;}tri(a,b,c);tri(a,c,d);};
 for(const q of calls){if(q.kind==="quad"){quad(q.vertices[0],q.vertices[1],q.vertices[2],q.vertices[3]);continue;}
  const [cx,cy,cz]=q.center,[w,h,d]=q.size,x=cx-w/2,X=cx+w/2,y=cy-h/2,Y=cy+h/2,z=cz-d/2,Z=cz+d/2;
  quad([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]);quad([X,y,z],[x,y,z],[x,Y,z],[X,Y,z]);quad([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z]);quad([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z]);quad([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z]);quad([x,y,z],[X,y,z],[X,y,Z],[x,y,Z]);
 }
 const edges=new Map<string,{count:number;direction:number}>();for(const t of triangles)for(let i=0;i<3;i++){const a=quant(t[i]),b=quant(t[(i+1)%3]),dir=a<b?1:-1,key=a<b?a+"/"+b:b+"/"+a,e=edges.get(key)??{count:0,direction:0};e.count++;e.direction+=dir;edges.set(key,e);}assert([...edges.values()].every(e=>e.count===2&&e.direction===0),"closed component mesh, coherent winding");
 const pts=triangles.flat();return {triangles:triangles.length,lo:[0,1,2].map(i=>Math.min(...pts.map(p=>p[i]))),hi:[0,1,2].map(i=>Math.max(...pts.map(p=>p[i])))};
}
for(const kind of Object.keys(ALD_ART_RECIPES) as AldArtKind[])test(kind+" exact inert source, distinct closed grounded mesh, real shared material bands",()=>{
 const r=ALD_ART_RECIPES[kind],bytes=readFileSync(new URL("../src/generated/ald-gallery/"+r.id+".json",import.meta.url));assert.equal(createHash("sha256").update(bytes).digest("hex"),r.sha256);assert.equal(bytes.length,kind==="silent-lute-display"?42686:58584);
 const raw=JSON.parse(bytes.toString("utf8")),components=validateAldOriginalArt(raw,kind),meshes=components.map(c=>componentMesh(c.calls));assert.equal(meshes.reduce((s,m)=>s+m.triangles,0),r.triangles);
 const connected=new Set([0]);const touch=(a:typeof meshes[number],b:typeof meshes[number])=>{const overlap=a.lo.map((q,i)=>Math.min(a.hi[i],b.hi[i])-Math.max(q,b.lo[i]));return overlap.every(v=>v>=-1e-6)&&overlap.filter(v=>v>1e-6).length>=2;};for(let pass=0;pass<meshes.length;pass++)for(let i=0;i<meshes.length;i++)if([...connected].some(j=>touch(meshes[i],meshes[j])))connected.add(i);assert.equal(connected.size,meshes.length,"conservative contact graph connects all grounded components");
 const art={family:"ald-gallery" as const,kind,variant:0 as const};assert.equal(themedArtGeometry(art),undefined,"cannot render art before deferred emitter");const g=themedArtGeometry(art,undefined,buildAldOriginalArt)!;assert.equal(g.triangles,r.triangles);assert.deepEqual(g.sizeM,r.sizeM);assert(g.positions.every(v=>Number.isFinite(v)&&Math.abs(v)<=.500001));assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-.5);assert(Math.max(...g.positions.filter((_,i)=>i%3===1))>.499);assert(g.normals.every(Number.isFinite));assert(g.uvs.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.throws(()=>validateAldOriginalArt({...raw,nativePlacement:true},kind));const bad=structuredClone(raw);bad.components[0].calls[0].band=3;assert.throws(()=>validateAldOriginalArt(bad,kind));
});
test("real default deferred body resolves exact meshes only on ensure",async()=>{let ready=0;const loader=createDeferredAldOriginalArt(()=>ready++,e=>assert.fail(String(e)),undefined,emitter=>(Object.keys(ALD_ART_RECIPES) as AldArtKind[]).every(kind=>themedArtGeometry({family:"ald-gallery",kind,variant:0},undefined,emitter)?.triangles===ALD_ART_RECIPES[kind].triangles));assert.equal(loader.emitter,undefined);assert.equal(loader.state,"idle");await loader.ensure();assert.equal(loader.state,"ready");assert.equal(ready,1);await loader.ensure();assert.equal(ready,1);});
