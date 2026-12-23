import test from "node:test";
import assert from "node:assert/strict";
import {facadeWindows} from "../src/street-lighting.ts";
import {residenceWindowPlan,residenceWallBands} from "../src/residence-window-plan.ts";
test("authored exterior window locations and door exclusion own the openings of a 30 cm wall",()=>{
 const a=residenceWindowPlan(7.4,8.4,2.8,1,1.35,2.2);
 assert.ok(a);
 assert.equal(a.thickness,.30);
 const old=facadeWindows(7.4,8.4,2.8,1);
 for(const w of a.windows){
  const f=old[Number(w.id.split("/").at(-1))];
  const l=f.x*Math.cos(f.yaw)-f.z*Math.sin(f.yaw);
  assert.ok(Math.abs((w.right+w.left)*.5-l)<1e-8);
  assert.equal(w.bottom,f.y);assert.equal(w.top,f.y+f.height);
  if(w.side===0)assert.ok(w.left>1.35*.5||w.right< -1.35*.5);
 }
});
test("thick wall pieces cover everything except the exact door and glass openings",()=>{
 const wall={left:-4,right:4,bottom:0,top:3};
 const door={left:-.68,right:.68,bottom:0,top:2.2},pane={left:1,right:1.85,bottom:1,top:2};
 const segments=residenceWallBands(wall,[door,pane]);
 assert.ok(segments);
 const area=(r:typeof wall)=>(r.right-r.left)*(r.top-r.bottom);
 assert.ok(Math.abs(segments.reduce((n,r)=>n+area(r),0)+area(door)+area(pane)-area(wall))<1e-8);
 for(let x=-3.96;x<4;x+=.075)for(let y=.01;y<3;y+=.051){
   const inRect=(r:typeof wall)=>x>=r.left&&x<r.right&&y>=r.bottom&&y<r.top;
   assert.equal(segments.filter(inRect).length,inRect(door)||inRect(pane)?0:1);
 }
 assert.equal(residenceWallBands(wall,[door,{...pane,left:0}]),undefined);
});


test("emitted masonry has a real sightline and keeps the 30 cm reveal and pane contact",async()=>{
 const [{buildPropForTest},{sourceUnitsPerMetreAt},{buildInspectionNativeIndex},{inspectionCollision},{INSPECTION_BODY}]=await Promise.all([
  import("../src/geometry.ts"),import("../src/physical-scale.ts"),import("../src/inspection-native-index.ts"),
  import("../src/inspection-contact.ts"),import("../src/inspection-locomotion.ts")]);
 const widthM=7.4,depthM=8.4,z=0,outer=depthM/2;
 const g=buildPropForTest({kind:"residence",code:"window-fixture",x:0,y:0,z,yawRad:0,widthM,depthM,
  entranceX:0,entranceZ:outer*sourceUnitsPerMetreAt(z).z,house:{wallHeightM:2.8,storeys:1}},8);
 assert.ok(g.residenceGlass.indices.length>0,"real pane, not a decorative decal");
 const plan=residenceWindowPlan(widthM,depthM,2.8,1,1.35,2.2)!;
 const opening=plan.windows.find(w=>w.side===0&&w.left>0)!;
 assert.ok(opening);
 const x=(opening.left+opening.right)*.5,y=(opening.bottom+opening.top)*.5;
 const terrain={positions:Float32Array.of(-8,0,-8,-8,0,8,8,0,-8,8,0,8),indices:Uint32Array.of(0,1,2,2,1,3)};
 const wall=buildInspectionNativeIndex(terrain,4,[g.structures,g.closeDetail],1)!;
 const solid=buildInspectionNativeIndex(terrain,4,[g.structures,g.closeDetail,g.residenceGlass],1)!;
 const zone={minX:x-.007,maxX:x+.007,minY:y-.005,maxY:y+.005,minZ:outer-.42,maxZ:outer+.15};
 assert.equal(wall.obstacles(zone)?.length,0,"opaque wall cannot cut the eye line");
 const glow=buildInspectionNativeIndex(terrain,4,[g.nightGlow],1)!;
 assert.ok(glow.obstacles(zone)?.length,"not-yet-built home retains the solid night fallback");
 const spill=g.windowSpill;
 assert.ok(spill.indices.length>0,"openable apertures have an independently selected variant");
 const pane=[] as { x:number;y:number;z:number;red:number }[];
 for(let i=0;i<spill.positions.length/3;i++){
   const [x,y,z]=spill.positions.subarray(3*i,3*i+3);
   if(x>opening.left+.03&&x<opening.right-.03&&z>=outer-.101)
     pane.push({x,y,z,red:spill.colors[4*i]});
 }
 assert.ok(pane.some(v=>v.red>0)&&pane.some(v=>v.red===0),"this exact aperture has a bounded gradient, not a bright outline");
 assert.ok(pane.some(v=>v.z>outer+.3&&v.red>0),"active window light can extend outside this aperture");
 assert.ok(pane.some(v=>Math.abs(v.z-(outer-.10))<1e-4&&v.red>0&&Math.abs(v.y-y)<1e-4),
   "brightest pane point is anchored .10 m inside the exact aperture center");
 assert.ok(solid.obstacles(zone)?.length,"actual closed pane is in the solid layer");
 const under={...zone,minY:.55,maxY:.56};
 const wallFaces=wall.obstacles(under)!;
 const planes=wallFaces.filter(f=>Math.abs(f.maxZ-f.minZ)<1e-5);
 assert.ok(planes.some(f=>Math.abs(f.minZ-outer)<1e-5),"outside masonry face");
 assert.ok(planes.some(f=>Math.abs(f.minZ-(outer-.3))<1e-5),"inside masonry face at 30 cm");
 const clear=inspectionCollision({supports:solid.support,solids:solid.obstacles});
 assert.equal(clear.clear({x,y:.72,z:outer-.68},{x,y:.72,z:outer+.2},INSPECTION_BODY),false);
});

