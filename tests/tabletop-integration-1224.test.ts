import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {themedArtGeometry,themedArtId,type ThemedArtKey} from "../src/themed-art-geometry.ts";
import {selectThemedRenderProps,type ThemedRenderCandidate} from "../src/themed-render-budget.ts";

// The three stock unaffected outputs remain exact; the new trencher has its own geometry digest.
// This combined release must preserve both branches, not only their counts.
const approved:readonly (readonly [ThemedArtKey,number,string])[]=[
 [{family:"residence",kind:"food-hutch",variant:0},324,"cac5da186aaac9608c9d6d8dd16ddf9a937be348924bd0ead813d73c2a5857e3"],
 [{family:"residence",kind:"food-hutch",variant:1},324,"10de5d95d0a4ec067b7e6d6074313233dce337349cf1b0131255393e5ea304f2"],
 [{family:"wood-tabletop",kind:"wooden-trencher",variant:0},48,"bbb10b5e70814746c2e9e65c82d6b469a136ee40a15130988f1c19c944e5e334"],
 [{family:"wood-tabletop",kind:"lidded-spice-box",variant:0},60,"53069a27392371d594c8c02a8d032f0e41553503a23ff1056a62bf0daef898f0"],
];
test("tabletop release keeps three exact prior meshes and the revised trencher",()=>{
 for(const [art,triangles,hash] of approved){const geometry=themedArtGeometry(art);assert(geometry);
  assert.equal(geometry.triangles,triangles);assert.equal(createHash("sha256").update(JSON.stringify(geometry)).digest("hex"),hash);}
 assert.equal(new Set(approved.map(([art])=>themedArtId(art))).size,4);
});

test("hutch composite and dependent wood are compatible with stock-first low budget and host withdrawal",()=>{
 const candidate=(id:string,art:ThemedArtKey,distanceM:number):ThemedRenderCandidate=>({id,group:themedArtId(art),distanceM,triangles:themedArtGeometry(art)!.triangles});
 const hutch=candidate("native-hutch",approved[0][0],4),table=candidate("native-table",{family:"residence",kind:"trestle-table",variant:0},7);
 const existing={id:"established-cafe-serving",group:"cafe/oat-loaf/0",distanceM:20,triangles:46,supplemental:true as const};
 const children=approved.slice(2).map(([art],i)=>({...candidate(`native-wood-${i}`,art,3+i),supplemental:true as const,requiresHost:table.id}));
 const selected=selectThemedRenderProps([...children,hutch,table,existing],"low");
 assert.deepEqual(selected.selected.map(x=>x.id),[hutch.id,table.id,existing.id,...children.map(x=>x.id)]);
 assert.equal(selected.submittedTriangles,hutch.triangles+table.triangles+existing.triangles+108);
 const withdrawn=selectThemedRenderProps([...children,hutch,existing],"low");assert.deepEqual(withdrawn.selected,[hutch,existing]);
 const crowded=Array.from({length:117},(_,i)=>({id:`stock-${i}`,group:"stock",distanceM:1,triangles:12}));
 const base=selectThemedRenderProps([...crowded,hutch,table,existing],"low");
 assert.equal(base.selected.length,120);assert.deepEqual(selectThemedRenderProps([...crowded,hutch,table,existing,...children],"low"),base);
 assert.ok(base.selected.some(x=>x.id===hutch.id)&&base.selected.some(x=>x.id===existing.id));
});
