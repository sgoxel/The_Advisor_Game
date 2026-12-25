import test from "node:test";
import assert from "node:assert/strict";
import { chatterHash, type ChatterContext, chatterPlanFor, createAmbientChatter, chatterReadMs, CHATTER_REPLY_BEAT_MS, CHATTER_QUIET_MS, chatterPairNear, chatterAnchor, CHATTER_PAIR_SCAN_LIMIT, CHATTER_SUSPEND_MAX_MS } from "../src/ambient-chatter.ts";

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

const work: ChatterContext = { second: 10 * 3600, activity: "work", travelling: false, sociability: .30, mood: 0 };
const here = { id: "place-a", settlement: "Alderwick", region: "Kerran", kind: "city" } as const;
const contexts = (ctx: ChatterContext, role = "guard", listener = ctx, when?: number) => {
  const attach = (p: typeof a, c: ChatterContext, role: string) => ({ ...p, role, context: () => c });
  return chatterPlanFor(attach(a, ctx, role), attach(b, listener, role), when ?? 0);
};
const openerAt = (ctx: ChatterContext, text: RegExp, role = "guard", listener = ctx) => {
  for (let t = 0; t < 128 * 120; t += 128) if (text.test(contexts(ctx, role, listener, t).line.text)) return t;
  throw new Error(`Missing exchange: ${text}`);
};

test("local subjects mention only the shared canonical settlement and region", () => {
  const local = { ...work, scene: here };
  const tick = openerAt(local, /city life in Alderwick, here in Kerran/);
  assert.match(contexts(local, "guard", local, tick).reply.text, /afternoon/);
  const away = { ...local, scene: { ...here, id: "place-b", settlement: "Rivermill", region: "Eastland", kind: "village" as const } };
  const villageTick = openerAt(away, /village life in Rivermill, here in Eastland/);
  assert.match(contexts(away, "guard", away, villageTick).reply.text, /learn the faces/);
  for (let t = 0; t < 128 * 60; t += 128) {
    const plan = contexts(local, "guard", away, t);
    assert.doesNotMatch(plan.line.text + plan.reply.text, /Alderwick|Kerran|Rivermill|Eastland/);
  }
});

test("role and actual activity determine which complete trade pair is eligible", () => {
  const tick = openerAt(work, /good watch/);
  assert.match(contexts(work, "guard", work, tick).reply.text, /pays attention/);
  const farmerTick = openerAt(work, /seed or the soil/, "farmer");
  assert.match(contexts(work, "farmer", work, farmerTick).reply.text, /wrong ground/);
  const atRest = { ...work, activity: "rest" as const };
  assert.match(contexts(atRest, "guard", atRest, openerAt(atRest, /slow down/)).reply.text, /notice more/);
  const enRoute = { ...work, travelling: true };
  assert.match(contexts(enRoute, "guard", enRoute, openerAt(enRoute, /steady pace/)).reply.text, /keep up/);
});

test("local daypart changes the topical pair rather than inserting a false report", () => {
  const tick = openerAt(work, /early start/);
  assert.match(contexts(work, "guard", work, tick).reply.text, /without rushing/);
  const late = { ...work, second: 18 * 3600 };
  const lateTick = openerAt(late, /wind down in the evening/);
  assert.doesNotMatch(contexts(late, "guard", late, tick).line.text, /early start/);
  assert.match(contexts(late, "guard", late, lateTick).reply.text, /quiet walk/);
});

test("personality and mood change phrasing independently and keep the planned subject", () => {
  const tick = openerAt(work, /good watch/);
  const sociable = { ...work, sociability: .85 }, bright = { ...sociable, mood: .4 }, curt = { ...sociable, mood: -.4 };
  const base = contexts(work, "guard", work, tick);
  assert.match(contexts(sociable, "guard", work, tick).line.text, /^Say, what makes a good watch/);
  assert.match(contexts(bright, "guard", work, tick).line.text, /^Ah, good to see you! What makes a good watch/);
  assert.match(contexts(curt, "guard", work, tick).line.text, /^One thing[.] What makes a good watch/);
  for (const who of [work, sociable, bright, curt]) assert.equal(contexts(who, "guard", work, tick).reply.text, base.reply.text);
  assert.match(contexts(work, "guard", sociable, tick).reply.text, /^Well, someone who pays attention/);
});

