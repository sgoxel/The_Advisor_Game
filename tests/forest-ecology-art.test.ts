import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {test} from "node:test";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import type {MedievalWorldPropKind} from "../src/medieval-world-prop-recipes.ts";

const art=(kind:MedievalWorldPropKind,variant:number)=>{
 const g=themedArtGeometry({family:"natural",kind,variant});assert(g);
 return g;
};
const axes=(positions:number[],component:number)=>positions.filter((_,i)=>i%3===component);
const points=(positions:number[])=>Array.from({length:positions.length/3},(_,i)=>positions.slice(i*3,i*3+3));
const rgbAt=(colors:number[],i:number)=>colors.slice(i*4,i*4+3).join(",");
const bounds=(p:number[])=>[0,1,2].map(k=>[Math.min(...axes(p,k)),Math.max(...axes(p,k))]);

test("lichen fork and bracket-fungus stump keep exact existing mesh budgets and ground minima",()=>{
 const branch=art("fallen-branch",2),stump=art("rotting-stump",1);
 assert.equal(themedArtId({family:"natural",kind:"fallen-branch",variant:2}),"natural/fallen-branch/2");
 assert.equal(themedArtId({family:"natural",kind:"rotting-stump",variant:1}),"natural/rotting-stump/1");
 assert.deepEqual(branch.sizeM,[1.45,.26,.8]);assert.deepEqual(stump.sizeM,[.67,.43,.64]);
 assert.equal(branch.triangles,68);assert.equal(stump.triangles,92);
 const b=bounds(branch.positions),s=bounds(stump.positions);
 assert.equal(b[1][0],-.4920818521291974,"same lowest vertex of the original root-contact trunk");
 assert.equal(s[1][0],-.5);
 assert.deepEqual(s,[
  [-.3976259058328626,.30740733759131417],[-.5,.33299999999999996],[-.380175825640478,.304],
 ]);
 assert.deepEqual(b[0],[-.4694761406043321,.4042876831431849]);
 assert(b[2][0]>=-.4066854017802965&&b[2][1]<=.36572200226758056);
 assert(b[1][1]>.17&&b[1][1]<=.5,"one fork visibly rises, inside old nominal height");
 for(const g of [branch,stump]){
  const count=g.triangles*3;
  assert.equal(g.uvs.length,count*2);assert.equal(g.normals.length,count*3);assert.equal(g.colors.length,count*4);
  assert(g.positions.every(p=>Number.isFinite(p)&&Math.abs(p)<=.5));
  assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u>0&&u<1/3),"existing shared wood atlas lane only");
  assert(points(g.normals).every(n=>Math.abs(Math.hypot(...n)-1)<1e-9));
 }
});

test("upward lichen, two cut forks, an uneven recessed stump top and two attached shelves are genuine mesh features",()=>{
 const branch=art("fallen-branch",2),stump=art("rotting-stump",1);
 const vertices=points(branch.positions),normals=points(branch.normals);
 assert(vertices.some((_,i)=>rgbAt(branch.colors,i)==="126,139,80"&&normals[i][1]>.5),"lichen colors an upper face");
 const tip=vertices.filter(([,y],i)=>rgbAt(branch.colors,i)==="205,161,106"&&y>.035);
 assert(tip.some(([,y,z])=>y>.14&&z>.25)&&tip.some(([,y,z])=>y<.09&&z<-.34),"two distinct broken exposed ends");
 const top=points(stump.positions.slice(0,32*9));
 const rim=top.filter(([x,y,z])=>y>.16&&Math.hypot(x+.048,z-.015)>.18);
 assert(rim.length>12&&Math.max(...rim.map(p=>p[1]))-Math.min(...rim.map(p=>p[1]))>.145);
 assert(top.some(([x,y,z])=>x===-.048&&z===.015&&y>.18&&y<.19),"recessed heartwood");
 // The lobe top is colored differently and spans from intact bark interior to
 // its exposed edge. Both orientations have actual upward-facing triangles.
 const shelf=points(stump.positions),sNormals=points(stump.normals);
 const cap=shelf.filter((_,i)=>["192,147,81","218,176,102"].includes(rgbAt(stump.colors,i))&&sNormals[i][1]>.4);
 assert(cap.some(([x])=>x>.29)&&cap.some(([x])=>x<-.36));
 assert(cap.some(([x])=>x===.14)&&cap.some(([x])=>x===-.245),"both lobes touch host wood");
 assert(!shelf.some((p,i)=>rgbAt(stump.colors,i)==="218,176,102"&&p[1]<-.21));
});

test("all other forest appearances remain byte-for-byte the predecessor meshes",()=>{
 // Digests of the CPU recipe output on d755077c before these art changes.
 const unchanged=[
  ["fallen-branch",0,"a37a3816f36c634e21ee7ef8d1ad272a533e581467fea7bb644ca30a01a4160a"],
  ["fallen-branch",1,"97d7e9a1577af8c64607f6e76863a508e20c27a7fe2a1897e58c52cc01008f45"],
  ["rotting-stump",0,"a3d69723ca368842722d4d59b58d60dd97a9e1cf7394a86f1338546807681a8c"],
  ["forest-fern",0,"8859cc6d985fa6c864e973c75e3ede25a478a3b896aa57f57d421834bdfcae70"],
  ["forest-fern",1,"805356da42d1d93fb8b7779053dc1e7ac9fd1494be8024cdbb25b762f2e914bc"],
  ["forest-fern",2,"61ca17b01a1ced1f5f0a3c368f64dd7a1cb992f3a48f6262b10a1a66181c8fab"],
  ["forest-cairn",0,"06f232d408bf0e7364e61cad4d79a79553ec0a3755075e8f287d6c499c6ac524"],
  ["forest-cairn",1,"dd985e03f6898561cf058f00029f4fa38cc081710d7134b2be58e39b80a94669"],
  ["trail-marker",0,"f8695625287c14afe389138b9f69fd5f66ac1aebe809ba39826a94490dda76b6"],
  ["trail-marker",1,"303ba1138ff84b198d91fb3f4881403f1fe54b4e1e089bb210af45847d828ac9"],
 ] as const;
 for(const [kind,variant,saved] of unchanged)
  assert.equal(createHash("sha256").update(JSON.stringify(art(kind,variant))).digest("hex"),saved,kind+"/"+variant);
});
