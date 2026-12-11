import assert from "node:assert/strict";
import test from "node:test";
import type { Geometry } from "../src/geometry-core.ts";
import type { InspectionPoint } from "../src/inspection-locomotion.ts";

Object.assign(globalThis,{__ADVISOR_SEED__:"ADVISOR-0126-KERRAN"});
const { villages }=await import("../src/geography.ts"),
  { featuresFor,tileForPosition,finalSurfaceAt }=await import("../src/world.ts"),
  { settlementExteriorFor }=await import("../src/settlement-exterior.ts"),
  { buildPropForTest }=await import("../src/geometry.ts"),
  { sourceUnitsPerMetreAt }=await import("../src/physical-scale.ts"),
  { wrapSourceX }=await import("../src/planet.ts"),
  { gateToLocal,gateClearHalfWidth,gatePostSpan }=await import("../src/settlement-gate-geometry.ts"),
  { inspectionCollision }=await import("../src/inspection-contact.ts"),
  { INSPECTION_BODY }=await import("../src/inspection-locomotion.ts");

function triangles(geometry: Geometry, transform: (x:number,y:number,z:number)=>InspectionPoint){
  const out=[];
  for(let i=0;i<geometry.indices.length;i+=3) {
    const ids=Array.from(geometry.indices.slice(i,i+3)),
      tri=ids.map(id=>transform(geometry.positions[id*3],geometry.positions[id*3+1],geometry.positions[id*3+2])) as
        [InspectionPoint,InspectionPoint,InspectionPoint];
    const [a,b,c]=tri;
    out.push({triangle:tri,minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
      minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y),minZ:Math.min(a.z,b.z,c.z),maxZ:Math.max(a.z,b.z,c.z)});
  }
  return out;
}
const identity=(x:number,y:number,z:number)=>({x,y,z});

