/** Preparation is a resource decision only. It does not grant access or open a door. */
export const INTERIOR_PREWARM_RADIUS_M = 5;
export interface InteriorPrewarmCandidate {
  readonly interiorId: string;
  readonly distanceSquaredM: number;
  readonly mayPrepare: boolean;
  readonly preparation: "missing" | "pending" | "ready" | "failed";
}

export function rectangularInteriorDistanceSquaredM(
  x:number,z:number,[halfWidth,halfDepth]:readonly [number,number],
  boundary:"exterior-wall"|"surface-entrance",
) {
  if (![x,z,halfWidth,halfDepth].every(Number.isFinite) || halfWidth<=0 || halfDepth<=0) return Infinity;
  const dx=Math.abs(x)-halfWidth, dz=Math.abs(z)-halfDepth;
  if (boundary==="exterior-wall" && dx<=0 && dz<=0) return Math.max(dx,dz)**2;
  return Math.max(dx,0)**2+Math.max(dz,0)**2;
}

/** Only already-nearby spatial candidates are allowed here; not a scan of world interiors. */
export function selectInteriorPrewarm<C extends InteriorPrewarmCandidate>(
  view:"ground-fps"|"map"|"globe"|"roof", active:boolean, candidates:readonly C[],
):C|undefined {
  if(view!=="ground-fps"||active) return;
  let nearest:C|undefined;
  for(const c of candidates) {
    const d=c.distanceSquaredM;
    if(!c.interiorId||!c.mayPrepare||!Number.isFinite(d)||d<0||d>=INTERIOR_PREWARM_RADIUS_M**2) continue;
    if(!nearest||d<nearest.distanceSquaredM||d===nearest.distanceSquaredM&&c.interiorId<nearest.interiorId) nearest=c;
  }
  return nearest?.preparation==="missing"?nearest:undefined;
}

type InteriorPrewarmView = Parameters<typeof selectInteriorPrewarm>[0];

export interface InteriorPrewarmSource {
  readonly interiorId: string;
  readonly recipeVersion: string;
  readonly distanceSquaredM: number;
  readonly mayPrepare: boolean;
}

interface InteriorPlanIdentity {
  readonly campaignSeed: string;
  readonly interiorId: string;
  readonly recipeVersion: string;
}

const interiorPlanKey = (identity: InteriorPlanIdentity) =>
  JSON.stringify([identity.campaignSeed, identity.interiorId, identity.recipeVersion]);

/** Stores CPU recipes only. Access, active geometry and collision have separate owners. */
export class InteriorPrewarmResidency<Plan> {
  private campaignSeed: string | undefined;
  private generation = 0;
  private pending = false;
  private ready: { readonly key: string; readonly plan: Plan } | undefined;
  private failedKey: string | undefined;
  private failureReason: string | undefined;

  setCampaign(campaignSeed: string) {
    if (campaignSeed === this.campaignSeed) return;
    this.campaignSeed = campaignSeed;
    this.generation++;
    this.ready = undefined;
    this.failedKey = undefined;this.failureReason=undefined;
    // A campaign switch invalidates the result, but not the global in-flight limit.
  }

  readyPlan(interiorId: string, recipeVersion: string): Plan | undefined {
    const ready = this.ready, campaignSeed = this.campaignSeed;
    if (ready && campaignSeed !== undefined && ready.key === interiorPlanKey({ campaignSeed, interiorId, recipeVersion })) {
      return ready.plan;
    }
  }

  /** A rejected deterministic plan must not remain visually "Preparing". */
  failedReason(interiorId:string,recipeVersion:string):string|undefined{
    const campaignSeed=this.campaignSeed;
    return campaignSeed&&this.failedKey===interiorPlanKey({campaignSeed,interiorId,recipeVersion})?this.failureReason:undefined;
  }

  request(
    view: InteriorPrewarmView,
    nearby: ReadonlyArray<InteriorPrewarmSource>,
    hasBudget: () => boolean,
    prepare: (identity: InteriorPlanIdentity) => Plan | Promise<Plan>,
  ): Promise<void> | undefined {
    const campaignSeed = this.campaignSeed;
    if (this.pending || !campaignSeed || view !== "ground-fps" || !nearby.length) return;

    const chosen = selectInteriorPrewarm(view, false, nearby
      .filter(source => source.recipeVersion.length > 0)
      .map(source => {
        const identity = { campaignSeed, interiorId: source.interiorId, recipeVersion: source.recipeVersion };
        const key = interiorPlanKey(identity);
        const preparation = key === this.ready?.key ? "ready" : key === this.failedKey ? "failed" : "missing";
        return { ...source, identity, key, preparation } as const;
      }));
    if (!chosen || !hasBudget()) return;

    const generation = this.generation;
    const done = Promise.resolve().then(async () => {
      if (generation !== this.generation) return;
      try {
        const plan = await prepare(chosen.identity);
        if (generation === this.generation) {
          this.ready = { key: chosen.key, plan };
          this.failedKey = undefined;this.failureReason=undefined;
        }
      } catch (error) {
        if (generation === this.generation){this.failedKey=chosen.key;this.failureReason=error instanceof Error?error.message:"Interior plan rejected";}
      }
    }).finally(() => {
      this.pending = false;
    });
    this.pending = true;
    return done;
  }
}
