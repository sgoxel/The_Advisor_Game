import assert from "node:assert/strict";
import test from "node:test";
import {featuresFor,finalSurfaceAt,WORLD_SEED} from "../src/world.ts";
import {inspectionTile} from "../src/inspection-view.ts";
import {inspectionEntryPlanAt} from "../src/inspection-entry-target.ts";
import {buildPropForTest} from "../src/geometry.ts";
import {residenceFootSupport} from "../src/residence-foot-support.ts";
import {buildResidenceWalkContact} from "../src/residence-walk-contact.ts";
import {inspectionCollision} from "../src/inspection-contact.ts";
import {beginInspection,stepInspection,INSPECTION_BODY} from "../src/inspection-locomotion.ts";
import {CHATEAU_PILOT,planNativeChateau,chateauStoreys,chateauCandidateMesh,chateauFloorContent,type ChateauBox} from "../src/chateau-native-plan.ts";
const inside=(b:ChateauBox,x:number,y:number,z:number)=>x>b[0]+1e-5&&x<b[3]-1e-5&&y>b[1]+1e-5&&y<b[4]-1e-5&&z>b[2]+1e-5&&z<b[5]-1e-5;
test("actual existing Lakewell Hall owner admits five floors and distinct chateau profile, not a duplicate building",t=>{
 const tile=inspectionTile(-46849.97681009974,14122.004262357414)!;
 assert.equal(WORLD_SEED,CHATEAU_PILOT.seed);assert.equal(tile.key,CHATEAU_PILOT.tile);
 const matching=featuresFor(tile).filter(f=>f.kind==="keep"&&f.code===CHATEAU_PILOT.owner);
 assert.equal(matching.length,1);const f=matching[0];assert.equal(f.name,"Lakewell Hall");
 const stock=buildPropForTest(f,2);
 assert.equal(stock.structures.indices.length/3,40);
 assert.equal(inspectionEntryPlanAt({x:f.x,z:f.z}).kind,"unavailable","stock solid remains unenterable before runtime integration");
 const p=planNativeChateau(WORLD_SEED,tile,f)!;assert(p);
 assert.equal(chateauStoreys(0),4);assert.equal(chateauStoreys(4),5);
 assert.equal(p.storeys,5);assert.deepEqual(p.shell.floors.map(f=>f.yM),[0,3.1,6.2,9.3,12.4]);
 assert(!planNativeChateau(WORLD_SEED,tile,f,6));assert(!planNativeChateau("different",tile,f));
 assert(!planNativeChateau(WORLD_SEED,{...tile,key:"other"},f));
 assert(!planNativeChateau(WORLD_SEED,tile,{...f,widthM:34}));assert.equal(p.heightM,15.5);
 let samples=0;
 for(let a=-7.5;a<=7.5;a+=.75)for(let z=-.75;z<=13.5;z+=.75){const q=p.toWorld(a,z,0),s=finalSurfaceAt(q.x,q.z);
  assert(s.walkable&&s.water.kind==="none");assert(Math.abs(s.groundHeight-f.y)<.012);samples++;}
 const canonical=p.toWorld(p.doorX,p.doorZ,0);
 assert(Math.hypot(canonical.x-f.entranceX!,canonical.z-f.entranceZ!)<.000001);
 assert(p.doorZ>0&&p.doorZ<p.wallThicknessM);
 const door=p.toWorld(p.doorX,0,0),m=chateauCandidateMesh(p)!;assert(m);
 const count=m.geometry.indices.length/3,glassCount=m.glass.indices.length/3;
 assert(count<2600&&glassCount<=480);
 assert.equal(m.leaves.length,11);assert(m.leaves.every(l=>l.geometry.indices.length===36));
 for(let i=m.geometry.indices.length-18;i<m.geometry.indices.length;i++)assert(m.geometry.normals[m.geometry.indices[i]*3+1]>0,"outward sloped roof faces");
 assert(m.geometry.positions.every(Number.isFinite)&&m.geometry.normals.every(Number.isFinite));
 assert.equal(p.windows.length,40);assert.equal(p.roomPortals.length,10);assert.equal(p.rooms.length,5);
 assert(!p.walls.some(b=>inside(b,p.doorX,1.2,.2))&&p.walls.some(b=>inside(b,p.doorX+1.3,1.2,.2)));
 for(const box of p.glass){const x=(box[0]+box[3])/2,y=(box[1]+box[4])/2,z=(box[2]+box[5])/2;
  assert(!p.walls.some(b=>inside(b,x,y,z)),"actual glass aperture is not buried in solid wall");}
 for(const flight of p.shell.stairs){
  const [a,b,c,d]=flight.opening,x=(a+c)/2;
  for(const step of flight.steps){
   const z=(step.tread[1]+step.tread[3])/2;
   assert.equal(residenceFootSupport(p.shell,x,z,{minYM:step.yM-.001,maxYM:step.yM+.001}),step.yM);
   assert(![...p.walls,...p.roomWalls].some(v=>inside(v,x,step.yM+INSPECTION_BODY.heightM,z)));
  }
  assert(flight.clearWidthM>2*INSPECTION_BODY.radiusM&&flight.riseM<=.19&&flight.treadM>=.25);
  const y=p.shell.floors[flight.toLevel].yM;
  assert.equal(residenceFootSupport(p.shell,x,(b+d)/2,{minYM:y-.001,maxYM:y+.001}),undefined);
  assert.equal(residenceFootSupport(p.shell,x,d+.7,{minYM:y-.001,maxYM:y+.001}),y);
 }
 assert.equal(chateauFloorContent(p,{x:0,z:-.2,y:0},true),undefined);
 assert.equal(chateauFloorContent(p,{x:0,z:1,y:0},false),undefined);
 for(const floor of p.shell.floors){const q=chateauFloorContent(p,{x:0,z:1,y:floor.yM},true)!;
   assert(q&&q.level===floor.level&&q.lights.length===6&&q.props.length===4);
   assert(new Set([...q.lights,...q.props].map(a=>a.id)).size===10);
   // The front gallery and both separate rear chambers receive local
   // anchors rather than relying on light through a partition. This is
   // plan coverage, not observed renderer illumination.
   for(let x=-6.8;x<=6.8;x+=.4)for(let z=.6;z<=12.3;z+=.4){
    const L=q.lights.filter(l=>z<8.74?l.z<8.74:(l.z>8.96&&Math.sign(l.x)===Math.sign(x)));
    if(z>8.74&&z<8.96||Math.abs(x)<.11&&z>8.96)continue;
    assert(Math.min(...L.map(l=>Math.hypot(l.x-x,l.z-z)))<10);
   }
 }
 // Exercise existing swept body on candidate local render/contact geometry.
 // Source/footing is actual native lot; stock renderer has not been swapped.
 const solid=[...p.walls,...p.roomWalls,...p.glass].map(b=>({minX:b[0],minY:b[1],minZ:b[2],maxX:b[3],maxY:b[4],maxZ:b[5]}));
 const leafBoxes=p.doorLeaves.map(l=>({key:l.key,minX:l.box[0],minY:l.box[1],minZ:l.box[2],maxX:l.box[3],maxY:l.box[4],maxZ:l.box[5]}));
 const open=new Set<string>();

 const contact=buildResidenceWalkContact(p.shell,0,{project:(x,z,y)=>({x,y,z}),local:(x,z)=>({acrossM:x,inwardM:z})},undefined,true,q=>[...solid,...leafBoxes.filter(l=>!open.has(l.key))].filter(b=>q.minX<=b.maxX&&q.maxX>=b.minX&&q.minZ<=b.maxZ&&q.maxZ>=b.minZ&&q.minY<=b.maxY&&q.maxY>=b.minY));assert(contact);
 const native=inspectionCollision({supports:()=>({heightM:0,slope:0,walkable:true}),solids:contact.solids});
 const world={...native,ground:(x:number,z:number,r:number,reachYM?:number)=>{
  const own=contact.ground(x,z,r,reachYM);return own?own.hit:native.ground(x,z,r);
 }};
 let pose=beginInspection(p.doorX,-.65,Math.PI,world);assert(pose);
 const go=(label:string,x:number,z:number,targetY:number)=>{
   let i=0;while(pose&&Math.hypot(pose.feet.x-x,pose.feet.z-z)>.06&&i++<1500){
    pose=stepInspection({...pose,yaw:Math.atan2(x-pose.feet.x,pose.feet.z-z)},{forward:true,back:false,left:false,right:false},1/120,world);assert(pose.feet.y>=targetY-.04 || label==="climb",label+" fell below target floor "+JSON.stringify(pose));
   }
   assert(pose&&pose.grounded&&Math.hypot(pose.feet.x-x,pose.feet.z-z)<.07&&Math.abs(pose.feet.y-targetY)<.02,label+" "+JSON.stringify(pose));
 };
 assert.equal(world.clear(pose.feet,{x:p.doorX,y:0,z:1.3},INSPECTION_BODY),false,"closed exterior leaf blocks");
 open.add(p.doorLeaves[0].key); // Candidate contact only, no runtime hinge activation.
 go("enter",p.doorX,1.3,0);
 for(const s of p.shell.stairs){
  const x=(s.opening[0]+s.opening[2])/2,y=p.shell.floors[s.fromLevel].yM,Y=p.shell.floors[s.toLevel].yM;
  go("align flight",x,1.3,y);go("climb",x,s.endZM+.65,Y);
  go("cross gallery landing",0,s.endZM+.65,Y);go("front gallery",0,1.3,Y);
 }
 const top=p.shell.floors.at(-1)!.yM;assert.equal(top,12.4);
 go("highest gallery",0,7.55,top);go("align last private room",3.15,7.55,top);assert.equal(world.clear(pose.feet,{x:3.15,y:top,z:10.7},INSPECTION_BODY),false,"highest room closed leaf blocks");
 const highest=p.roomPortals.find(r=>r.level===4&&r.rect.left>0)!;open.add(highest.key);
 go("visit fifth-floor chamber",3.15,10.7,top);go("return to fifth gallery",3.15,7.55,top);
 go("highest front gallery",3.15,1.3,top);
 for(const s of [...p.shell.stairs].reverse()){
  const x=(s.opening[0]+s.opening[2])/2,y=p.shell.floors[s.fromLevel].yM,Y=p.shell.floors[s.toLevel].yM;
  // Avoid walking through the upper stair hole to reach its far landing.
  go("upper centre",0,1.3,Y);go("reach upper rear gallery",0,s.endZM+.65,Y);
  go("align top landing",x,s.endZM+.65,Y);go("descend",x,1.3,y);
 }
 go("align same door",p.doorX,1.3,0);go("exit same native frontage",p.doorX,-.65,0);
 t.diagnostic(JSON.stringify({owner:p.owner,tile:p.tile,nativeStockTriangles:stock.structures.indices.length/3,candidateTriangles:count,glassCount,leafTriangles:m.leaves.length*12,height:p.heightM,floors:p.shell.floors.map(f=>f.yM),steps:p.shell.stairs.map(s=>s.steps.length),drySamples:samples,sourceDoor:door,canonicalInsideWall:p.doorZ,route:"five floors up and down, highest chamber, same exit",end:pose.feet}));
});
