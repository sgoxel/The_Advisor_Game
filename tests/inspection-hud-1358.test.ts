import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {headingBetween,headingLabel,inspectionHudReading,rulerOffsetPercent,wrapHeading,RULER_SPAN,RULER_TRACK_SPAN} from "../src/inspection-hud.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,lonLatToSource} from "../src/planet.ts";
import type {InspectionPose} from "../src/inspection-locomotion.ts";

const rad=Math.PI/180;
const pose:InspectionPose={feet:{x:0,z:0,y:42.5},yaw:0,pitch:0,verticalMps:0,grounded:true};
const error=(a:number,b:number)=>Math.abs(wrapHeading(a-b+180)-180);

test("true FPS headings follow the real camera ray at two distinct geographic origins and pitch is irrelevant",()=>{
  for(const lon of [-47,179.99999]) {
    const at=lonLatToSource(lon*rad,-49*rad),frame=new LocalRenderFrame(at.x,at.z);
    for(const heading of [0,15,45,90,180,270,359.8]){
      const p={...pose,yaw:heading*rad};
      const result=inspectionHudReading(frame,p);
      assert.ok(error(result.heading,heading)<.0002,`${heading}: ${result.heading}`);
      assert.equal(inspectionHudReading(frame,{...p,pitch:1.4}).heading,result.heading);
    }
    const initial=inspectionHudReading(frame,pose);
    const moved=inspectionHudReading(frame,{...pose,feet:{x:10,z:-8,y:45.3}});
    assert.notEqual(initial.position,moved.position);
    assert.match(initial.position,/49\.000000°S.*42\.5 m$/);
    assert.match(moved.position,/45\.3 m$/);
    const actual=frame.renderToLonLat(10/SCALE,-8/SCALE);
    assert.ok(moved.position.includes((Math.abs(actual.lat/rad)).toFixed(6)));
    assert.ok(moved.position.includes((Math.abs(actual.lon/rad)).toFixed(6)));
  }
});

test("geographic north and east cross longitude seam without a false full-turn",()=>{
  assert.ok(error(headingBetween({lon:Math.PI-.000001,lat:0},{lon:-Math.PI+.000001,lat:0}),90)<1e-8);
  assert.equal(wrapHeading(-.2),359.8);
  assert.equal(headingLabel(0),"N");assert.equal(headingLabel(45),"NE");assert.equal(headingLabel(90),"E");
  assert.equal(headingLabel(180),"S");assert.equal(headingLabel(270),"W");assert.equal(headingLabel(330),"330");
  assert.equal(headingLabel(360),"N");
  for(const h of [-.2,0,.2,90,180,270,359.8,360.2]){
    const middle=rulerOffsetPercent(h)*RULER_TRACK_SPAN/100;
    assert.ok(middle>=RULER_SPAN/2&&middle<=RULER_TRACK_SPAN-RULER_SPAN/2);
    assert.ok(error(middle-180,h)<1e-8);
  }
  const physicalShift=RULER_TRACK_SPAN/RULER_SPAN*(rulerOffsetPercent(.2)-rulerOffsetPercent(-.2))/100;
  assert.ok(Math.abs(physicalShift*RULER_SPAN+360-.4)<1e-9);
});

test("FPS navigation mounts once from live pose and never consumes pointer input or modifies the map HUD",()=>{
  const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/style.css",import.meta.url),"utf8");
  const src=readFileSync(new URL("../src/inspection-hud.ts",import.meta.url),"utf8");
  assert.match(main,/inspectionNavigationHud\?\?=mountInspectionHud\(WORLD_SEED\);\s*inspectionNavigationHud.update\(inspection.frame,inspection.pose\);/);
  assert.match(main,/else inspectionNavigationHud\?\.hide\(\)/);
  assert.match(css,/body:not\(\.inspection-mode\) #inspection-navigation-hud \{ display: none; \}/);
  assert.match(css,/#inspection-navigation-hud \{[^}]*pointer-events: none;/);
  assert.doesNotMatch(src,/addEventListener|onclick|tabIndex|requestPointerLock|\.innerHTML/);
});

test("FPS compact masthead preserves the single passive compass, date/time and actual 44px control targets",()=>{
  const css=readFileSync(new URL("../src/style.css",import.meta.url),"utf8");
  const src=readFileSync(new URL("../src/inspection-hud.ts",import.meta.url),"utf8");
  assert.match(src,/doc.querySelector\("\.masthead"\)\?\?doc.body/);
  assert.match(css,/body\.inspection-mode \.masthead \{[^}]*top: calc\(4px \+ env\(safe-area-inset-top\)\)[^}]*pointer-events: none;/);
  assert.match(css,/body\.inspection-mode \.masthead > :is\(button,a\) \{ pointer-events: auto;/);
  assert.match(css,/body\.inspection-mode #region-panel\.minimized #toggle-region-panel \{[^}]*min-width: 44px; min-height: 44px;/);
  assert.match(css,/#inspection-navigation-hud \{[^}]*width: 168px;[^}]*font: 600 8px\/1.15/);
  assert.match(css,/\.inspection-position,\.inspection-seed \{[^}]*overflow-wrap: anywhere; font-size: 8px;/);
  assert.match(css,/@media \(max-width: 380px\) \{[^]*?#build-badge \{ position: absolute;/);
});
