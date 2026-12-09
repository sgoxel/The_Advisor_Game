import assert from "node:assert/strict";
import {test} from "node:test";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "../src/config.ts";
import {greatCircleDistance,lonLatToSource} from "../src/planet.ts";
import {isRabbitHabitat,resolveRabbitWarren,type RabbitSite} from "../src/rabbit-warren.ts";
import {rabbitTerritoriesNear,createRabbitSceneQuery} from "../src/rabbit-scene-query.ts";
import {rabbitSiteAt,seededRabbitWarrenAt} from "../src/world-rabbit-warrens.ts";
import {outsideIntercityWildlifeExclusion} from "../src/world-core.ts";

const wood={lon:-1.171865448145386,lat:-.27832163920200104};
const sample:RabbitSite={terrain:"meadow",dryNaturalGround:true,outsideSettlement:true,
  elevation:12,waterClearanceM:41,gradient:.08};

test("dry woodland is a fallback, not a re-roll of complete older warrens",()=>{
  const mixed=(enabled:boolean)=>{
    let probes=0;
    return resolveRabbitWarren(wood,WORLD_SEED,WORLD_FOUNDATION_VERSION,()=>{
      const n=++probes;
      return n<=4?{...sample,terrain:enabled?"dry-woodland":"tundra"}:sample;
    });
  };
  assert.ok(mixed(false));
  assert.deepEqual(mixed(true),mixed(false));
  assert.ok(isRabbitHabitat({...sample,terrain:"dry-woodland"}));
  for(const invalid of [{dryNaturalGround:false},{outsideSettlement:false},{waterClearanceM:40},{gradient:.5}]){
    assert.equal(isRabbitHabitat({...sample,terrain:"dry-woodland",...invalid}),false);
  }
  const real={lon:-3.036333503656097,lat:.6626764002659757};
  const old=resolveRabbitWarren(real,WORLD_SEED,WORLD_FOUNDATION_VERSION,p=>{
    const s=rabbitSiteAt(p);
    return s.terrain==="dry-woodland"?{...s,dryNaturalGround:false}:s;
  });
  assert.ok(old);
  assert.deepEqual(seededRabbitWarrenAt(real),old);
});

test("fixed dry woodland adds a nearby rabbit without enlarging the query or entering the road verge",()=>{
  const old=(p:typeof wood)=>resolveRabbitWarren(p,WORLD_SEED,WORLD_FOUNDATION_VERSION,q=>{
    const s=rabbitSiteAt(q);
    return s.terrain==="dry-woodland"?{...s,dryNaturalGround:false}:s;
  });
  const visible=(resolve:typeof old)=>{
    let calls=0;
    const query=createRabbitSceneQuery(p=>{calls++;return resolve(p);},run=>run());
    query.request(wood);
    for(let j=0;j<9;j++)query.step();
    assert.ok(calls<=9);
    const first=query.visible(wood);
    query.request(null);
    assert.deepEqual(query.visible(wood),[]);
    query.request(wood);
    assert.deepEqual(query.visible(wood),first);
    return first;
  };
  assert.deepEqual(visible(old),[]);
  const rabbits=visible(seededRabbitWarrenAt);
  assert.equal(rabbits.length,1);
  assert.ok(greatCircleDistance(wood,rabbits[0].position)<60);
  const rabbit=rabbits[0],site=rabbitSiteAt(rabbit.position);
  const q=lonLatToSource(rabbit.position.lon,rabbit.position.lat);
  assert.equal(site.terrain,"dry-woodland");
  assert.ok(outsideIntercityWildlifeExclusion(q.x,q.z,.2));
  assert.equal(rabbit.position.elevation,site.elevation);
  assert.ok([...rabbitTerritoriesNear(wood)].length<=9);
});
