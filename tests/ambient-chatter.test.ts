import test from "node:test";
import assert from "node:assert/strict";
import { chatterHash, chatterLinesFor, chatterPlanFor, createAmbientChatter, chatterReadMs, CHATTER_REPLY_BEAT_MS, CHATTER_QUIET_MS } from "../src/ambient-chatter.ts";

const a = { code: "B/RESIDENT/1", name: "Mira", role: "baker" };
const b = { code: "B/RESIDENT/2", name: "Oda", role: "guard" };

test("an exchange is deterministic for the same pair and fantasy window", () => {
  const first = chatterPlanFor(a, b, 1000), second = chatterPlanFor(a, b, 1000);
  assert.deepEqual(first, second);
  assert.equal(first.window, second.window);
  assert.ok(first.line.text.length > 10 && first.reply.text.length > 10);
  assert.notEqual(first.line.speaker, first.reply.speaker);
  assert.ok([a.name, b.name].includes(first.line.speaker));
  // Swapping who is nearer must not change the words (the pair is unordered).
  const swapped = chatterPlanFor(b, a, 1000);
  assert.deepEqual(swapped, first);
});

test("different windows and different pairs yield a varied, bounded rotation", () => {
  const lines = new Set<string>();
  for (let tick = 0; tick < 128 * 40; tick += 128) lines.add(chatterPlanFor(a, b, tick).line.text);
  assert.ok(lines.size >= 8, `only ${lines.size} distinct openers over 40 windows`);
  const other = chatterPlanFor(a, { code: "B/RESIDENT/3", name: "Rulf", role: "farmer" }, 1000);
  assert.notEqual(other.line.text, chatterPlanFor(a, b, 1000).line.text);
});

test("hash and role pools stay stable, and unknown roles fall back safely", () => {
  assert.equal(chatterHash("B/RESIDENT/1"), chatterHash("B/RESIDENT/1"));
  assert.notEqual(chatterHash("a"), chatterHash("b"));
  assert.ok(chatterLinesFor("guard").length > 0);
  assert.deepEqual(chatterLinesFor("wizard"), []);
  // A missing role pool never throws and still returns a usable exchange.
  const plan = chatterPlanFor({ ...a, role: "wizard" }, { ...b, role: "wizard" }, 500);
  assert.ok(plan.line.text.length > 0 && plan.reply.text.length > 0);
});

test("a trade line is only ever spoken by the person who owns that trade", () => {
  const merchant = { code: "B/RESIDENT/1", name: "Mira", role: "merchant" };
  const guard = { code: "B/RESIDENT/2", name: "Oda", role: "guard" };
  for (let tick = 0; tick < 128 * 300; tick += 128) {
    const plan = chatterPlanFor(merchant, guard, tick);
    const speakerRole = plan.line.speaker === merchant.name ? merchant.role : guard.role;
    // Whatever the opener says must come from their own pool (or the shared,
    // role-free openers), never from the other person's trade.
    const otherRole = speakerRole === merchant.role ? guard.role : merchant.role;
    assert.ok(!chatterLinesFor(otherRole).includes(plan.line.text),
      `tick ${tick}: ${plan.line.speaker} said another trade's line`);
  }
});

test("the authored answer matches the opening, with an unambiguous speaker identifier", () => {
  const known = new Map([
    ["My roof still leaks where the storm took the tiles.", "I've a few spare tiles if they'll fit."],
    ["Is the smith taking new work? My plough needs a new shoe.", "Ask before noon. He was taking orders this morning."],
    ["Keep clear of the gate after dusk. It closes early.", "I'll be back through the gate before then."],
  ]);
  const seen = new Set<string>();
  for (let window = 0; window < 160; window++) {
    const plan = chatterPlanFor(a, { ...b, name: a.name }, 128 * window);
    assert.notEqual(plan.line.speakerCode, plan.reply.speakerCode);
    const expected = known.get(plan.line.text);
    if (expected) {
      assert.equal(plan.reply.text, expected);
      seen.add(plan.line.text);
    }
  }
  assert.equal(seen.size, known.size);
  assert.ok(chatterReadMs("Yes.") >= 3500);
  assert.ok(chatterReadMs("That is a longer sentence that a player should have a little more time to read before it disappears.") > 3500);
});

