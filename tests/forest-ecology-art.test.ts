import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {test} from "node:test";
import {selectThemedRenderProps} from "../src/themed-render-budget.ts";
import {medievalWorldPropRenderCenterY,medievalWorldPropRenderHeightM} from "../src/forest-fern-presentation-art.ts";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES,type MedievalWorldPropKind} from "../src/medieval-world-prop-recipes.ts";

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
 assert(b[1][1]>.30&&b[1][1]<=.5,"raised split clears more grass inside old nominal height");
 for(const g of [branch,stump]){
  const count=g.triangles*3;
  assert.equal(g.uvs.length,count*2);assert.equal(g.normals.length,count*3);assert.equal(g.colors.length,count*4);
  assert(g.positions.every(p=>Number.isFinite(p)&&Math.abs(p)<=.5));
  assert(g.uvs.filter((_,i)=>i%2===0).every(u=>u>0&&u<1/3),"existing shared wood atlas lane only");
  assert(points(g.normals).every(n=>Math.abs(Math.hypot(...n)-1)<1e-9));
 }
});

test("lichen stays localized to one upper facet and raised shoulders expose two warm connected fungi",()=>{
 const branch=art("fallen-branch",2),stump=art("rotting-stump",1);
 const vertices=points(branch.positions),normals=points(branch.normals);
 assert(vertices.some((_,i)=>rgbAt(branch.colors,i)==="126,139,80"&&normals[i][1]>.5),"lichen colors an upper face");
 assert.equal(vertices.filter((_,i)=>rgbAt(branch.colors,i)==="126,139,80").length,6,"not a solid olive surface");
 const highTip=vertices.filter(([,y],i)=>rgbAt(branch.colors,i)==="225,173,107"&&y>.285);
 assert(highTip.some(([,y,z])=>y>.31&&z>.25),"warm broken tip above grass");
 assert(vertices.some(([,y,z],i)=>rgbAt(branch.colors,i)==="205,161,106"&&y>.035&&y<.09&&z<-.34),"different low fork end");
 assert(vertices.some(([,y],i)=>rgbAt(branch.colors,i)==="192,126,73"&&y>.26),"honey-colored facet is not just the cut end");
 const top=points(stump.positions.slice(0,32*9));
 const rim=top.filter(([x,y,z])=>y>.16&&Math.hypot(x+.048,z-.015)>.18);
 assert(rim.length>12&&Math.max(...rim.map(p=>p[1]))-Math.min(...rim.map(p=>p[1]))>.145);
 assert(top.some(([x,y,z])=>x===-.048&&z===.015&&y>.18&&y<.19),"recessed heartwood");
 // The lobe top is colored differently and spans from intact bark interior to
 // its exposed edge. Both orientations have actual upward-facing triangles.
 const shelf=points(stump.positions),sNormals=points(stump.normals);
 const cap=shelf.filter((_,i)=>["206,139,70","232,187,116"].includes(rgbAt(stump.colors,i))&&sNormals[i][1]>.4);
 assert(cap.some(([x,y])=>x>.29&&y>.27)&&cap.some(([x,y])=>x<-.36&&y>.23));
 assert(cap.every(([,y])=>y>=.20),"both caps sit at the shoulder, not down in grass");
 // Probe real closed stump triangles, not a declared envelope. Shoot a
 // horizontal +x ray through a point on each attached bracket's back edge.
 const insideOnRay=(mesh:number[][],point:number[],side:1|-1=1)=>{
  const [X,Y,Z]=point,hits:number[]=[];
  for(let i=0;i<mesh.length;i+=3){
   const [a,b,c]=mesh.slice(i,i+3), y1=b[1]-a[1],z1=b[2]-a[2],y2=c[1]-a[1],z2=c[2]-a[2];
   const d=y1*z2-z1*y2;if(Math.abs(d)<1e-9)continue;
   const j=((Y-a[1])*z2-(Z-a[2])*y2)/d,k=(y1*(Z-a[2])-z1*(Y-a[1]))/d;
   if(j<0||k<0||j+k>1)continue;
   const x=a[0]+j*(b[0]-a[0])+k*(c[0]-a[0]);
   if(side*(x-X)>0&&!hits.some(h=>Math.abs(h-x)<1e-7))hits.push(x);
  }
  return hits.length%2===1;
 };
 const right=shelf.slice(-45,-18),left=shelf.slice(-18);
 for(const p of [[.103,.237,.095],[.105,.235,.105]])
   assert(insideOnRay(top,p)&&insideOnRay(right,p),"right shelf penetrates the real timber and closes outward");
 for(const p of [[-.201,.202,-.030],[-.204,.20,-.020]])
   assert(insideOnRay(top,p)&&insideOnRay(left,p,-1),"left shelf penetrates the real timber and closes outward");
});