test("both actual Kerran Alderwick gate orientations retain their portals and close the off-road wall gaps",()=>{
  const place=villages[0], plan=settlementExteriorFor(place);
  assert.equal(place.name,"Alderwick");
  assert.equal(plan.gates.length,2);
  const stations=[[-30830.219859436856,14964.133839779794],[-30817.05084108738,14962.445961397949]];
  assert.deepEqual(plan.gates.map(gate=>[gate.x,gate.z]),stations,"existing SEED gate addresses");
  for(const [i,gate] of [...plan.gates.entries()]){
    const lookup = featuresFor(tileForPosition(gate.x,gate.z)).find(f=>f.kind==="gate"&&f.code.endsWith(gate.id));
    assert.ok(lookup?.gateGeometry, "actual gate in fine-detail native world");
    const g=lookup, assembly=g.gateGeometry!, yaw=g.yawRad!, c=Math.cos(yaw), s=Math.sin(yaw),
      gateBody=buildPropForTest(g,2), old=buildPropForTest({...g,gateGeometry:undefined},2),
      toLocal=(x:number,y:number,z:number)=>({x:c*x-s*z,y,z:s*x+c*z});
    const opening=gateClearHalfWidth(g.widthM!);
    assert.equal(opening.toFixed(2),"3.06");
    assert.equal(assembly.wallEnds.length,2);
    assert.deepEqual(gateBody.structures.positions.slice(0,old.structures.positions.length),old.structures.positions,
      "unaltered beam and jamb coordinates");
    const actualLeaves=triangles(gateBody.detail,toLocal).filter((_,tri)=>{
      const v=gateBody.detail.indices[tri*3]*4;
      return gateBody.detail.colors[v]===114&&gateBody.detail.colors[v+1]===76&&gateBody.detail.colors[v+2]===48;
    });
    assert.equal(actualLeaves.length,20,"two ten-triangle leaf panels");
    const border=assembly.wallEnds.map(end=>{
      const piece=featuresFor(tileForPosition(end.pieceX,end.pieceZ)).find(f=>f.kind==="border"&&f.x===end.pieceX&&f.z===end.pieceZ);
      assert.ok(piece,"recorded wall terminal actually materializes in the adjacent fine tile");
      const mesh=buildPropForTest(piece,2), m=sourceUnitsPerMetreAt(gate.z),
        ox=wrapSourceX(piece.x-gate.x)/m.x,oz=(piece.z-gate.z)/m.z;
      return triangles(mesh.structures,(x,y,z)=>toLocal(ox+x/m.x,y+piece.y-g.y,oz+z/m.z));
    }).flat();
    const actual=[...triangles(gateBody.structures,toLocal),...triangles(gateBody.detail,toLocal),...border],
      previous=[...triangles(old.structures,toLocal),...triangles(old.detail,toLocal),...border],
      sweep=(solids:typeof actual)=>inspectionCollision({supports:()=>({heightM:0,slope:0,walkable:true}),solids:()=>solids});
    for(const side of [-1,1]){
      const panels=actualLeaves.filter(t=>side*(t.minX+t.maxX)>0);
      assert.equal(panels.length,10);
      const pts=panels.flatMap(t=>t.triangle);
      assert.ok(pts.every(p=>side*p.x>opening),"open panels never narrow the real doorway");
      assert.ok(pts.some(p=>Math.abs(p.z)<.89&&side*p.x<gatePostSpan(g.widthM!)/2+.9),
        "leaf root seats into its own jamb and iron hinges, never floating");
      assert.ok(Math.max(...pts.map(p=>assembly.inward*p.z))>1.29,"distinct open depth and swing");
      assert.ok(Math.max(...pts.map(p=>side*p.x))>opening+.58,"leaf swings outward to its own verge");
      assert.ok(Math.max(...pts.map(p=>p.y))-Math.min(...pts.map(p=>p.y))>3.6);
      const terminal=assembly.wallEnds.find(t=>t.side===side)!;
      const hx=side*(gatePostSpan(g.widthM!)/2+.14), hz=-assembly.inward*.58,
        dx=terminal.x-hx, dz=terminal.z-hz,
        length=Math.hypot(dx,dz), ox=-dz/length,oz=dx/length;
      const join=triangles(gateBody.structures,toLocal).slice(old.structures.indices.length/3),
        hingeX=side*(opening+.28),hingeZ=.71*assembly.inward,
        openX=side*Math.sin(assembly.leafSwing),openZ=assembly.inward*Math.cos(assembly.leafSwing);
      const p=(t:number)=>identity(hingeX+t*openX,.6,hingeZ+t*openZ);
      assert.equal(sweep([...join,...border]).clear(p(.40),p(opening+.12),{...INSPECTION_BODY,radiusM:.07}),
        true,`swept leaf panel remains out of attached stone: ${g.name} side ${side} at ${assembly.leafSwing*180/Math.PI}°`);
      let reproduced=0;
      for(const t of [0,.05,.36,.48,.60,.72,.9,1]){
        const a=identity(hx+t*dx-ox*.8,.04,hz+t*dz-oz*.8),
          b=identity(hx+t*dx+ox*.8,.04,hz+t*dz+oz*.8);
        if(t>.3&&t<.8&&sweep(previous).clear(a,b,INSPECTION_BODY)===true)reproduced++;
        assert.equal(sweep(actual).clear(a,b,INSPECTION_BODY),false,`unwanted gap ${g.name} side=${side} t=${t}`);
        assert.equal(sweep(actual).clear(b,a,INSPECTION_BODY),false);
      }
      assert.ok(reproduced>0,`legacy gate left at least one passable gap along ${g.name} side ${side}`);
    }
    for(const x of [0,-opening+.36,opening-.36]){
      const a=identity(x,.025,-5),b=identity(x,.025,5);
      assert.equal(sweep(actual).clear(a,b,INSPECTION_BODY),true,`gate ${i} obstructs inside original aperture x=${x}`);
      assert.equal(sweep(actual).clear(b,a,INSPECTION_BODY),true);
    }
    // Also follow the true oblique existing main street on its last five
    // metres, not only the conceptual line normal to the gateway.
    const street=plan.streets[0].points;
    for(const j of [0,street.length-1]){
      const end=gateToLocal(street[j],gate,yaw);
      if(Math.hypot(end.x,end.z)>.01)continue;
      const near=gateToLocal(street[j===0?1:j-1],gate,yaw), l=Math.hypot(near.x,near.z);
      const a=identity(5*near.x/l,.025,5*near.z/l),b=identity(0,.025,0);
      assert.equal(sweep(previous).clear(a,b,INSPECTION_BODY),true,"test leg must be previously open");
      assert.equal(sweep(actual).clear(a,b,INSPECTION_BODY),true,"original approaching street stays traversable");
      assert.equal(sweep(actual).clear(b,a,INSPECTION_BODY),true);
      const lateral=identity(-near.z/l,0,near.x/l);
      let existingLanes=0;
      for (const offset of [-2,-1.5,-1,-.5,0,.5,1,1.5,2]) {
        const shift=(p:InspectionPoint)=>identity(p.x+offset*lateral.x,p.y,p.z+offset*lateral.z);
        const s=shift(a), t=shift(b);
        if(sweep(previous).clear(s,t,INSPECTION_BODY)!==true)continue;
        existingLanes++;
        assert.equal(sweep(actual).clear(s,t,INSPECTION_BODY),true,
          `an originally clear oblique approach is narrowed at lateral x=${offset}`);
        assert.equal(sweep(actual).clear(t,s,INSPECTION_BODY),true);
      }
      assert.ok(existingLanes>=4,"measured more than the centreline");
    }
    const ground=finalSurfaceAt(g.x,g.z);
    assert.equal(ground.water.kind,"none");
    assert.ok(ground.walkable);
    console.log(`${g.name}: ${(opening*2).toFixed(2)} m unchanged opening, two fitted wall joins and two swung leaves`);
  }
});