test("missing facts use neutral complete exchanges with distinct speaker identifiers", () => {
  const known = new Map([
    ["Do you like a story with a happy ending?", "Only if the ending feels earned."],
    ["How do you remember a tune?", "I hum the first few notes until the rest come back."],
    ["How do you break in new boots?", "One short walk at a time."],
  ]);
  const seen = new Set<string>();
  assert.notEqual(chatterHash(a.code), chatterHash(b.code));
  for (let t = 0; t < 128 * 160; t += 128) {
    const plan = chatterPlanFor(a, { ...b, name: a.name }, t);
    assert.notEqual(plan.line.speakerCode, plan.reply.speakerCode);
    assert.doesNotMatch(plan.line.text + plan.reply.text, /Greyfield|Alderwick|gate|rain|market|today/);
    const reply = known.get(plan.line.text);
    if (reply) { assert.equal(plan.reply.text, reply); seen.add(plan.line.text); }
  }
  assert.equal(seen.size, known.size);
  assert.ok(chatterReadMs("Yes.") >= 3500);
  assert.ok(chatterReadMs("That is a longer sentence that a player should have a little more time to read before it disappears.") > 3500);
});

test("at least 74 distinct complete exchanges are reachable without tone or place inflation", () => {
  const pairs = new Set<string>();
  const scan = (planAt: (t: number) => ReturnType<typeof chatterPlanFor>) => {
    for (let window = 0; window < 480; window++) {
      const plan = planAt(window * 128);
      assert.ok(plan.line.text && plan.reply.text);
      assert.notEqual(plan.line.speakerCode, plan.reply.speakerCode);
      pairs.add(JSON.stringify([plan.line.text, plan.reply.text]));
    }
  };
  scan(t => chatterPlanFor(a, b, t));
  for (const role of ["guard", "guard-officer", "merchant", "trader", "innkeeper", "clergy", "farmer",
    "blacksmith", "laborer", "artisan", "butcher", "baker"]) {
    scan(t => contexts({ ...work, second: -1 }, role, undefined, t));
  }
  for (const activity of ["rest", "errand", "lunch", "pray"] as const) {
    scan(t => contexts({ ...work, activity, second: -1 }, "guard", undefined, t));
  }
  scan(t => contexts({ ...work, travelling: true, second: -1 }, "guard", undefined, t));
  for (const second of [8, 12, 18, 23].map(hour => hour * 3600)) {
    scan(t => contexts({ ...work, second }, "guard", undefined, t));
  }
  for (const kind of ["city", "village"] as const) {
    scan(t => contexts({ ...work, second: -1, scene: { ...here, kind } }, "guard", undefined, t));
  }
  assert.ok(pairs.size >= 74, `only ${pairs.size} distinct complete exchanges`);
  assert.ok(pairs.has(JSON.stringify(["What makes a handover useful?",
    "A short account of what's changed since the last watch."])));
  assert.ok(pairs.has(JSON.stringify(["Would you save a piece of bread for later?",
    "Yes. The last piece goes well with whatever's left in the pot."])));
});