class FakeElement {
  children: FakeElement[] = [];
  ownerDocument = { createElement: () => new FakeElement() };
  dataset: Record<string, string> = {};
  style = { transform: "", setProperty() {} };
  clientWidth = 800;
  offsetWidth = 100;
  offsetHeight = 30;
  hidden = false;
  textContent = "";
  parent?: FakeElement;
  append(...children: FakeElement[]) {
    for (const child of children) { child.parent = this; this.children.push(child); }
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(el => el !== this); }
  replaceChildren() { this.children = []; }
}

test("one clearly anchored speaker at a time, with real reading time and quiet between exchanges", () => {
  const root = new FakeElement();
  const actor = (person: typeof a, screenX: number, visible = () => true) =>
    ({ ...person, screenX, screenY: 165, x: 0, z: 0, visible });
  let showB = true;
  const pair = [actor(a, 105), actor(b, 180, () => showB)];
  const chatter = createAmbientChatter(root as unknown as HTMLElement);
  chatter.update(0, 0, pair);
  const bubble = root.children[0], opening = bubble.children[1].textContent;
  const first = bubble.dataset.speakerCode, openingPosition = bubble.style.transform;
  chatter.update(chatterReadMs(opening) - 1, 20000, pair);
  assert.equal(chatter.mounted, 1);
  assert.equal(bubble.children[1].textContent, opening);
  const beatStart = chatterReadMs(opening) + 1000; // late frame
  chatter.update(beatStart, 50000, pair);
  assert.equal(chatter.mounted, 0);
  chatter.update(beatStart + CHATTER_REPLY_BEAT_MS - 1, 60000, pair);
  assert.equal(chatter.mounted, 0);
  const replyStart = beatStart + CHATTER_REPLY_BEAT_MS;
  chatter.update(replyStart, 70000, pair);
  assert.equal(chatter.mounted, 1);
  assert.notEqual(bubble.dataset.speakerCode, first);
  assert.notEqual(bubble.style.transform, openingPosition);
  assert.equal(root.children.length, 1);
  const replyEnd = replyStart + chatterReadMs(bubble.children[1].textContent);
  chatter.update(replyEnd, 80000, pair);
  assert.equal(root.children.length, 0);
  chatter.update(replyEnd + CHATTER_QUIET_MS - 1, 90000, pair);
  assert.equal(root.children.length, 0);
  chatter.update(replyEnd + CHATTER_QUIET_MS, 91000, pair);
  assert.equal(root.children.length, 1);
  showB = false;
  chatter.update(replyEnd + CHATTER_QUIET_MS + 1, 92000, pair);
  assert.equal(root.children.length, 0);
  chatter.update(replyEnd + 2 * CHATTER_QUIET_MS + 2, 93000, pair);
  assert.equal(root.children.length, 0);
});

test("a slow visibility scan cannot eat the first line's reading time", () => {
  const root = new FakeElement();
  let wall = 0;
  const pair = [
    { ...a, screenX: 110, screenY: 180, x: 0, z: 0, visible: () => { wall = Math.max(wall, 1200); return true; } },
    { ...b, screenX: 175, screenY: 180, x: 0, z: 0 },
  ];
  const chatter = createAmbientChatter(root as unknown as HTMLElement, { readClock: () => wall });
  chatter.update(0, 0, pair);
  const deadline = 1200 + chatterReadMs(root.children[0].children[1].textContent);
  wall = deadline - 1;
  chatter.update(wall, 2000, pair);
  assert.equal(chatter.mounted, 1);
  wall = deadline;
  chatter.update(wall, 2400, pair);
  assert.equal(chatter.mounted, 0);
});
