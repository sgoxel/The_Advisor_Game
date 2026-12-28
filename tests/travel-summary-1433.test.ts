import assert from "node:assert/strict";
import test from "node:test";
import { places, roads, villages } from "../src/geography.ts";
import "../src/transport-network.ts";
import { updateTravelSummary } from "../src/travel-summary.ts";
import { distanceLabel } from "../src/navigation.ts";
import { fantasyDurationLabel, realDurationLabel, travelMetrics } from "../src/travel.ts";

const selected = villages.find(v => v.id === '0/0/0/0')!;
const missing = villages.find(v => v.id === '0/0/1/0')!;
const firstRoad = (id: string) => roads.find(r => r.from === id || r.to === id)!;
const endpoint = (id: string, road: ReturnType<typeof firstRoad>) => road.from === id ? road.to : road.from;
const output = () => ({dataset: {unrelated: 'preserve'} as DOMStringMap, textContent: ''});
const metrics = (road: ReturnType<typeof firstRoad>) => ({
  unrelated: 'preserve', distanceM: String(road.surfaceLengthM),
  fantasySeconds: String(road.fantasyWalkSeconds), realSeconds: String(road.realWalkSeconds),
  openGroundFantasySeconds: String(travelMetrics(road.surfaceLengthM, 'open-ground').fantasySeconds),
  difficultTerrainFantasySeconds: String(travelMetrics(road.surfaceLengthM, 'difficult-terrain').fantasySeconds),
});

test('native Falconcross Ashford first segment ends at a real junction absent from villages and places; old lookup throws', () => {
  assert.equal(missing.name, 'Ashford');
  const road = firstRoad(missing.id), id = endpoint(missing.id, road);
  assert.equal(id, 'J/LOCAL/0/0/1/2/0');
  assert.ok(!places.some(p => p.id === id));
  assert.throws(() => villages.find(p => p.id === id)!.name, TypeError);
  const summary = output();
  updateTravelSummary(summary, selected, roads, villages);
  assert.deepEqual(summary.dataset, metrics(firstRoad(selected.id)));
  assert.doesNotThrow(() => updateTravelSummary(summary, missing, roads, villages));
  assert.match(summary.textContent, /^Ashford has no named village/);
  assert.deepEqual(summary.dataset, {unrelated:'preserve'});
});

test('valid canonical village route preserves the exact prior names, text and metrics in both endpoint directions', () => {
  const road = firstRoad(selected.id), neighbor = villages.find(v => v.id === endpoint(selected.id, road))!;
  assert.equal(neighbor.name, 'Alderfold');
  const summary = output();
  for(const origin of [selected, neighbor]) {
    updateTravelSummary(summary, origin, [road], villages);
    const dest=origin===selected?neighbor:selected;
    assert.equal(summary.textContent, `${origin.name} \u2192 ${dest.name}: ${distanceLabel(road.surfaceLengthM)} \u00b7 ${fantasyDurationLabel(road.fantasyWalkSeconds)} on good road \u00b7 ${realDurationLabel(road.realWalkSeconds)} at 24\u00d7. Same distance: ${fantasyDurationLabel(travelMetrics(road.surfaceLengthM,'open-ground').fantasySeconds)} across open ground (3.0 km/fantasy h) \u00b7 ${fantasyDurationLabel(travelMetrics(road.surfaceLengthM,'difficult-terrain').fantasySeconds)} on difficult terrain (1.8 km/fantasy h).`);
    assert.deepEqual(summary.dataset, metrics(road));
  }
});

test('changing or clearing selection, missing roads and unavailable endpoint registry all clear prior metrics and recover', () => {
  const summary=output(), road=firstRoad(selected.id);
  for(const [origin, edges, registry] of [[undefined,roads,villages], [selected,[],villages], [selected,roads,[selected]]] as const) {
    updateTravelSummary(summary, selected, roads, villages);
    assert.deepEqual(summary.dataset,metrics(road));
    updateTravelSummary(summary,origin,edges,registry);
    assert.deepEqual(summary.dataset,{unrelated:'preserve'});
    assert.doesNotMatch(summary.textContent,/Alderfold| at 24/);
  }
  updateTravelSummary(summary,selected,roads,villages);
  assert.deepEqual(summary.dataset,metrics(road));
});


test('all current canonical villages refresh safely, regardless of physical endpoint kind', () => {
  const summary=output();
  let named=0, unnamed=0;
  for (const origin of villages) {
    const road=firstRoad(origin.id), neighbor=road && villages.find(v => v.id===endpoint(origin.id,road));
    assert.doesNotThrow(() => updateTravelSummary(summary,origin,roads,villages));
    if (neighbor) {
      named++;
      assert.deepEqual(summary.dataset,metrics(road));
      assert.ok(summary.textContent.startsWith(`${origin.name} \u2192 ${neighbor.name}:`));
    } else {
      unnamed++;
      assert.deepEqual(summary.dataset,{unrelated:'preserve'});
      assert.ok(summary.textContent.startsWith(origin.name));
      assert.match(summary.textContent,/no .*time is invented/);
    }
  }
  assert.ok(named>0 && unnamed>0);
});