class FakeElement {
  children: FakeElement[] = [];
  ownerDocument = { createElement: () => new FakeElement() };
  dataset: Record<string, string> = {};
  style = { transform: "", properties: new Map<string,string>(), setProperty(key:string,value:string){this.properties.set(key,value);} };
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
  let ctx = work;
  const pair = [actor(a, 105), actor(b, 180, () => showB)].map(person => ({ ...person, context: () => ctx }));
  const original = chatterPlanFor(pair[0], pair[1], 0);
  const chatter = createAmbientChatter(root as unknown as HTMLElement);
  chatter.update(0, 0, pair);
  const bubble = root.children[0], opening = bubble.children[1].textContent;
  const first = bubble.dataset.speakerCode, openingPosition = bubble.style.transform;
  ctx = { ...work, activity: "rest", second: 22 * 3600 };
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
  assert.equal(bubble.children[1].textContent, original.reply.text);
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
  assert.equal(chatter.mounted,0);
  chatter.update(replyEnd + CHATTER_QUIET_MS + 1 + CHATTER_SUSPEND_MAX_MS, 92500, pair);
  assert.equal(root.children.length,0);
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

test("projected neighbours must be distinct and physically within five metres on the same level",()=>{
 const actor={...a,x:0,y:10,z:0,screenX:120,screenY:165};
 const friend={...b,x:3,y:10,z:4,screenX:180,screenY:165};
 assert(chatterPairNear(actor,friend));
 for(const other of [{...friend,z:4.01},{...friend,x:0,z:0,y:11.26},{...friend,x:NaN},{...friend,code:actor.code}]){
  assert(!chatterPairNear(actor,other));
  const root=new FakeElement(),chatter=createAmbientChatter(root as unknown as HTMLElement);
  chatter.update(0,0,[actor,other]);assert.equal(chatter.mounted,0);
 }
});
test("active pair refresh rejects a recycled/removed or newly separated actor, including during beat",()=>{
 const p={...a,x:0,y:0,z:0,screenX:120,screenY:165,visible:()=>true};
 const q={...b,x:2,y:0,z:0,screenX:180,screenY:165,visible:()=>true};
 const removed=[p],recycled=[p,{...q,code:"new/resident"}],separated=[p,{...q,x:5.01}],overlap=[p,{...q,screenX:121}],duplicates=[p,q,{...q}];
 for(const changed of [removed,recycled,separated,overlap,duplicates]){
  for(const beat of [false,true]){
   const root=new FakeElement(),chatter=createAmbientChatter(root as unknown as HTMLElement);
   chatter.update(0,0,[p,q]);assert.equal(chatter.mounted,1);assert.deepEqual(chatter.activeCodes,[p.code,q.code]);
   const next=chatterReadMs(root.children[0].children[1].textContent);
   if(beat)chatter.update(next,1,[p,q]);
   chatter.update(beat?next+CHATTER_REPLY_BEAT_MS:1,128,changed);
   assert.equal(chatter.mounted,0);assert.deepEqual(chatter.activeCodes,[]);assert.equal(root.children.length,0);
  }
 }
});
test("persistent occlusion hides immediately, cancels at bounded deadline and retains quiet",()=>{
 let clear=true;const root=new FakeElement(),pair=[{...a,x:0,y:0,z:0,screenX:120,screenY:165},{...b,x:2,y:0,z:0,screenX:180,screenY:165}];
 const chatter=createAmbientChatter(root as unknown as HTMLElement,{pairVisible:()=>clear});
 chatter.update(0,0,pair);assert.equal(chatter.mounted,1);
 clear=false;chatter.update(12,1,pair);assert.equal(chatter.mounted,0);assert.deepEqual(chatter.activeCodes,[a.code,b.code]);
 chatter.update(12+CHATTER_SUSPEND_MAX_MS,128,pair);assert.equal(root.children.length,0);assert.deepEqual(chatter.activeCodes,[]);
 clear=true;const quiet=12+CHATTER_SUSPEND_MAX_MS+CHATTER_QUIET_MS;
 chatter.update(quiet-1,128,pair);assert.equal(chatter.mounted,0);
 chatter.update(quiet,128,pair);assert.equal(chatter.mounted,1);
});
test("current speaker anchor and tail track moving projected head and narrow mobile edge clamping",()=>{
 for(const x of [12,30,160,370,378]){const a=chatterAnchor(203,52,390,x,150);assert.equal(a.x+a.tail+5,x);assert(a.x>=8&&a.x+203<=382);}
 const root=new FakeElement();root.clientWidth=390;const p={...a,x:0,y:0,z:0,screenX:225,screenY:170},q={...b,x:2,y:0,z:0,screenX:378,screenY:165};
 const chatter=createAmbientChatter(root as unknown as HTMLElement);chatter.update(0,0,[p,q]);const el=root.children[0],opening=el.dataset.speakerCode;
 const moved=[{...p,screenX:200},{...q,screenX:365}],head=moved.find(v=>v.code===opening)!;
 chatter.update(1,1,moved);const anchor=chatterAnchor(el.offsetWidth,el.offsetHeight,root.clientWidth,head.screenX,head.screenY);
 assert.equal(el.style.transform,`translate3d(${anchor.x}px, ${anchor.y}px, 0)`);assert.equal(el.style.properties.get("--chat-tail-x"),`${anchor.tail}px`);
});

const rankFixture=()=>Array.from({length:5},(_,i)=>({code:`ACTUAL/RESIDENT/${i}`,name:`Resident ${i}`,role:"artisan",x:i*.6,y:0,z:0,screenX:120+i*40,screenY:165}));
function rankOrder(rows:ReturnType<typeof rankFixture>,tick=0){
 const ordered=[...rows].sort((a,b)=>a.code.localeCompare(b.code)),pairs:typeof rows[]=[];
 for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++)pairs.push([ordered[i],ordered[j]]);
 return pairs.sort((a,b)=>chatterHash(`${a[0].code}|${a[1].code}|${Math.floor(tick/128)}`)-chatterHash(`${b[0].code}|${b[1].code}|${Math.floor(tick/128)}`));
}
const pairKey=(pair:readonly {code:string}[])=>pair.map(x=>x.code).join("|");
test("blocked first-ranked native pair tries second clear pair in same scan and keeps that authored exchange",()=>{
 const rows=rankFixture(),ranked=rankOrder(rows),blocked=pairKey(ranked[0]),chosen=pairKey(ranked[1]),calls:string[]=[];
 const root=new FakeElement(),chatter=createAmbientChatter(root as unknown as HTMLElement,{pairVisible:(a,b)=>{const key=pairKey([a,b]);calls.push(key);return key!==blocked;}});
 chatter.update(0,0,rows);assert.deepEqual(calls,[blocked,chosen]);assert.equal(chatter.mounted,1);assert.equal(pairKey(chatter.activeCodes.map(code=>({code}))),chosen);
 const el=root.children[0],plan=chatterPlanFor(ranked[1][0],ranked[1][1],0),read=chatterReadMs(plan.line.text);
 assert.equal(el.children[1].textContent,plan.line.text);chatter.update(read,128,rows);assert.equal(chatter.mounted,0);
 chatter.update(read+CHATTER_REPLY_BEAT_MS,128,rows);assert.equal(chatter.mounted,1);assert.equal(el.children[1].textContent,plan.reply.text);assert.equal(el.dataset.speakerCode,plan.reply.speakerCode);
});
test("all-blocked selection stays silent, bounded retry advances across same ranked window",()=>{
 const rows=rankFixture(),ranked=rankOrder(rows),calls:string[]=[];const root=new FakeElement();
 const chatter=createAmbientChatter(root as unknown as HTMLElement,{pairVisible:(a,b)=>{calls.push(pairKey([a,b]));return false;}});
 chatter.update(0,0,rows);assert.equal(calls.length,CHATTER_PAIR_SCAN_LIMIT);assert.deepEqual(calls,ranked.slice(0,CHATTER_PAIR_SCAN_LIMIT).map(pairKey));assert.equal(chatter.mounted,0);
 chatter.update(799,0,rows);assert.equal(calls.length,CHATTER_PAIR_SCAN_LIMIT);
 chatter.update(800,0,rows);assert.deepEqual(calls,ranked.slice(0,CHATTER_PAIR_SCAN_LIMIT*2).map(pairKey));assert.equal(chatter.mounted,0);
 chatter.update(1600,0,rows);assert.equal(calls.length,CHATTER_PAIR_SCAN_LIMIT*3);assert.equal(chatter.mounted,0);
 assert.equal(new Set(calls).size,ranked.length);
});
test("brief same-pair occlusion preserves key, exact speaker, remaining reading and reply beat",()=>{
 let clear=true;const root=new FakeElement(),pair=[{...a,x:0,y:0,z:0,screenX:120,screenY:165},{...b,x:2,y:0,z:0,screenX:180,screenY:165}];
 const chatter=createAmbientChatter(root as unknown as HTMLElement,{pairVisible:()=>clear});
 chatter.update(0,0,pair);const el=root.children[0],key=el.dataset.bubbleKey,speaker=el.dataset.speakerCode,opening=el.children[1].textContent,read=chatterReadMs(opening),plan=chatterPlanFor(pair[0],pair[1],0);
 clear=false;chatter.update(1000,1,pair);assert.equal(chatter.mounted,0);assert.deepEqual(chatter.presentation,{phase:"opening",suspended:true,suspendedMs:0});assert.equal(el.hidden,true);assert.deepEqual(chatter.activeCodes,[a.code,b.code]);
 clear=true;chatter.update(1400,128,pair);assert.equal(chatter.mounted,1);assert.deepEqual(chatter.presentation,{phase:"opening",suspended:false,suspendedMs:400});assert.equal(el.dataset.bubbleKey,key);assert.equal(el.dataset.speakerCode,speaker);assert.equal(el.children[1].textContent,opening);
 chatter.update(read+399,128,pair);assert.equal(chatter.mounted,1);chatter.update(read+400,128,pair);assert.equal(chatter.mounted,0);
 clear=false;chatter.update(read+600,128,pair);clear=true;chatter.update(read+900,256,pair);assert.equal(chatter.mounted,0);
 chatter.update(read+1499,256,pair);assert.equal(chatter.mounted,0);chatter.update(read+1500,256,pair);assert.equal(chatter.mounted,1);assert.equal(el.dataset.bubbleKey,key);assert.equal(el.dataset.speakerCode,plan.reply.speakerCode);assert.equal(el.children[1].textContent,plan.reply.text);
});
test("cumulative suspension has one total bound; missing actor cancels even during hidden grace",()=>{
 let clear=true;const root=new FakeElement(),pair=[{...a,x:0,y:0,z:0,screenX:120,screenY:165},{...b,x:2,y:0,z:0,screenX:180,screenY:165}],chatter=createAmbientChatter(root as unknown as HTMLElement,{pairVisible:()=>clear});
 chatter.update(0,0,pair);clear=false;chatter.update(100,1,pair);clear=true;chatter.update(700,128,pair);assert.equal(chatter.mounted,1);
 clear=false;chatter.update(900,128,pair);assert.equal(chatter.mounted,0);chatter.update(1500,128,pair);assert.deepEqual(chatter.activeCodes,[]);assert.equal(root.children.length,0);
 clear=true;chatter.update(1500+CHATTER_QUIET_MS-1,256,pair);assert.equal(chatter.mounted,0);
 chatter.update(1500+CHATTER_QUIET_MS,256,pair);assert.equal(chatter.mounted,1);
 clear=false;chatter.update(1500+CHATTER_QUIET_MS+10,256,pair);assert.equal(chatter.mounted,0);
 chatter.update(1500+CHATTER_QUIET_MS+11,256,[pair[0]]);assert.deepEqual(chatter.activeCodes,[]);assert.equal(root.children.length,0);
});
