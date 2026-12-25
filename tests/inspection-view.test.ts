import {DEFAULT_GRAPHICS,FPS_DISTANCES} from "../src/graphics-preferences.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {grassSectorForCamera} from "../src/grass-sector-prototype.ts";
import {advanceFocusRoute,inFocusAdmissionArea,metricCursorAt,metricRoutePosition,prepareMetricRoute} from "../src/focus-locomotion.ts";
import {INSPECTION_LENS,inspectionTerrainCoverageView,inspectionGroundFocus,inspectionEntry,inspectionHalo,inspectionRecenterMotion,inspectionStreamRefresh,inspectionVerticalFov,inspectionViewLine} from "../src/inspection-view.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {tileAt,selectTiles} from "../src/world.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as METRES, wrapSourceX} from "../src/planet.ts";
import {buildTile} from "../src/geometry.ts";
import type {InspectionCollision,InspectionPose} from "../src/inspection-locomotion.ts";

const base:InspectionPose={feet:{x:0,z:0,y:30},yaw:0,pitch:0,grounded:true,verticalMps:0};
test("nearest certified entry is deterministic and does not change the map camera",()=>{
  const near:InspectionCollision={
    ground(x,z){return x<-.1&&Math.abs(z)<1?{heightM:30,slope:0,walkable:true}:undefined;},
    clear(){return true;},
  };
  assert.deepEqual(inspectionEntry(.4,near)?.feet,{x:-.5,z:0,y:30});
  assert.equal(inspectionEntry(0,{...near,clear:()=>undefined}),undefined);
});

test("desktop FPS keeps 90 degrees horizontally at 16:9 and the default distance is shared",()=>{
  const horizontal = 2 * Math.atan(Math.tan(inspectionVerticalFov() * Math.PI / 360) * 16 / 9) * 180 / Math.PI;
  assert.ok(Math.abs(horizontal - 90) < 1e-9);
  assert.equal(inspectionVerticalFov(true),inspectionVerticalFov(false));
  assert.equal(INSPECTION_LENS.nearM,.08);
  assert.equal(INSPECTION_LENS.farM,60);
  assert.equal(DEFAULT_GRAPHICS.distanceM,1000);
  assert.deepEqual([...FPS_DISTANCES],[60,90,120,150,180,250,750,1000,1500,2000]);
});

test("capped terrain-only backgrounds cover both real FPS cones during walking and turning in Kerran",()=>{
  const eye={x:-30827,z:14950},aspect=16/9,pixels=900;
  const frame=new LocalRenderFrame(eye.x,eye.z);
  const coarse=new Map<string,number>();
  for(const touch of [false,true])for(const farM of [60,180,1000,2000])for(const advance of [0,10]){
    const slope=Math.tan(inspectionVerticalFov(touch)*Math.PI/360);
    const origin=frame.renderToSource(advance/METRES,0);
    const view=inspectionTerrainCoverageView(origin,aspect,pixels,touch,farM);
    const tiles=selectTiles(view,Math.max(512,pixels*.75),16);
    assert(tiles.length>0&&tiles.length<=16);
    for(const heading of [0,Math.PI/3,Math.PI/2,Math.PI,3*Math.PI/2]){
      const s=Math.sin(heading),c=Math.cos(heading);
      for(const depth of [farM*.5,farM*.75,farM-5])for(const lateral of [-.95*depth*slope*aspect,0,.95*depth*slope*aspect]){
        const sample=frame.renderToSource((advance+s*depth+c*lateral)/METRES,(-c*depth+s*lateral)/METRES);
        const tile=tiles.find(t=>Math.abs(wrapSourceX(sample.x-(t.minX+t.size/2)))<=t.size/2&&
          Math.abs(sample.z-(t.minZ+t.size/2))<=t.size/2);
        assert(tile,`ground coverage lost at ${depth} m, turn ${heading}, lateral ${lateral}`);
        if(!coarse.has(tile.key)){
          const result=buildTile(tile,{terrainOnly:true});
          assert(result.terrain.indices.length>0);
          for(const layer of ["detail","structures","nature"] as const)
            assert.equal(result[layer].indices.length,0,`coarse coverage must not add ${layer}`);
          coarse.set(tile.key,result.terrain.indices.length);
        }
      }
    }
  }
  assert(coarse.size>0);
});

test("the focus footprint uses the matching desktop or touch lens",()=>{
  const frame=new LocalRenderFrame(0,0), buffer={entryBufferM:18,exitBufferM:24};
  const desktop=inspectionGroundFocus(frame,base,16/9,buffer);
  const touch=inspectionGroundFocus(frame,base,16/9,buffer,true);
  assert.ok(Math.abs(desktop.shape.halfWidthM - 60) < .01);
  assert.ok(Math.abs(touch.shape.halfWidthM - desktop.shape.halfWidthM) < .01);
});

test("inspection uses a normal eye-height and a presentation-only stream threshold",()=>{
  const frame=new LocalRenderFrame(-48948,11617);
  const lines=inspectionViewLine(frame,{...base,pitch:Math.PI/6});
  assert.ok(Math.abs(lines.eyeM-31.68)<1e-8);
  assert.ok(Math.abs(lines.lookM-33.68)<1e-8);
  assert.ok(lines.look.z<lines.eye.z);
  assert.equal(inspectionStreamRefresh(base,{...base,pitch:1}),false);
  assert.equal(inspectionStreamRefresh(base,{...base,yaw:.08,feet:{...base.feet,x:.8}}),false);
  assert.equal(inspectionStreamRefresh(base,{...base,yaw:.4}),true);
  assert.equal(inspectionStreamRefresh({...base,yaw:Math.PI-.03},{...base,yaw:-Math.PI+.02}),false);
  assert.equal(inspectionStreamRefresh(base,{...base,feet:{...base.feet,z:2}}),true);
});

