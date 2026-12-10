import assert from 'node:assert/strict';
import test from 'node:test';
import {beginInspection, INSPECTION_BODY, inspectionWheelAction, lookInspection, stepInspection,
  type InspectionCollision, type InspectionKeys, type InspectionPose} from '../src/inspection-locomotion.ts';

const idle: InspectionKeys = {forward:false, back:false, left:false, right:false};
const ground=(heightM=0)=>({heightM,slope:0,walkable:true});
const plain: InspectionCollision={ground:()=>ground(),clear:()=>true};
const start=(w=plain,yaw=0)=>{const r=beginInspection(0,0,yaw,w);assert(r);return r;};
const tick=(w:InspectionCollision, p:InspectionPose, keys:Partial<InspectionKeys>,frames=60)=>{
  for(let i=0;i<frames;i++) p=stepInspection(p,{...idle,...keys},1/60,w);
  return p;
};
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-9,a+' != '+b);

test('desktop opt-in zoom only enters beyond the last ordinary map stop',()=>{
  assert.equal(inspectionWheelAction('disabled',true,-100,false),'map');
  assert.equal(inspectionWheelAction('map',false,-100,false),'map');
  assert.equal(inspectionWheelAction('map',true,-100,false),'enter');
  assert.equal(inspectionWheelAction('map',true,100,false),'map');
  assert.equal(inspectionWheelAction('map',true,-100,true),'map');
  assert.equal(inspectionWheelAction('immersive',true,100,false),'exit-current');
  assert.equal(inspectionWheelAction('immersive',true,-100,false),'hold');
  assert.equal(inspectionWheelAction('immersive',true,100,true),'hold');
});

test('walking is camera-relative, diagonal normalized, no pitch movement',()=>{
  const a=tick(plain,start(),{forward:true});
  close(a.feet.z,-INSPECTION_BODY.speedMps); close(a.feet.x,0);
  const b=tick(plain,start(plain,Math.PI/2),{forward:true});close(b.feet.x,INSPECTION_BODY.speedMps);
  const c=tick(plain,start(),{forward:true,right:true});close(Math.hypot(c.feet.x,c.feet.z),INSPECTION_BODY.speedMps);
  const d=tick(plain,lookInspection(start(),0,-5000),{forward:true});
  close(d.feet.y,0);close(d.feet.z,a.feet.z);assert(d.grounded);
  const e=tick(plain,start(),{back:true,left:true});
  close(Math.hypot(e.feet.x,e.feet.z),INSPECTION_BODY.speedMps);
});

test('entry and motion fail closed when support or body clearance is unknown',()=>{
  assert.equal(beginInspection(0,0,0,{...plain,ground:()=>undefined}),undefined);
  assert.equal(beginInspection(0,0,0,{...plain,clear:()=>undefined}),undefined);
  const limit:InspectionCollision={...plain,ground:x=>x>.4?undefined:ground()};
  const ending=tick(limit,start(limit),{right:true});
  assert(ending.feet.x>.3&&ending.feet.x<=.4);
  close(ending.feet.y,0);assert(ending.grounded);
  const known=tick({...plain,clear:(a,b)=>a.x===b.x?true:undefined},start(),{right:true});
  close(known.feet.x,0);
});

test('swept thin wall is not skipped at ordinary or unusually long frames',()=>{
  const wall:InspectionCollision={...plain,clear:(a,b,body)=>
   !(Math.max(a.x,b.x)+body.radiusM>=.60&&Math.min(a.x,b.x)-body.radiusM<=.61)};
  const p=tick(wall,start(wall),{right:true});
  assert(p.feet.x<.60-INSPECTION_BODY.radiusM&&p.feet.x>.25);
  const q=stepInspection(p,{...idle,right:true},50,wall);
  assert(q.feet.x<.60-INSPECTION_BODY.radiusM);
  const slide=tick(wall,start(wall),{right:true,forward:true});
  assert(slide.feet.x<.60-INSPECTION_BODY.radiusM&&slide.feet.z<-1);
});

test('ordinary step is grounded; tall step and low lintel block',()=>{
  const steps=(rise:number): InspectionCollision=>({...plain,ground:x=>ground(x>.25?rise:0)});
  const easy=steps(.23);
  const p=tick(easy,start(easy),{right:true});
  close(p.feet.y,.23);assert(p.grounded&&p.feet.x>2);
  const tall=steps(.4);
  const q=tick(tall,start(tall),{right:true});
  close(q.feet.y,0);assert(q.feet.x<=.25);
  const lintel={...easy,clear:(a:InspectionPose['feet'],b:InspectionPose['feet'])=>Math.max(a.y,b.y)<.15};
  const r=tick(lintel,start(lintel),{right:true});close(r.feet.y,0);assert(r.feet.x<=.25);
});

test('known descent uses gravity; unknown/steep edge never turns into fall-through',()=>{
  const drop:InspectionCollision={...plain,ground:x=>ground(x>.25?-.8:0)};
  const early=tick(drop,start(drop),{right:true},8);
  assert(early.feet.x>.25&&early.feet.y>-.8&&!early.grounded&&early.verticalMps<0);
  const settled=tick(drop,early,{},60);
  close(settled.feet.y,-.8);assert(settled.grounded);
  const steep:InspectionCollision={...plain,ground:x=>({...ground(),slope:x>.3?1.3:.4})};
  const stop=tick(steep,start(steep),{right:true});assert(stop.feet.x<=.3&&stop.grounded);
});

test('look guards non-finite input; giant frame is clamped and state is not mutated',()=>{
  const p=start();
  assert.equal(lookInspection(p,Infinity,0),p);
  assert.equal(stepInspection(p,idle,NaN,plain),p);
  const q=stepInspection(p,{...idle,forward:true},600,plain);
  assert(Math.abs(q.feet.z)<=INSPECTION_BODY.speedMps/15+1e-9);
  close(p.feet.z,0);
});
