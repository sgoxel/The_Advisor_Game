import test from 'node:test';import assert from 'node:assert/strict';import {needsLivingRouteObstacleCheck,LivingActiveRouteDependencies,scheduleTravelEnvelope} from '../src/living-route-admission.ts';
const p=(eastM:number,northM=0)=>({eastM,northM}),player=p(0);
test('stationary human/animal irrelevant; active crossing with both endpoints outside remains eligible',()=>{
 assert.equal(needsLivingRouteObstacleCheck({active:false,player,from:p(0),to:p(2000)}),false);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(-1500),to:p(1500),detourBoundM:0}),true);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1000),to:p(1500),detourBoundM:0}),true);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1000.1),to:p(1600),detourBoundM:0}),false);
});
test('unknown detours stay conservative; verified bounds admit or reject only as justified',()=>{
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1500),to:p(2500)}),true);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1100),to:p(2500),detourBoundM:200}),true);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1300),to:p(2500),detourBoundM:200}),false);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1800),travelReachM:700}),false);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(1800),travelReachM:800}),true);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player,from:p(NaN),to:p(2500),detourBoundM:0}),true);
});
test('closing one verified edge invalidates only its active route once even with overlapping edge keys',()=>{
 const d=new LivingActiveRouteDependencies();for(let i=0;i<10000;i++)d.register(`leg-${i}`,[`e-${i}`]);d.register('leg-4',['e-4','cross']);
 assert.deepEqual(d.invalidateChangedEdges(['e-4','e-4']),{routes:['leg-4'],examined:1});
 assert.deepEqual(d.invalidateChangedEdges(['cross','e-4']),{routes:[],examined:2});
 assert.deepEqual(d.invalidateChangedEdges(['e-5']),{routes:['leg-5'],examined:1});
 d.register('leg-4',['new']);assert.deepEqual(d.invalidateChangedEdges(['new']),{routes:['leg-4'],examined:1});
});


test("schedule anchor envelope preserves overdue legs across nominal errand/rest and bounds possible travel",()=>{
 const plan=[{anchor:"home",start:0},{anchor:"home",start:100},{anchor:"market",start:300},{anchor:"market",start:500},{anchor:"work",start:900}];
 assert.deepEqual(scheduleTravelEnvelope(plan,1,86400,1),{possible:false,reachM:0});
 assert.deepEqual(scheduleTravelEnvelope(plan,2,86400,1),{possible:true,reachM:600});
 assert.deepEqual(scheduleTravelEnvelope(plan,3,86400,1),{possible:true,reachM:600});
 assert.equal(needsLivingRouteObstacleCheck({active:true,player:p(1700),from:p(0),travelReachM:600}),false);
 assert.equal(needsLivingRouteObstacleCheck({active:true,player:p(1600),from:p(0),travelReachM:600}),true);
});