test("a physical fine halo wraps longitude and never invents a polar neighbour",()=>{
  const ring=inspectionHalo(tileAt(17,0,65536))!;
  assert.equal(new Set(ring.map(t=>t.key)).size,9);
  assert(ring.some(t=>t.x===2**17-1));
  assert.equal(inspectionHalo(tileAt(17,0,32768)),undefined);
});


test("discard the capture recenter spike but accept ordinary look and later motions",()=>{
  assert.equal(inspectionRecenterMotion(1,-510,332),true);
  assert.equal(inspectionRecenterMotion(1,65,17),false);
  assert.equal(inspectionRecenterMotion(2,10,-332),true);
  assert.equal(inspectionRecenterMotion(3,-510,332),false);
});

test("FPS animal focus follows walked eye and heading instead of the entry map pin", () => {
  const frame = new LocalRenderFrame(-30827,14950);
  const buffer = {entryBufferM:18, exitBufferM:24};
  const initial=inspectionGroundFocus(frame,base,1.45,buffer);
  const moved={...base,feet:{x:0,z:-22,y:30}};
  const look=inspectionGroundFocus(frame,moved,1.45,buffer);
  const reverse=inspectionGroundFocus(frame,{...moved,yaw:Math.PI},1.45,buffer);
  const area=(o:typeof look)=>({...o.shape,origin:{eastM:0,northM:0}});
  assert.notEqual(look.z,initial.z);
  assert.equal(reverse.z,look.z);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:39},area(look),0),true);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:39},area(reverse),0),false);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:75},area(look),0),true);
  assert.equal(inFocusAdmissionArea({eastM:0,northM:95},area(look),0),false);
  assert.equal(inFocusAdmissionArea({eastM:85,northM:5},area(look),0),false);
  const route=prepareMetricRoute([{eastM:0,northM:39},{eastM:0,northM:70}]);
  const held=metricCursorAt(route,0), pace={nearMps:1.25,farMps:10};
  const observed=advanceFocusRoute(route,held,1,pace,area(look));
  assert.equal(metricRoutePosition(route,observed).distanceM,1.25);
  assert.deepEqual(advanceFocusRoute(route,observed,0,pace,area(reverse)),observed);
  const gone=advanceFocusRoute(route,observed,1,pace,area(reverse));
  assert.equal(metricRoutePosition(route,gone).distanceM,11.25);
});


test("portrait touch uses a true 60 degree horizontal lens at each aspect, without stretch", () => {
  const frame=new LocalRenderFrame(0,0),buffer={entryBufferM:18,exitBufferM:24};
  const horizontal=(v:number,a:number)=>2*Math.atan(Math.tan(v*Math.PI/360)*a)*180/Math.PI;
  for(const [width,height] of [[360,800],[412,839],[945,1575],[1,1]]){
    const a=width/height,v=inspectionVerticalFov(true,a);
    assert.ok(Math.abs(horizontal(v,a)-60)<1e-9);
    assert.ok(v<124,"narrower vertical framing than the rejected wide view");
    assert.ok(Math.abs(Math.tan(v*Math.PI/360)/height-Math.tan(Math.PI/6)/width)<1e-12,
      "identical per-pixel horizontal and vertical ray slopes; no stretch");
    const focus=inspectionGroundFocus(frame,base,a,buffer,true);
    assert.ok(Math.abs(focus.shape.halfWidthM-60*Math.tan(Math.PI/6))<.01);
    const coverage=inspectionTerrainCoverageView({x:0,z:0},a,height,true,1000);
    const slope=Math.tan(v*Math.PI/360);
    assert.ok(Math.abs(coverage.halfHeight*METRES-1000*Math.hypot(1,slope,slope*a))<1e-8);
  }
  assert.equal(inspectionVerticalFov(true,NaN),inspectionVerticalFov(true,1));
  assert.equal(inspectionVerticalFov(true,0),inspectionVerticalFov(true,1));
  assert.equal(inspectionVerticalFov(false,360/800),inspectionVerticalFov(false,16/9));
});

test("landscape phone has 90 degrees horizontal across supported aspects and real grass sector", () => {
  for(const aspect of [844/390,16/9]){
    const vertical = inspectionVerticalFov(true,aspect);
    const horizontal = 2*Math.atan(Math.tan(vertical*Math.PI/360)*aspect)*180/Math.PI;
    assert.ok(Math.abs(horizontal-90)<1e-9);
    assert.ok(vertical<90);
    assert.equal(grassSectorForCamera(vertical,aspect,false),120);
  }
  assert.ok(inspectionVerticalFov(true,844/390)<inspectionVerticalFov(true,16/9));
  assert.equal(inspectionVerticalFov(false,844/390),inspectionVerticalFov(false,16/9));
});

test("rotating a phone restores 60 portrait and 90 landscape without changing desktop", () => {
  const aspectSequence=[844/390,390/844,16/9,390/844];
  const horizontal=(v:number,a:number)=>2*Math.atan(Math.tan(v*Math.PI/360)*a)*180/Math.PI;
  const [wide,portrait,otherWide,portraitAgain]=aspectSequence.map(a=>inspectionVerticalFov(true,a));
  assert.ok(wide<otherWide&&otherWide<90);
  assert.ok(Math.abs(horizontal(portrait,390/844)-60)<1e-9);
  assert.equal(portraitAgain,portrait);
  assert.ok(aspectSequence.every(a=>inspectionVerticalFov(false,a)===inspectionVerticalFov(false)));
});