test("the actual noon ray can reach the floor through the window but not through neighboring brick",async()=>{
 const [{buildPropForTest},{sourceUnitsPerMetreAt}]=await Promise.all([import("../src/geometry.ts"),import("../src/physical-scale.ts")]);
 const widthM=7.4,depthM=8.4,outer=depthM/2;
 const g=buildPropForTest({kind:"residence",code:"lit-fixture",x:0,y:0,z:0,yawRad:0,widthM,depthM,
  entranceX:0,entranceZ:outer*sourceUnitsPerMetreAt(0).z,house:{wallHeightM:2.8,storeys:1}},8);
 const aperture=residenceWindowPlan(widthM,depthM,2.8,1,1.35,2.2)!.windows.find(w=>w.side===0&&w.left>0)!;
 const x=(aperture.left+aperture.right)*.5;
 type V=[number,number,number];
 const sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const fromFloor=(xx:number):V=>[xx,.04,outer-1.5];
 const direction:V=[0,1.1,1];
 function occludes(layer:typeof g.structures,start:V){
  const v=(k:number):V=>[layer.positions[3*k],layer.positions[3*k+1],layer.positions[3*k+2]];
  for(let i=0;i<layer.indices.length;i+=3){
   const a=v(layer.indices[i]),b=v(layer.indices[i+1]),c=v(layer.indices[i+2]);
   const e=sub(b,a),f=sub(c,a),p=cross(direction,f),det=dot(e,p);
   if(Math.abs(det)<1e-8)continue;
   const s=sub(start,a),u=dot(s,p)/det,q=cross(s,e),w=dot(direction,q)/det,t=dot(f,q)/det;
   if(u>=-1e-6&&w>=-1e-6&&u+w<=1.000001&&t>1e-6)return true;
  }
  return false;
 }
 assert.equal(occludes(g.structures,fromFloor(x)),false);
 assert.equal(occludes(g.closeDetail,fromFloor(x)),false);
 assert.equal(occludes(g.residenceGlass,fromFloor(x)),true,"glass lies on the ray but does not cast a shadow");
 assert.equal(occludes(g.structures,fromFloor(aperture.left-.18)),true);
});
