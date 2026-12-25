import assert from 'node:assert/strict';import test from 'node:test';import {readFile} from 'node:fs/promises';
Object.assign(globalThis,{__ADVISOR_SEED__:'ADVISOR-0126-KERRAN'});const b=new URL('../src/',import.meta.url).href;
test('actual Kerran wolf, rabbit and gazelle react from normal native dry stances',async t=>{
const {villages}=await import(b+'geography.ts'),{planCanonicalWolfRegion}=await import(b+'wolf-region-owner.ts'),{registerNativeWolfResidency}=await import(b+'world-wolf-residency.ts'),{seededGazelleHerdAt}=await import(b+'world-gazelles.ts'),{gazelleStateAt}=await import(b+'gazelle-herd.ts'),{KERRAN_RABBIT_WARREN,KERRAN_RABBIT_FORAGE_OWNER}=await import(b+'rabbit-forage-pilot-route.ts'),{seededRabbitWarrenAt}=await import(b+'world-rabbit-warrens.ts'),{inspectionTile,inspectionHalo}=await import(b+'inspection-view.ts'),{inspectionEntryPlanAt}=await import(b+'inspection-entry-target.ts'),{finalSurfaceAt}=await import(b+'world.ts'),{LocalRenderFrame}=await import(b+'render-frame.ts'),{CANONICAL_METRES_PER_SOURCE_UNIT:M,lonLatToSource,sourceToLonLat,greatCircleDistance}=await import(b+'planet.ts'),{captureInspectionTileSource}=await import(b+'inspection-detail-cache.ts'),{buildInspectionNativeIndex}=await import(b+'inspection-native-index.ts'),{createInspectionNativeWorld}=await import(b+'inspection-native-world.ts'),{beginInspection,INSPECTION_BODY}=await import(b+'inspection-locomotion.ts');
const {createWildlifePlayerProximity}=await import(b+'wildlife-player-proximity.ts'),{wildlifeNativeProximity}=await import(b+'wildlife-native-proximity.ts');
const oldSelf=Object.getOwnPropertyDescriptor(globalThis,'self'),oldFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=oldFetch;if(oldSelf)Object.defineProperty(globalThis,'self',oldSelf);else Reflect.deleteProperty(globalThis,'self');});
let packet;Object.defineProperty(globalThis,'self',{configurable:true,value:{postMessage(q){packet=q}}});globalThis.fetch=async u=>{const q=typeof u==='string'?new URL(u):u instanceof URL?u:new URL(u.url);if(q.protocol!=='file:')throw Error('offline');return new Response(await readFile(q))};const {renderTileJob}=await import(b+'tile-render-worker.ts');const packets=new Map();async function native(t){if(packets.has(t.key))return packets.get(t.key);packet=undefined;await renderTileJob({tile:t,kind:'detail',includeResidenceInteriorSources:true},performance.now());assert(packet?.data&&packet.natural,packet?.error);packets.set(t.key,packet);return packet;}
const home=villages[0],e=planCanonicalWolfRegion(Math.floor(home.x/256),Math.floor(home.z/256));assert(e.state==='candidate');const w=e.winner,tiles=[];for(const t of w.route.required){const p=await native(t);tiles.push({tile:t,geometry:p.data,nativeAdaptive:p.natural.replaced===true})}const actual=registerNativeWolfResidency(...w.cell,tiles);assert(actual.status==='registered');const pack=actual.pack,wp=pack.members[0].lane[0];
const herd=seededGazelleHerdAt({lat:-44.802688*Math.PI/180,lon:-73.330601*Math.PI/180});assert(herd);const gazelle=herd.members.find(m=>m.code.endsWith('/4'));const gp=gazelleStateAt(gazelle,170044).position,gs=lonLatToSource(gp.lon,gp.lat);const rabbit=seededRabbitWarrenAt(KERRAN_RABBIT_WARREN).rabbits.find(r=>r.code===KERRAN_RABBIT_FORAGE_OWNER),rs=lonLatToSource(rabbit.position.lon,rabbit.position.lat);
t.diagnostic(JSON.stringify({wolf:{pack:pack.code,territory:pack.territoryId,members:pack.members.map(m=>({code:m.code,start:m.lane[0],end:m.lane.at(-1)})),nativeTiles:w.route.required.length},gazelle:{herd:herd.code,member:gazelle.code,source:gs,y:gp.elevation},rabbit:{id:rabbit.code,source:rs,y:rabbit.position.elevation}}));
for(const [label,p] of [['wolf',wp],['gazelle',{...gs,elevation:gp.elevation}],['rabbit',{...rs,elevation:rabbit.position.elevation}]]){
 const frame=new LocalRenderFrame(p.x,p.z),indices=new Map(),tiles=new Map();for(const [dx,dz] of [[0,0],[0,10],[10,0],[-10,0],[0,-10]]){const at=frame.renderToSource(dx/M,dz/M);for(const tile of inspectionHalo(inspectionTile(at.x,at.z)))tiles.set(tile.key,tile)}
 for(const t of tiles.values()){const q=await native(t),top=q.natural.replaced?q.natural.surfaceVertices:0,cap=captureInspectionTileSource(top,q.data,t.key);const ix=cap&&buildInspectionNativeIndex(...cap.layerArgs);if(ix)indices.set(t.key,ix)}
 const world=createInspectionNativeWorld({frame,index:t=>indices.get(t.key),tileAtSource:q=>inspectionTile(q.x,q.z),neighbourhood:inspectionHalo,isDryWalkable:q=>{const s=finalSurfaceAt(q.x,q.z);return s.walkable&&s.water.kind==='none'&&s.deckHeight===null}});const stances=[];
 for(let a=0;a<8;a++){const yaw=a*Math.PI/4,feet=[];for(const distance of [10,8,6,4,2]){const dx=Math.sin(yaw)*distance,dz=-Math.cos(yaw)*distance,src=frame.renderToSource(dx/M,dz/M),pose=beginInspection(dx,dz,yaw+Math.PI,world);if(pose&&inspectionEntryPlanAt(src).kind==='open')feet.push({distance,src,feet:pose.feet});}if(feet.length===5&&feet.every((f,i)=>i===0||world.clear(feet[i-1].feet,f.feet,INSPECTION_BODY)===true))stances.push({yaw,feet});}
 assert(stances.length,`native stance ${label}`);const stance=stances[0].feet[label==='rabbit'?3:2],player=beginInspection(stance.feet.x,stance.feet.z,0,world);assert(player);const context=wildlifeNativeProximity(frame,world,player);assert(context);
 const origin={...sourceToLonLat(p.x,p.z),elevation:p.elevation},id=label==='wolf'?pack.members[0].code:label==='gazelle'?gazelle.code:rabbit.code;const events=[];const reactive=createWildlifePlayerProximity(ev=>events.push(ev));let state=reactive.resolve(label,id,origin,0,context);assert(state,`first actual ${label} reaction`);const startDistance=greatCircleDistance(origin,context.player);let peak=0,seenAttack=false;
 for(let tick=1;tick<=100;tick++){const old=state;state=reactive.resolve(label,id,origin,tick,context)??state;const q=lonLatToSource(state.position.lon,state.position.lat);assert(finalSurfaceAt(q.x,q.z).walkable&&finalSurfaceAt(q.x,q.z).water.kind==='none');assert.equal(state.code,id);peak=Math.max(peak,greatCircleDistance(origin,state.position));if(state.reaction==='attack')seenAttack=true;assert(greatCircleDistance(old.position,state.position)<.22);}
 assert(peak>1.2,`${label} actual displacement ${peak}`);if(label==='wolf'){assert(seenAttack&&events.length>=1&&events.every((v,i)=>i===0||v.tick-events[i-1].tick>=69),`actual wolf contact ${JSON.stringify({state,events})}`);}else assert(greatCircleDistance(state.position,context.player)>startDistance+2,`${label} actual flee distance`);
 // Captured from actual cold FPS 827 witness (candidate-827-wolf-cold-1715).
 // Reconstruct the final three real native member positions, exact grounded
 // player, and fixed teammates while the selected member flanks. This
 // isolates the proven obstruction without inventing an attack receipt.
 if(label==='wolf'){
  const src={x:-30987.6960909005,z:15091.715976539343},local=frame.sourceToRender(src.x,src.z),pose=beginInspection(local.x*M,local.z*M,0,world);assert(pose);
  const ctx=wildlifeNativeProximity(frame,world,pose);assert(ctx);
  const captured=[
   {lon:-0.7427287099457107,lat:-0.3617266060935729,elevation:23.023116063174694},
   {lon:-0.742727466698069,lat:-0.36172480355404835,elevation:23.022780877258654},
   {lon:-0.7427299109213745,lat:-0.3617284562274138,elevation:23.023448783327733},
  ];
  const codes=pack.members.map(m=>m.code),hits=[],crowd=createWildlifePlayerProximity(v=>hits.push(v));for(const i of [2,0,1])assert(crowd.resolve('wolf',codes[i],captured[i],0,ctx),`actual snapshot member ${i+1}`);
  const start=greatCircleDistance(captured[0],ctx.player);assert(start>1.40&&start<1.42);
  assert(greatCircleDistance(captured[0],captured[1])>1.3&&greatCircleDistance(captured[0],captured[2])>1.3);
  let s=crowd.current(codes[0]),flank=false;for(let tick=1;tick<=120;tick++){
   const previous=s;s=crowd.resolve('wolf',codes[0],captured[0],tick,ctx);assert(s);
   assert.equal(s.code,codes[0]);assert(greatCircleDistance(previous.position,s.position)<=.177);
   for(const i of [1,2])assert(greatCircleDistance(s.position,captured[i])>=1.3,'native flank preserves full pack separation');
   if(greatCircleDistance(s.position,ctx.player)>start+.005)flank=true;
   if(s.reaction==='attack')break;
  }
  assert(flank,'must take lawful lateral progress rather than deadlock');
  assert.equal(s.reaction,'attack',JSON.stringify(s));assert.equal(hits.length,1);
  assert(greatCircleDistance(s.position,ctx.player)<=1.15&&ctx.contact('wolf',s.position,ctx.player),'same genuine contact authority');
  t.diagnostic(JSON.stringify({actualPackSnapshot:{start,final:greatCircleDistance(s.position,ctx.player),travel:s.travelledM,events:hits.length}}));
 }
 const held=reactive.resolve(label,id,origin,101);assert.deepEqual(held?.position,state.position);
 const ring=inspectionHalo(inspectionTile(p.x,p.z)),missing=ring[0],saved=indices.get(missing.key);assert(saved);indices.delete(missing.key);const uncertain=createWildlifePlayerProximity();assert.equal(uncertain.resolve(label,id,origin,0,context),undefined,"missing native owner must prevent reaction");indices.set(missing.key,saved);t.diagnostic(JSON.stringify({label,id,tiles:tiles.size,indexed:indices.size,startDistance,peak,finalDistance:greatCircleDistance(state.position,context.player),events:events.length,state:state.reaction,normalStance:stance.src}));
}

});
