import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import test from "node:test";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";

const fixture = {
  "carved-fragment":{
    lo:[-.4135324851720101,-.5,-.34934644186448666],hi:[.3085045724658755,.28,.39934644186448665],size:[.67,.38,.39],
    original0:"bd734349348e2ce70e3242c4b6911be5f0bb629810b571e513a14658a70d8a57",
  },
  "broken-lintel":{
    lo:[-.46624750007502613,-.5,-.3509862294253693],hi:[.4845075634620687,.31999999999999995,.3652915702542964],size:[1.05,.31,.42],
    original0:"1093eab840889027f462c457aa4fc66d70d46aed6413305c47102a432e50ca58",
  },
} as const;
const mesh=(kind:keyof typeof fixture,variant:number)=>{
  const r=themedArtGeometry({family:"poi",kind,variant});assert(r);return r;
};
function coverXY(positions:readonly number[],x:number,y:number){
  for(let i=0;i<positions.length;i+=9){
   const [a,b,,c,d,,e,f]=positions.slice(i,i+9);
   const cr=(a:number,b:number,c:number,d:number,p:number,q:number)=>(c-a)*(q-b)-(d-b)*(p-a);
   if(Math.abs(cr(a,b,c,d,e,f))<1e-8)continue;
   const q=[cr(a,b,c,d,x,y),cr(c,d,e,f,x,y),cr(e,f,a,b,x,y)];
   if(q.every(n=>n>=-1e-8)||q.every(n=>n<=1e-8))return true;
  }
  return false;
}

test("only requested seed variant changes shape; exact art extents, contact, atlas and unit normals survive",()=>{
  for(const type of Object.keys(fixture) as (keyof typeof fixture)[]){
    const prior=mesh(type,0),r=mesh(type,1),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],witness=fixture[type];
    assert.equal(createHash("sha256").update(JSON.stringify(prior)).digest("hex"),witness.original0,"variant 0 remains byte-identical");
    assert.equal(themedArtId({family:"poi",kind:type,variant:1}),"poi/"+type+"/1");
    assert.deepEqual(r.sizeM,witness.size);
    r.positions.forEach((p,i)=>{lo[i%3]=Math.min(lo[i%3],p);hi[i%3]=Math.max(hi[i%3],p);});
    for(let i=0;i<3;i++){assert(Math.abs(lo[i]-witness.lo[i])<1e-10);assert(Math.abs(hi[i]-witness.hi[i])<1e-10);}
    assert.equal(lo[1],-.5);
    assert(r.triangles>30&&r.triangles<120);
    assert(r.positions.every(Number.isFinite)&&r.normals.every(Number.isFinite));
    for(let i=0;i<r.normals.length;i+=3)assert(Math.abs(Math.hypot(...r.normals.slice(i,i+3))-1)<1e-10);
    assert(r.uvs.every((x,i)=>Number.isFinite(x)&&(i%2===0?x>2/3&&x<1:x>0&&x<1)),"shared mapped masonry band only");
  }
});
test("carved arch has a through-cut and a raised rim rather than stacked blocks",()=>{
  const {positions}=mesh("carved-fragment",1);
  assert(coverXY(positions,-.34,-.22),"standing half of arch");
  assert(coverXY(positions,-.065,.19),"curved broken rim");
  assert(!coverXY(positions,-.095,-.22),"through-cut remains open from either face");
  assert(!coverXY(positions,.22,.23),"fractured crown is unfilled");
});
test("lintel has a low horizontal beam, a jagged snap and an exposed chipped separation",()=>{
  const {positions}=mesh("broken-lintel",1);
  assert(coverXY(positions,-.32,.19)&&coverXY(positions,-.28,-.19),"substantial straight beam");
  assert(coverXY(positions,.17,-.38)&&!coverXY(positions,.17,.18),"break is staggered in height");
  assert(coverXY(positions,.40,-.41)&&!coverXY(positions,.29,-.39),"separated low snapped wedge");
});