test("all other forest appearances remain byte-for-byte the predecessor meshes",()=>{
 // Preserve original d755077c stock, cafbc5bb shipped branch/stump art,
 // and the exact current-public 05df trail-marker outputs (later art revision).
 const unchanged=[
  ["fallen-branch",2,"84025b8e71b5d6264c29a23d2d61e9aeda3274d39f3b149e9e2c2cb45a4d2c47"],
  ["rotting-stump",1,"dd5db71fb9d5026d5d42b00f4284f41c269b965440cf6b00e27807dd8fcb511e"],
  ["fallen-branch",0,"a37a3816f36c634e21ee7ef8d1ad272a533e581467fea7bb644ca30a01a4160a"],
  ["fallen-branch",1,"97d7e9a1577af8c64607f6e76863a508e20c27a7fe2a1897e58c52cc01008f45"],
  ["rotting-stump",0,"a3d69723ca368842722d4d59b58d60dd97a9e1cf7394a86f1338546807681a8c"],
  ["forest-fern",0,"8859cc6d985fa6c864e973c75e3ede25a478a3b896aa57f57d421834bdfcae70"],
  ["forest-fern",1,"805356da42d1d93fb8b7779053dc1e7ac9fd1494be8024cdbb25b762f2e914bc"],
  ["forest-cairn",0,"06f232d408bf0e7364e61cad4d79a79553ec0a3755075e8f287d6c499c6ac524"],
  ["forest-cairn",1,"dd985e03f6898561cf058f00029f4fa38cc081710d7134b2be58e39b80a94669"],
  ["trail-marker",0,"07211a28a27487dcace636e9c049696f2ba5c06e7f41977767153b22ac218e63"],
  ["trail-marker",1,"ffb4d993120c7d1f11900c6997b13a5da226fbc45e6e114d24e4bc32f1d82d61"],
 ] as const;
 for(const [kind,variant,saved] of unchanged)
  assert.equal(createHash("sha256").update(JSON.stringify(art(kind,variant))).digest("hex"),saved,kind+"/"+variant);
});

