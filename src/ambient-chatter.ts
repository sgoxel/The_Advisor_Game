/**
 * Ambient resident chatter (presentation only).
 *
 * The Simulation never needs to know about these lines: they are chosen from
 * the pair of already-rendered resident codes and the fantasy tick, so the
 * same seed and the same moment always produce the same exchange. Nothing here
 * moves, selects or re-labels a resident, and an exchange never becomes a
 * command or an Advisor fact.
 */

import type { ActivityKind } from "./routines.ts";
import {Conversation,type AmbientEncounterPlan} from "./advisor-dialogue.ts";
import type {EncounterParticipant,EncounterProvider} from "./dialogue-topics.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,lonLatToSource,type CanonicalPosition} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import type {AmbientSpeechLine} from "./ambient-local-speech.ts";

export type ChatterActor = {
  readonly code: string;
  readonly name: string;
  readonly role: string;
  /** Canonical render coordinates (metres from the focus), for closeness. */
  readonly x: number;
  readonly z: number;
  readonly y?: number;
  /** Current screen position of the painted feet, in CSS pixels. */
  readonly screenX: number;
  readonly screenY: number;
  /** Lazy, per-scan check for an actual drawable and unobscured resident. */
  readonly visible?: () => boolean;
  /** Resolve simulation facts only for the pair that will actually speak. */
  readonly context?: () => ChatterContext | undefined;
  /** Full current canonical facts from the existing renderer/Simulation host.
   * Optional while old presentation-only callers continue unchanged. */
  readonly encounterParticipant?:()=>EncounterParticipant|undefined;
};

export type ChatterLine = {
  readonly speaker: string;
  readonly speakerCode: string;
  readonly text: string;
};

/** Hash a string and an integer into a stable 32-bit value (FNV-1a). */
export function chatterHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

// Each entry keeps the question and answer together. Missing context does not
// authorize anecdotes about actual rain, deliveries, work, people or places.
type Exchange = readonly [opening: string, reply: string];
const NEUTRAL: readonly Exchange[] = [
  ["Do you prefer a long walk or a short one?", "A short one when I have somewhere to be."],
  ["Would you take the shade or the sun?", "I'd start in the shade and see how I felt."],
  ["What makes a good travelling companion?", "Someone who can be quiet without it feeling strange."],
  ["Would you mend an old coat or start a new one?", "I'd mend it first. A familiar coat sits well."],
  ["Do you like a story with a happy ending?", "Only if the ending feels earned."],
  ["Would you rather carry one heavy bag or two light ones?", "Two light ones. I like to keep my balance."],
  ["Do you ever take the long way just for a change?", "Sometimes. A different walk can clear your head."],
  ["How do you remember a tune?", "I hum the first few notes until the rest come back."],
  ["What would you put in a simple supper?", "Bread and something warm would do for me."],
  ["Do you keep things you might use one day?", "Only if I know where to find them again."],
  ["Is it better to start early or stay until it's done?", "Start early, if you want time to put mistakes right."],
  ["Would you buy plain cloth or something with a pattern?", "Plain cloth goes with more things."],
  ["Can you think better alone or with company?", "Alone at first. Then I like to hear another view."],
  ["How do you break in new boots?", "One short walk at a time."],
  ["Do you prefer songs or stories?", "Songs when there's work to do. Stories when I can sit."],
  ["What makes a bench worth keeping?", "One that doesn't rock when a neighbour sits down."],
  ["Do you save the nicest bowl for company?", "No. A bowl ought to earn its place every day."],
  ["Would you write down a promise or trust your memory?", "I'd write it. Then both of us can get on with the day."],
  ["What do you do with the last bit of candle?", "Save it for the next candle that won't light."],
  ["Would you give a child a riddle or a story?", "A riddle. Then they can tell it to someone else."],
  ["What makes a good gift when you have little to spare?", "Something useful that tells them you noticed."],
  ["Would you keep a chipped cup?", "If the handle's sound, it can hold pencils."],
  ["Is a doorway a good place for a long talk?", "Not if the next person has an armful of wood."],
  ["What's worth bringing back from a journey?", "A small thing that won't spend the rest of its life in a drawer."],
];

