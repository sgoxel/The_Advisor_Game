/**
 * Ambient resident chatter (presentation only).
 *
 * The Simulation never needs to know about these lines: they are chosen from
 * the pair of already-rendered resident codes and the fantasy tick, so the
 * same seed and the same moment always produce the same exchange. Nothing here
 * moves, selects or re-labels a resident, and an exchange never becomes a
 * command or an Advisor fact.
 */

export type ChatterActor = {
  readonly code: string;
  readonly name: string;
  readonly role: string;
  /** Canonical render coordinates (metres from the focus), for closeness. */
  readonly x: number;
  readonly z: number;
  /** Current screen position of the painted feet, in CSS pixels. */
  readonly screenX: number;
  readonly screenY: number;
  /** Lazy, per-scan check for an actual drawable and unobscured resident. */
  readonly visible?: () => boolean;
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

// Select a complete exchange, never a line and an unrelated reply.
type Exchange = readonly [opening: string, reply: string];
const EXCHANGES: readonly Exchange[] = [
  ["Anything worth hearing on the road?", "The stream is high. I'd take the bridge today."],
  ["The baker's ovens were smoking before dawn.", "Then there might still be a warm loaf if we get there soon."],
  ["Did the cart from the coast get through the gate yet?", "Yes, I saw it unload by the market."],
  ["Mind the puddles by the well. My boots are still drying.", "Thanks. I'll go around the other side."],
  ["They say the reeve wants the ditch cleared before harvest.", "It needs it. Last week's rain nearly flooded the path."],
  ["Have you seen the new banner over the keep?", "I did. You can see those colors from the road."],
  ["Quiet for a market day, isn't it?", "The carts are only just arriving. Give it an hour."],
  ["My roof still leaks where the storm took the tiles.", "I've a few spare tiles if they'll fit."],
  ["Is the smith taking new work? My plough needs a new shoe.", "Ask before noon. He was taking orders this morning."],
  ["The orchard apples are nearly ready. Smell that?", "Aye. We'll have to pick them before the birds do."],
  ["The deer are getting bold around the north field.", "I'll check the fence before evening."],
  ["That grey cat has made itself at home in the granary.", "Good. I've not seen a mouse there all week."],
  ["The miller says the wheel is turning more smoothly.", "He cleared the channel yesterday. That must have helped."],
  ["Any news of the traders from Greyfield?", "Not yet. The road is muddy after the rain."],
  ["They're laying new stones on the high street today.", "About time. My cart nearly lost a wheel there."],
];

const TRADE_EXCHANGES: Readonly<Partial<Record<string, readonly Exchange[]>>> = {
  guard: [
    ["Keep clear of the gate after dusk. It closes early.", "I'll be back through the gate before then."],
    ["All quiet at the watch so far.", "Good. I hope the rest of your watch is as peaceful."],
  ],
  merchant: [
    ["Good wool today, if you're looking.", "Is it thick enough for a winter cloak?"],
    ["I could part with a ribbon for a good story.", "Does a story about my last market day count?"],
  ],
  innkeeper: [
    ["There's stew on the fire and room by it.", "Save me a bowl. I'll come when I've finished here."],
  ],
  clergy: [
    ["I thought I'd ring the bell early for the gathering.", "That will give the people in the fields time to come."],
  ],
  farmer: [
    ["The soil is warm. Rain tonight would suit it.", "Especially the new seedlings. The topsoil's getting dry."],
    ["That fence won't mend itself, tempting as it is.", "I can hold the posts while you set them."],
  ],
  blacksmith: [
    ["Bring it back when it's cold and I'll look at it.", "All right, I'll let it cool before I bring it over."],
  ],
  laborer: [
    ["One more barrow and then I'm finding shade.", "I'll bring the water over when you're done."],
  ],
};

const tradeFor = (role: string) => Object.hasOwn(TRADE_EXCHANGES, role) ? TRADE_EXCHANGES[role] : undefined;

/** Opening lines available to this speaker's trade. */
export function chatterLinesFor(role: string): readonly string[] {
  return tradeFor(role)?.map(([line]) => line) ?? [];
}

export type ChatterPlan = {
  /** Stable fantasy-time window this exchange belongs to. */
  readonly window: number;
  readonly line: ChatterLine;
  readonly reply: ChatterLine;
};

/**
 * Deterministic exchange for a pair of resident codes in one time window.
 * `window` is a fantasy-tick bucket (about five real seconds at 24x).
 */
export function chatterPlanFor(
  first: Pick<ChatterActor, "code" | "name" | "role">,
  second: Pick<ChatterActor, "code" | "name" | "role">,
  tick: number,
): ChatterPlan {
  // Canonical pair order makes the exchange independent of who was listed first.
  const [one, two] = first.code <= second.code ? [first, second] : [second, first];
  const window = Math.floor(tick / 128),
    key = [one.code, two.code].sort().join("|");
  const seed = chatterHash(`${key}/${window}`),
    firstSpeaks = (seed >>> 24) % 2 === 0,
    speaker = firstSpeaks ? one : two,
    trade = tradeFor(speaker.role),
    pool = trade?.length && (seed >>> 20) % 3 === 0 ? trade : EXCHANGES,
    [openerText, replyText] = pool[seed % pool.length];
  return {
    window,
    line: { speaker: speaker.name, speakerCode: speaker.code, text: openerText },
    reply: { speaker: (firstSpeaks ? two : one).name, speakerCode: (firstSpeaks ? two : one).code, text: replyText },
  };
}

export type AmbientChatterOptions = {
  readonly maxScreenGapPx?: number;
  readonly minScreenGapPx?: number;
  /** Sample after a DOM change so a slow frame cannot consume reading time. */
  readonly readClock?: () => number;
};

export const CHATTER_REPLY_BEAT_MS = 800;
export const CHATTER_QUIET_MS = 4400;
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
};