test("fern v2 has orthogonal compound fronds; upper silhouette has real gaps from two views",()=>{
 const fern=art("forest-fern",2),group=themedArtId({family:"natural",kind:"forest-fern",variant:2});
 assert.equal(group,"natural/forest-fern/2");
 assert.equal(fern.triangles,96);
 const footY=11.74073794977388;
 assert.deepEqual(fern.sizeM,[.68,.52,.62]);
 assert.equal(MEDIEVAL_WORLD_PROP_RECIPES["forest-fern"].heightM,.35,"authored placement data stays unchanged");
 for(const kind of Object.keys(MEDIEVAL_WORLD_PROP_RECIPES) as MedievalWorldPropKind[]){
  const recipe=MEDIEVAL_WORLD_PROP_RECIPES[kind];
  for(let variant=0;variant<recipe.variants;variant++){
   if(kind==="forest-fern"&&variant===2)continue;
   assert.equal(medievalWorldPropRenderHeightM(kind,variant),recipe.heightM);
   assert.equal(medievalWorldPropRenderCenterY(footY,kind,variant),footY+recipe.heightM*.5);
  }
 }
 const center=medievalWorldPropRenderCenterY(footY,"forest-fern",2),H=fern.sizeM[1];
 assert(Math.abs(center+.5*-H-footY)<1e-12,"draw at the exact worker ground, not old offset");
 const vertices=points(fern.positions),box=bounds(fern.positions);
 assert.deepEqual(box[1],[-.5,.45999999999999996],"normalized root and top anchors stay unchanged");
 assert(Math.abs(center+box[1][0]*H-footY)<1e-12,"actual minimum vertex remains exactly on native ground");
 assert(Math.abs(center+box[1][1]*H-footY-.4992)<1e-12,"render-only apex stays just under 0.50 m");
 assert(vertices.filter(([,y],i)=>center+y*H-footY>.41&&rgbAt(fern.colors,i)==="145,165,81").length>=12,
  "warm compound upper faces, not just one thin tip, clear the nominal grass band");
 assert(box[0][0]>=-.3880428408441446&&box[0][1]<=.36177793240272865);
 assert(box[2][0]>=-.42671713324548105&&box[2][1]<=.39573766923936887,"still contained by stock visual and planner footprints");
 assert(fern.uvs.filter((_,i)=>i%2===0).every(u=>u>0&&u<1/3));
 assert(points(fern.normals).every(v=>Math.abs(Math.hypot(...v)-1)<1e-9));
 const directions=[];
 for(let i=0;i<4;i++){
  const frond=vertices.slice(i*72,(i+1)*72);
  assert(frond.some(v=>v[0]===0&&v[1]===-.5&&v[2]===0),"on the very same rooted foot");
  const tip=frond.reduce((a,b)=>a[1]>b[1]?a:b);
  const d=Math.hypot(tip[0],tip[2]);directions.push([tip[0]/d,tip[2]/d]);
 }
 for(let i=0;i<4;i++){
  const a=directions[i],b=directions[(i+1)%4];
  assert(Math.abs(a[0]*b[0]+a[1]*b[1])<1e-9&&a[0]*b[1]-a[1]*b[0]>.9999);
 }
 // Geometry-level 29-degree oblique silhouettes, near the witnessed view
 // and from its perpendicular. Scan across two separate high, tipped pinnae
 // with a true >2 cm projected vertical hole, not an opacity/tint trick.
 for(const heading of [-2.663,-2.663+Math.PI/2]){
  const u=Math.cos(heading),v=Math.sin(heading),E=.51,C=Math.cos(E),S=Math.sin(E);
  const xy=vertices.map(([x,y,z])=>[x*.68*u+z*.62*v,(y+.5)*H*C-(-x*.68*v+z*.62*u)*S]);
  const tris=Array.from({length:fern.triangles},(_,i)=>xy.slice(i*3,i*3+3));
  const contains=(x:number,y:number)=>tris.some(t=>{
   const edge=t.map(([a,b],i)=>{const [c,d]=t[(i+1)%3];return (x-a)*(d-b)-(y-b)*(c-a);});
   return (edge.every(n=>n>=-1e-9)||edge.every(n=>n<=1e-9))&&Math.max(...edge)-Math.min(...edge)>1e-7;
  });
  assert([.05,.055].every(x=>{
   const upper=Array.from({length:104},(_,i)=>contains(x,.27+i*.0025)?"#":"-").join("");
   return /#{4,}-{9,}#{4,}/.test(upper);
  }),"upper leaflets must give two short opaque spans separated by negative space in both projections");
 }

 // Deliberate worst-case one repeated model and one active group, not a
 // mixed scene bound, GPU timing, or phone-performance claim.
 for(const [quality,slots,triangles] of [["low",120,11520],["medium",160,15360]] as const){
  const roster=Array.from({length:slots+1},(_,i)=>({id:"test/"+i,group,distanceM:2+i*.15,triangles:fern.triangles}));
  const selected=selectThemedRenderProps(roster,quality);
  assert.equal(selected.selected.length,slots);assert.equal(selected.groups,1);
  assert.equal(selected.submittedTriangles,triangles);
 }
});