const GUARD: readonly Exchange[] = [
  ["What makes a good watch?", "Someone who pays attention even when it's quiet."],
  ["What makes a handover useful?", "A short account of what's changed since the last watch."],
];
const TRADES: Readonly<Partial<Record<string, readonly Exchange[]>>> = {
  guard: GUARD,
  "guard-officer": GUARD,
  merchant: [["What do you look for when you judge cloth?", "I check the weave first. Colour can wait."],
    ["How do you remember which goods still need prices?", "I leave those bundles apart until the tally is done."]],
  trader: [["What holds up best on a long trading journey?", "Goods you can pack tightly without crushing them."],
    ["What makes a useful travelling ledger?", "A page with room to note what you actually received."]],
  innkeeper: [["What makes a traveller feel welcome?", "A place to sit before they have to explain themselves."],
    ["Where would you seat someone with muddy boots?", "By the door, with room to set their bag down."]],
  clergy: [["What helps people listen to each other?", "Give them room to finish, even if you disagree."],
    ["How do you make room for someone who's shy?", "Ask them in, then give them time to answer."]],
  farmer: [["Which matters more when you sow: the seed or the soil?", "Good seed can't do much in the wrong ground."],
    ["What do you look for before watering a bed?", "I check beneath the surface. The top can fool you."]],
  blacksmith: [["How do you tell if a tool is worth mending?", "Check the part that takes the strain before you decide."],
    ["What makes a tool rack useful?", "Knowing where the smallest tool goes in the dark."]],
  laborer: [["Why lift together instead of taking turns?", "Long loads are easier to balance with a hand at each end."],
    ["Where would you put a delivery until it can be sorted?", "Under cover, but not where it blocks the passage."]],
  artisan: [["How can you spot a clean joint?", "Look where the two pieces meet, not at the polish."],
    ["Why keep a little scrap from the job?", "You can try the finish on it without spoiling the work."]],
  butcher: [["Why sharpen a knife before you start?", "A sharp edge takes less force and gives you more control."],
    ["What do you wrap a small parcel in?", "Plain paper if it's going straight home. A sturdier wrap for the road."]],
};

export type ChatterContext = {
  readonly scene?: { readonly id: string; readonly settlement: string; readonly region: string; readonly kind: "city" | "village" };
  readonly second: number;
  readonly activity: ActivityKind;
  readonly travelling: boolean;
  readonly sociability: number;
  readonly mood: number;
};

type ChatterPerson = Pick<ChatterActor, "code" | "name" | "role" | "context" | "encounterParticipant">;
const DAYPARTS = {
  morning: [["What do you like best about an early start?", "Having time to get ready without rushing."],
    ["Do you open the shutters before breakfast?", "Only a little. I like the room to warm up slowly."],
    ["What's useful to have ready at first light?", "A small list. Otherwise I start three jobs and finish none."]],
  midday: [["Do you prefer a pause in the middle of the day?", "A short one. It gives the rest of the day a fresh start."],
    ["Where would you sit when the sun is high?", "Somewhere with a little air and a place to set a cup."]],
  evening: [["How do you like to wind down in the evening?", "A quiet walk, then somewhere to sit."],
    ["Do you put unfinished work away at dusk?", "I set out what I'll need first tomorrow."],
    ["Would you stay out to watch the last light?", "For a moment, if I had a place to lean."]],
  night: [["Do you mind walking after dark?", "Not if I know the way and can take my time."],
    ["What makes a lantern worth carrying at night?", "A steady light that doesn't make the ground look farther away."]],
} satisfies Record<string, readonly Exchange[]>;