export type AmbientChatter = {
  /** Feed the currently rendered actors; safe to call every frame. */
  update(nowMs: number, tick: number, actors: readonly ChatterActor[]): void;
  /** Number of bubbles currently mounted (diagnostics/tests). */
  readonly mounted: number;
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
    nextAttemptAt = 0;
  const byCode = new Map<string, ChatterActor>();
  const afterPaintWork = (now: number) => options.readClock?.() ?? now;

  const mount = (pair: [ChatterActor, ChatterActor], tick: number, now: number) => {
    const plan = chatterPlanFor(pair[0], pair[1], tick);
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
      phase: "opening", deadline: now + chatterReadMs(plan.line.text) } satisfies LiveBubble;
  };

  const place = (bubble: LiveBubble) => {
    const first = byCode.get(bubble.actors[0]),
      second = byCode.get(bubble.actors[1]);
    if (!first || !second || first.visible?.() === false || second.visible?.() === false) return false;
    if (bubble.phase === "beat") return true;
    const speech = bubble.phase === "opening" ? bubble.plan.line : bubble.plan.reply;
    const actor = byCode.get(speech.speakerCode)!;
    const x = Math.min(Math.max(8, actor.screenX - 14), Math.max(8, root.clientWidth - bubble.element.offsetWidth - 8));
    const y = Math.max(48, actor.screenY - bubble.element.offsetHeight - 12);
    const tail = Math.max(6, Math.min(bubble.element.offsetWidth - 16, actor.screenX - x - 5));
    bubble.element.style.setProperty("--chat-tail-x", `${Math.round(tail)}px`);
    bubble.element.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    return true;
  };

  return {
    get mounted() { return live && !live.element.hidden ? 1 : 0; },
    update(now, tick, actors) {
      byCode.clear();
      for (const actor of actors) byCode.set(actor.code, actor);
      if (live) {
        if (!place(live) || (live.phase === "reply" && now >= live.deadline)) {
          live.element.remove();
          live = undefined;
          nextAttemptAt = afterPaintWork(now) + CHATTER_QUIET_MS;
        } else if (now >= live.deadline) {
          // Transitions start from the current real instant. A late frame must
          // not skip the reading time of a reply that was not yet visible.
          if (live.phase === "opening") {
            live.phase = "beat";
            live.element.hidden = true;
            live.deadline = afterPaintWork(now) + CHATTER_REPLY_BEAT_MS;
          } else {
            live.phase = "reply";
            live.who.textContent = live.plan.reply.speaker;
            live.body.textContent = live.plan.reply.text;
            live.element.dataset.speakerCode = live.plan.reply.speakerCode;
            live.element.hidden = false;
            place(live);
            live.deadline = afterPaintWork(now) + chatterReadMs(live.plan.reply.text);
          }
        }
        return;
      }
      const window = Math.floor(tick / 128);
      if (now < nextAttemptAt || window === lastAttemptWindow || actors.length < 2) return;

      // Same selection and visibility policy: one deterministic pair from the
      // currently rendered actors. A finished or interrupted exchange never
      // resumes on a different pair.
      let best: { pair: [ChatterActor, ChatterActor]; score: number } | undefined;
      const sorted = [...actors].sort((a, b) => a.code.localeCompare(b.code));
      for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i], b = sorted[j],
          gap = Math.hypot(a.screenX - b.screenX, a.screenY - b.screenY);
        if (gap < minGap || gap > maxGap) continue;
        const score = chatterHash(`${a.code}|${b.code}|${window}`);
        if ((!best || score < best.score) && a.visible?.() !== false && b.visible?.() !== false) {
          best = { pair: [a, b], score };
        }
      }
      if (!best) { nextAttemptAt = afterPaintWork(now) + 800; return; }
      lastAttemptWindow = window;
      live = mount(best.pair, tick, now);
      place(live);
      live.deadline = afterPaintWork(now) + chatterReadMs(live.plan.line.text);
    },
    destroy() {
      live?.element.remove();
      live = undefined;
      root.replaceChildren();
    },
  };
}