function contextualExchange(speaker: ChatterPerson, other: ChatterPerson, seed: number): Exchange {
  const context = speaker.context?.(), listener = other.context?.();
  if (!context) return NEUTRAL[seed % NEUTRAL.length];
  const { scene, activity, travelling, second } = context,
    daypart = second < 6 * 3600 || second >= 21 * 3600 ? "night" :
      second < 11 * 3600 ? "morning" : second < 16 * 3600 ? "midday" : "evening",
    options: Exchange[] = [];
  if (travelling) {
    options.push(["Do you like to keep a steady pace on the way?", "Yes. A steady pace is easier to keep up than a hurry."]);
    options.push(["Do you look back before leaving a crossroads?", "Yes. The way home rarely looks the same from the other side."]);
    options.push(["Where would you stop if your pack began to chafe?", "Somewhere I could put it down without getting in the way."]);
  } else if (activity === "work" || activity === "guard") {
    const trade = Object.hasOwn(TRADES, speaker.role) ? TRADES[speaker.role] : undefined;
    if (trade) options.push(...trade);
    else options.push(
      ["What makes a day's work go well?", "Laying out what you need before you begin."],
      ["Do you put things away as you go?", "Only the tools I'm finished with. The rest stay in reach."],
    );
  } else if (activity === "stroll" || activity === "rest" || activity === "socialise") {
    options.push(["Do you like to slow down when there's time?", "Yes. I notice more when I don't have to hurry."]);
    options.push(["Is a quiet corner enough for a proper break?", "If I can sit without being in anyone's way, yes."]);
  } else if (activity === "errand") {
    options.push(["How do you keep track of several errands?", "I do the ones on the same road together."]);
    options.push(["What do you bring when you're not sure how much you'll buy?", "An empty bag that folds small enough to tuck under my arm."]);
  } else if (activity === "breakfast" || activity === "lunch" || activity === "dinner") {
    options.push(["Do you prefer a meal alone or with company?", "With company, if there's time to finish a conversation."]);
    options.push(["Would you save a piece of bread for later?", "Yes. The last piece goes well with whatever's left in the pot."]);
    options.push(["What makes a shared table easy to set?", "A dish everyone can reach without leaning across a neighbour."]);
  } else if (activity === "pray") {
    options.push(["Do you prefer a quiet place for prayer?", "Yes. It is easier to give it my attention there."]);
    options.push(["Would you speak or sit in silence in a place of prayer?", "I'd sit quietly until I had something worth saying."]);
  }
  // Mix local questions and the appropriate daypart into the rotation. Both
  // people must actually be in the same known place to mention it by name.
  if (scene && listener?.scene?.id === scene.id) {
    const where = scene.region ? `${scene.settlement}, here in ${scene.region}` : scene.settlement;
    options.push(scene.kind === "city"
      ? [`What do you like about city life in ${where}?`, "Having more than one way to spend a free afternoon."]
      : [`What do you like about village life in ${where}?`, "Having time to learn the faces you pass."]);
    if (scene.kind === "city") {
      options.push(
        [`Where would you stop during a walk through ${where}?`, "Somewhere I could watch people pass without standing in their way."],
        [`What helps you find your way through ${where}?`, "A familiar corner. The smaller streets make sense from there."],
      );
    } else {
      options.push(
        [`What makes a nice place to talk in ${where}?`, "A spot where both of you can linger without holding anyone up."],
        [`What would you show a visitor in ${where} first?`, "A place to sit. The rest is easier to explain once they're settled."],
      );
    }
  }
  if (Number.isFinite(second) && second >= 0 && second < 86400) options.push(...DAYPARTS[daypart]);
  const [opening, reply] = options.length ? options[seed % options.length] : NEUTRAL[seed % NEUTRAL.length];
  // Personality and mood are held apart: warmth is a habitual style; a low
  // mood can make the same resident curt without introducing a diagnosis or
  // changing the factual subject. The answer still belongs to the listener.
  const phrase = (isOpening: boolean, who: ChatterContext | undefined) => {
    if (!who) return "";
    if (who.mood < -.15) return isOpening ? "One thing. " : "";
    if (who.sociability >= .65) return isOpening ? (who.mood > .15 ? "Ah, good to see you! " : "Say, ") : "Well, ";
    return isOpening && who.mood > .15 ? "Tell me, " : "";
  };
  const line = (prefix: string, text: string) => prefix.endsWith(", ")
    ? prefix + (/^I(?:[\s’']|$)/.test(text) ? text : text[0].toLowerCase() + text.slice(1)) : prefix + text;
  return [line(phrase(true, context), opening), line(phrase(false, listener), reply)];
}

export type ChatterPlan = {
  /** Stable fantasy-time window this exchange belongs to. */
  readonly window: number;
  readonly line: ChatterLine;
  readonly reply: ChatterLine;
  readonly continuation?:Readonly<{line:ChatterLine;reply:ChatterLine}>;
  /** The exact authored first choice/next node, not a fresh random plan. */
  readonly encounter?:AmbientEncounterPlan;
};

/**
 * Deterministic exchange for a pair of resident codes in one time window.
 * `window` is a fantasy-tick bucket (about five real seconds at 24x).
 */
export function chatterPlanFor(
  first: ChatterPerson,
  second: ChatterPerson,
  tick: number,
  provider?:EncounterProvider,
): ChatterPlan {
  // Canonical pair order makes the exchange independent of who was listed first.
  const [one, two] = first.code <= second.code ? [first, second] : [second, first];
  const window = Math.floor(tick / 128),
    key = [one.code, two.code].sort().join("|");
  const seed = chatterHash(`${key}/${window}`),
    firstSpeaks = (seed >>> 24) % 2 === 0,
    speaker = firstSpeaks ? one : two,
    listener = firstSpeaks ? two : one;
  const a=provider&&speaker.encounterParticipant?.(),b=provider&&listener.encounterParticipant?.(),
    shared=provider&&a?.code===speaker.code&&b?.code===listener.code?Conversation.planAmbient(a,b,provider,seed):undefined;
  if(shared)return {window,encounter:shared,line:{speaker:speaker.name,speakerCode:speaker.code,text:shared.questionText},
    reply:{speaker:listener.name,speakerCode:listener.code,text:shared.answerText},
    ...(shared.continuation?{continuation:{line:{speaker:speaker.name,speakerCode:speaker.code,text:shared.continuation.questionText},
      reply:{speaker:listener.name,speakerCode:listener.code,text:shared.continuation.answerText}}}:{})};
  const [openerText, replyText] = contextualExchange(speaker, listener, seed);
  return {
    window,
    line: { speaker: speaker.name, speakerCode: speaker.code, text: openerText },
    reply: { speaker: listener.name, speakerCode: listener.code, text: replyText },
  };
}

export type AmbientChatterOptions = {
  readonly maxScreenGapPx?: number;
  readonly minScreenGapPx?: number;
  /** Sample after a DOM change so a slow frame cannot consume reading time. */
  readonly readClock?: () => number;
  /** Optional current shared line of sight; evaluated for chosen pair only. */
  readonly pairVisible?: (a: ChatterActor,b: ChatterActor)=>boolean;
  /** Same shared catalog provider the existing Conversation uses. */
  readonly encounterProvider?:EncounterProvider;
  readonly onContextualAdmitted?:(plan:AmbientEncounterPlan,speakerCode:string,listenerCode:string,tick:number)=>void;
  /** Optional actual FPS audience. This gates subtitle presentation only,
   * not the existing canonical NPC pair's conversation clock or identity.
   * Undefined from an installed reader means no current listener. */
  readonly listener?:()=>ChatterListener|undefined;
};

/** Separate player↔active speaker range, not the NPC↔NPC pair distance.
 * Host supplies actual grounded current FPS pose, converted to the SAME
 * presentation frame/metres as ChatterActor; no map-camera proxy. */
export type ChatterListener=Readonly<{x:number;y:number;z:number}>;
export const CHATTER_MAX_LISTENER_DISTANCE_M=5;
export const CHATTER_MAX_LISTENER_HEIGHT_DELTA_M=1.25;
export function projectChatterListener(frame:Pick<LocalRenderFrame,"sourceToRender">,player:CanonicalPosition):ChatterListener|undefined{
 if(![player.lon,player.lat,player.elevation].every(Number.isFinite)||Math.abs(player.lat)>Math.PI/2)return;
 try{const s=lonLatToSource(player.lon,player.lat),p=frame.sourceToRender(s.x,s.z,player.elevation);
  const listener={x:p.x*M,y:p.y*M,z:p.z*M};return Object.values(listener).every(Number.isFinite)?listener:undefined;
 }catch{return;}
}
export function chatterListenerNear(speaker:Pick<ChatterActor,"x"|"y"|"z">,listener:ChatterListener|undefined):boolean{
 if(!listener||speaker.y===undefined||![speaker.x,speaker.y,speaker.z,listener.x,listener.y,listener.z].every(Number.isFinite))return false;
 return Math.abs(speaker.y-listener.y)<=CHATTER_MAX_LISTENER_HEIGHT_DELTA_M&&
  Math.hypot(speaker.x-listener.x,speaker.y-listener.y,speaker.z-listener.z)<=CHATTER_MAX_LISTENER_DISTANCE_M;
}
export const CHATTER_MAX_PAIR_DISTANCE_M = 5;
/** Strict bound on fresh candidate-pair visibility/LOS checks in one scan. */
export const CHATTER_PAIR_SCAN_LIMIT = 4;
export const CHATTER_MAX_PAIR_HEIGHT_DELTA_M = 1.25;
/** Physical metres, not screen pixels or unscaled world render units. */
export function chatterPairNear(a:ChatterActor,b:ChatterActor):boolean {
  const ay=a.y??0,by=b.y??0;
  return a.code!==b.code&&[a.x,a.z,ay,b.x,b.z,by].every(Number.isFinite)&&
    Math.abs(ay-by)<=CHATTER_MAX_PAIR_HEIGHT_DELTA_M&&Math.hypot(a.x-b.x,ay-by,a.z-b.z)<=CHATTER_MAX_PAIR_DISTANCE_M;
}
/** The CSS tail is a ten-pixel rotated square. Keep its centre on the actual
 * head even when the bubble is constrained to either edge of the viewport. */
export function chatterAnchor(width:number,height:number,rootWidth:number,headX:number,headY:number){
 const x=Math.round(Math.min(Math.max(8,headX-14),Math.max(8,rootWidth-width-8)));
 const y=Math.round(Math.max(48,headY-height-12));
 return {x,y,tail:Math.round(headX-x-5)};
}
export const CHATTER_REPLY_BEAT_MS = 800;
export const CHATTER_QUIET_MS = 4400;
/** Total unseen time allowed for one unchanged pair, never per retry. */
export const CHATTER_SUSPEND_MAX_MS = 1200;
export function chatterReadMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3500, 1400 + words * 220);
}

type LiveBubble = {
  element: HTMLElement;
  who: HTMLElement;
  body: HTMLElement;
  actors: [string, string];
  plan: ChatterPlan;
  deadline: number;
  phase: "opening" | "beat" | "reply";
  turn:0|1;
  beatNext?:"opening"|"reply";
  suspended?: {since:number;remaining:number};
  suspendedMs:number;
  listenerDistanceM?:number;
  speech?:{turn:0|1;phase:"opening"|"reply";receipt:{key:string;window:number;speakerCode:string;text:string;audible:boolean;distanceM?:number}};
};

export type AmbientChatter = {
  /** Feed the currently rendered actors; safe to call every frame. */
  update(nowMs: number, tick: number, actors: readonly ChatterActor[]): void;
  /** Number of bubbles currently mounted (diagnostics/tests). */
  readonly mounted: number;
  /** Only these two actors need fresh per-frame admission/projection. */
  readonly activeCodes: readonly string[];
  /** On-demand read-only proof of the current presentation phase. */
  readonly presentation: Readonly<{phase:LiveBubble["phase"]|null;suspended:boolean;suspendedMs:number}>;
  /** Exact current line receipt, including an ineligible/suspended turn for audio deduplication. */
  readonly speechLine:AmbientSpeechLine|undefined;
  destroy(): void;
};

/**
 * Mount a chatter layer over the map. Bubbles follow the painted residents,
 * never replace their labels, and disappear as soon as either person leaves
 * the render query.
 */
export function createAmbientChatter(
  root: HTMLElement,
  options: AmbientChatterOptions = {},
): AmbientChatter {
  const maxGap = options.maxScreenGapPx ?? 220,
    minGap = options.minScreenGapPx ?? 34;
  let live: LiveBubble | undefined,
    lastAttemptWindow: number | undefined,
    nextAttemptAt = 0, retryWindow: number | undefined, retryIndex = 0;
  const byCode = new Map<string, ChatterActor>();
  const duplicateCodes = new Set<string>();
  const eligible=(a:ChatterActor,b:ChatterActor)=>{
    const gap=Math.hypot(a.screenX-b.screenX,a.screenY-b.screenY);
    return chatterPairNear(a,b)&&Number.isFinite(gap)&&gap>=minGap&&gap<=maxGap;
  };
  const afterPaintWork = (now: number) => options.readClock?.() ?? now;

  const mount = (pair: [ChatterActor, ChatterActor], tick: number, now: number) => {
    const plan = chatterPlanFor(pair[0], pair[1], tick,options.encounterProvider);
    const element = root.ownerDocument.createElement("div");
    element.className = "chat-bubble";
    element.dataset.bubbleKey = `${pair[0].code}|${pair[1].code}|${plan.window}`;
    const who = root.ownerDocument.createElement("span");
    const body = root.ownerDocument.createElement("span");
    who.className = "chat-who";
    element.dataset.speakerCode = plan.line.speakerCode;
    who.textContent = plan.line.speaker;
    body.textContent = plan.line.text;
    element.append(who, body);
    root.append(element);
    return { element, who, body, plan, actors: [pair[0].code, pair[1].code],
      phase: "opening", turn:0, deadline: now + chatterReadMs(plan.line.text), suspendedMs:0 } satisfies LiveBubble;
  };

  const currentPair=(bubble:LiveBubble):[ChatterActor,ChatterActor]|undefined=>{
    const a=byCode.get(bubble.actors[0]),b=byCode.get(bubble.actors[1]);
    return a&&b&&eligible(a,b)?[a,b]:undefined;
  };
  const visiblePair=(a:ChatterActor,b:ChatterActor,pairAlreadyChecked=false)=>
    a.visible?.()!==false&&b.visible?.()!==false&&(pairAlreadyChecked||options.pairVisible?.(a,b)!==false);
  const paint=(bubble:LiveBubble)=>{
    if(bubble.phase==="beat")return;
    const exchange=bubble.turn===1?bubble.plan.continuation!:bubble.plan;
    const speech=bubble.phase==="opening"?exchange.line:exchange.reply;
    const actor=byCode.get(speech.speakerCode)!;
    if(options.listener){
      let listener:ChatterListener|undefined;try{listener=options.listener();}catch{}
      bubble.element.hidden=!chatterListenerNear(actor,listener);
      bubble.listenerDistanceM=bubble.element.hidden?undefined:Math.hypot(actor.x-listener!.x,actor.y!-listener!.y,actor.z-listener!.z);
      if(bubble.element.hidden)return;
    }
    const {x,y,tail}=chatterAnchor(bubble.element.offsetWidth,bubble.element.offsetHeight,root.clientWidth,actor.screenX,actor.screenY);
    bubble.element.style.setProperty("--chat-tail-x", `${Math.round(tail)}px`);
    bubble.element.style.transform=`translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  };
  const cancel=(now:number)=>{live?.element.remove();live=undefined;nextAttemptAt=afterPaintWork(now)+CHATTER_QUIET_MS;};

  return {
    get mounted() { return live && !live.element.hidden ? 1 : 0; },
    get activeCodes() { return live?.actors??[]; },
    get presentation(){return {phase:live?.phase??null,suspended:live?.suspended!==undefined,suspendedMs:live?.suspendedMs??0};},
    get speechLine(){
      if(!live||live.phase==="beat")return;
      // Stable actual plan window, pair and turn/phase; never use the current
      // wall/tick bucket or reconstruct text from the DOM.
      if(!live.speech||live.speech.turn!==live.turn||live.speech.phase!==live.phase){
        const exchange=live.turn===1?live.plan.continuation!:live.plan;
        const speech=live.phase==="opening"?exchange.line:exchange.reply;
        live.speech={turn:live.turn,phase:live.phase,receipt:{key:live.element.dataset.bubbleKey+":"+live.turn+":"+live.phase,
          window:live.plan.window,speakerCode:speech.speakerCode,text:speech.text,audible:false}};
      }
      const receipt=live.speech.receipt;
      receipt.audible=!!options.listener&&!live.suspended&&!live.element.hidden&&live.listenerDistanceM!==undefined;
      receipt.distanceM=receipt.audible?live.listenerDistanceM:undefined;
      return receipt;
    },
    update(now, tick, actors) {
      byCode.clear();duplicateCodes.clear();
      for (const actor of actors) {
        if(byCode.has(actor.code)){duplicateCodes.add(actor.code);continue;}
        byCode.set(actor.code,actor);
      }
      for(const code of duplicateCodes)byCode.delete(code);
      if(live){
        // Missing, recycled, separated or offscreen actors are hard loss.
        // Never retain a bubble or substitute a partner in those cases.
        const pair=currentPair(live);
        if(!pair){cancel(now);return;}
        const clear=visiblePair(...pair),time=afterPaintWork(now);
        if(live.suspended){
          const paused=Math.max(0,time-live.suspended.since);
          if(live.suspendedMs+paused>=CHATTER_SUSPEND_MAX_MS){cancel(now);return;}
          if(!clear)return;
          // Only this same present pair may continue. Time spent invisible
          // never counts toward either line's reading time or the reply beat.
          live.suspendedMs+=paused;live.deadline=time+live.suspended.remaining;live.suspended=undefined;
          live.element.hidden=live.phase==="beat";paint(live);return;
        }
        if(!clear){
          if(live.suspendedMs>=CHATTER_SUSPEND_MAX_MS){cancel(now);return;}
          live.suspended={since:time,remaining:Math.max(0,live.deadline-time)};
          live.element.hidden=true;return;
        }
        if(live.phase==="reply"&&now>=live.deadline){
          if(live.turn===0&&live.plan.continuation&&live.plan.encounter){
            // Resolve ONLY the exact previously spoken choice's authored
            // edge against the same current actual pair. Do not choose a new
            // random opening or substitute a different listener.
            const owner=pair.find(a=>a.code===live!.plan.line.speakerCode)?.encounterParticipant?.(),
              listener=pair.find(a=>a.code===live!.plan.reply.speakerCode)?.encounterParticipant?.();
            const seed=chatterHash([pair[0].code,pair[1].code].sort().join("|")+"/"+live.plan.window),
              checked=owner?.code===live.plan.line.speakerCode&&listener?.code===live.plan.reply.speakerCode&&options.encounterProvider?
                Conversation.continueAmbient(live.plan.encounter,owner,listener,options.encounterProvider,seed):undefined;
            if(!checked){cancel(now);return;}
            live.plan={...live.plan,continuation:{line:{...live.plan.continuation.line,text:checked.questionText},
              reply:{...live.plan.continuation.reply,text:checked.answerText}}};
            live.turn=1;live.phase="beat";live.beatNext="opening";live.element.hidden=true;live.deadline=afterPaintWork(now)+CHATTER_REPLY_BEAT_MS;return;
          }
          cancel(now);return;
        }
        paint(live);
        if(now>=live.deadline){
          if(live.phase==="opening"){
            live.phase="beat";live.beatNext="reply";live.element.hidden=true;live.deadline=afterPaintWork(now)+CHATTER_REPLY_BEAT_MS;
          }else{
            live.phase=live.beatNext??"reply";const exchange=live.turn===1?live.plan.continuation!:live.plan,
              line=live.phase==="opening"?exchange.line:exchange.reply;
            live.who.textContent=line.speaker;live.body.textContent=line.text;
            live.element.dataset.speakerCode=line.speakerCode;live.element.hidden=false;
            paint(live);live.deadline=afterPaintWork(now)+chatterReadMs(line.text);
          }
        }
        return;
      }
      const window = Math.floor(tick / 128);
      if (now < nextAttemptAt || window === lastAttemptWindow || actors.length < 2) return;

      // Keep the original deterministic hash order, but don't let one blocked
      // pair starve all others. Rank only physically/screen-near pairs; check
      // current drawable heads and shared body/native LOS for at most four per
      // scan. If that batch is blocked, continue the same order on the next
      // throttled attempt. Never reuse a verdict from an earlier scene scan.
      type Candidate={pair:[ChatterActor,ChatterActor];score:number;order:number};
      const ranked:Candidate[]=[];
      const sorted=[...byCode.values()].sort((a,b)=>a.code.localeCompare(b.code));
      for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++){
        const a=sorted[i],b=sorted[j];if(!eligible(a,b))continue;
        ranked.push({pair:[a,b],score:chatterHash(`${a.code}|${b.code}|${window}`),order:ranked.length});
      }
      ranked.sort((a,b)=>a.score-b.score||a.order-b.order);
      if(retryWindow!==window){retryWindow=window;retryIndex=0;}
      const start=ranked.length?retryIndex%ranked.length:0;
      let best:Candidate|undefined,examined=0;
      while(examined<Math.min(CHATTER_PAIR_SCAN_LIMIT,ranked.length)){
        const candidate=ranked[(start+examined++)%ranked.length], [a,b]=candidate.pair;
        if(a.visible?.()===false||b.visible?.()===false||options.pairVisible?.(a,b)===false)continue;
        best=candidate;break;
      }
      retryIndex=ranked.length?(start+examined)%ranked.length:0;
      if(!best){nextAttemptAt=afterPaintWork(now)+800;return;}
      lastAttemptWindow=window;retryIndex=0;
      live=mount(best.pair,tick,now);
      // Same synchronous scan already checked this pair's obstruction; still
      // recheck current anchors/actor visibility after mounting the element.
      const mountedPair=currentPair(live);
      if(!mountedPair||!visiblePair(...mountedPair,true)){cancel(now);return;}
      paint(live);live.deadline = afterPaintWork(now) + chatterReadMs(live.plan.line.text);
      if(!live.element.hidden&&live.plan.encounter?.question.contextualEvent)options.onContextualAdmitted?.(live.plan.encounter,live.plan.line.speakerCode,live.plan.reply.speakerCode,tick);
    },
    destroy() {
      live?.element.remove();
      live = undefined;
      root.replaceChildren();
    },
  };
}

