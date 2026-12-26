/** Original grey wolf in metres: +Z forward, +Y up, paws at y=0. */
import type { CanonicalPosition } from "./planet.ts";
import type { wildWolfPackAt } from "./wild-wolf-pack.ts";
import {wolfIdleFrame,wolfIdleAngles,wolfIdleVertex,type WildlifeIdleFrame} from "./wildlife-idle-pose.ts";

export type WolfTier = "hero" | "close";
export type WolfGazeBin = "n45" | "n30" | "n15" | "p15" | "p30" | "p45";
/** Signed clockwise heading delta from the actual animal, supplied by native attention. */
export type WolfGazeResolver = (code:string,position:CanonicalPosition,bearingRad:number)=>number|undefined;
export type WolfPose = "stand" | "watch" | "walk-a" | "walk-b" | "run-a" | "run-b" | "attack" | `${"stand"|"watch"}-idle-${WildlifeIdleFrame}` | `${"stand"|"watch"}-gaze-${WolfGazeBin}`;
type PatrolState = ReturnType<typeof wildWolfPackAt>[number];
export type WolfVisualState = Omit<PatrolState,"action"> & Readonly<{action:PatrolState["action"]|"pursue"|"recover"|"attack";walkDistanceM?:number;attackStartedTick?:number}>;
type V = readonly [number, number, number];
type RGB = readonly [number, number, number];
type Ring = readonly [z: number, y: number, width: number, height: number];
const saddle: RGB = [82, 83, 82], gray: RGB = [140, 132, 119], silver: RGB = [168, 162, 150],
  cream: RGB = [191, 181, 158], leg: RGB = [120, 105, 89], coal: RGB = [53, 51, 47],
  shadow: RGB = [102, 100, 94], iris: RGB = [190, 137, 61];

export function wolfPoseForState(state: Pick<WolfVisualState, "action" | "code" | "walkDistanceM">, tick: number,tier:WolfTier="close",headYawRad?:number): WolfPose {
  if (state.action === "attack") return "attack";
  if (state.action === "rest" || state.action === "watch") {
    const base=state.action==="rest"?"stand":"watch";
    // A valid centered target faces straight ahead; absent target retains idle.
    if(tier==="hero"&&headYawRad!==undefined&&Number.isFinite(headYawRad)){
      const step=Math.min(3,Math.round(Math.abs(headYawRad)/(Math.PI/12)));
      if(step===0)return base;
      const amount=step===1?"15":step===2?"30":"45";
      return `${base}-gaze-${headYawRad<0?"n":"p"}${amount}`;
    }
    // Existing close tier and all actual locomotion states are unchanged.
    const frame=tier==="hero"?wolfIdleFrame(state.code,tick):undefined;
    return frame===undefined?base:`${base}-idle-${frame}`;
  }
  const stridePhase=state.walkDistanceM===undefined?tick:Math.floor(state.walkDistanceM/.6);
  const phase = (stridePhase + state.code.charCodeAt(state.code.length - 1)) % 2 ? "a" : "b";
  return state.action === "pursue" ? `run-${phase}` : `walk-${phase}`;
}

export function wildWolfModel(tier: WolfTier, pose: WolfPose) {
  const high = tier === "hero", sides = high ? 10 : 6;
  const attack=pose==="attack", run = pose.startsWith("run")||attack, move = run || pose.startsWith("walk"), watch = pose.startsWith("watch");
  const middle = run ? -.027 : 0, hy = .651 + (watch ? .035 : attack ? -.112 : run ? -.080 : 0), hz = .298 + (attack ? .055 : run ? .039 : 0);
  const positions: number[] = [], colors: number[] = [], paws: V[] = [];
  const tri = (a: V, b: V, c: V, color: RGB) => {
    for (const p of [a, b, c]) { positions.push(...p); colors.push(...color, 255); }
  };
  const quad = (a: V, b: V, c: V, d: V, color: RGB) => { tri(a, b, c, color); tri(a, c, d, color); };
  function loft(rings: readonly Ring[], material: (band: number, y: number) => RGB, steps = sides, cx = 0) {
    const p = ([z, y, w, h]: Ring, i: number): V => {
      const a = 2 * Math.PI * (i % steps) / steps;
      return [cx + w * Math.cos(a), y + h * Math.sin(a), z];
    };
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < steps; i++)
      quad(p(rings[r], i), p(rings[r], i + 1), p(rings[r + 1], i + 1), p(rings[r + 1], i),
        material(r, Math.sin((i + .5) * 2 * Math.PI / steps)));
    const a = rings[0], b = rings.at(-1)!;
    for (let i = 0; i < steps; i++) {
      tri([cx, a[1], a[0]], p(a, i + 1), p(a, i), material(0, 0));
      tri([cx, b[1], b[0]], p(b, i), p(b, i + 1), material(rings.length - 2, 0));
    }
  }

  // Narrow loin, tall shoulders, tapered ruff. No collar or upturned pet tail.
  loft([[-.356, .470 + middle, .055, .068], [-.259, .492 + middle, .106, .123],
    [-.082, .505 + middle, .088, .105], [.085, .523 + middle, .129, .155],
    [.235, .557 + middle, .102, .114], [.313, hy - .035, .062, .066]],
    (i, y) => y > .4 ? saddle : y < -.34 ? cream : i >= 3 ? silver : gray);
  loft([[hz - .086, hy + .002, .064, .057], [hz - .014, hy + .014, .097, .075],
    [hz + .050, hy - .004, .076, .057], [hz + .134, hy - .036, .054, .036],
    [hz + .187, hy - .045, .040, .028], [hz + .201, hy - .042, .035, .024]],
    (i, y) => i === 4 ? coal : y < -.24 ? cream : y > .53 ? shadow : silver);
  loft([[-.637, .242 + middle, .008, .012], [-.570, .272 + middle, .042, .051],
    [-.484, .344 + middle, .055, .060], [-.375, .449 + middle, .043, .051],
    [-.322, .493 + middle, .030, .035]], (i, y) => i < 1 || y > .47 ? shadow : gray, high ? 8 : 5);

  for (const s of [-1, 1]) {
    const a: V = [s * .048, hy + .054, hz - .046], b: V = [s * .099, hy + .054, hz - .014],
      c: V = [s * .071, hy + .065, hz + .031], tip: V = [s * .092, hy + (run ? .105 : .133), hz - (run ? .069 : .030)];
    // Mirror winding when flipping the other ear.
    function ear(p: V, q: V, r: V, col: RGB) { s > 0 ? tri(p, q, r, col) : tri(p, r, q, col); }
    ear(a, b, c, shadow); ear(a, tip, b, shadow); ear(a, c, tip, silver); ear(c, b, tip, high ? shadow : gray);
    // Both tiers retain the dark brow/eye silhouette; amber is Hero detail.
    const eyeA: V = [s * .092, hy + .035, hz + .012], eyeB: V = [s * .085, hy + .022, hz + .045],
      eyeC: V = [s * .083, hy + .042, hz + .045], eyeD: V = [s * .091, hy + .046, hz + .023];
    ear(eyeA, eyeC, eyeB, coal);
    ear(eyeA, eyeD, eyeC, coal);
    if (high) ear([s * .091, hy + .034, hz + .030], [s * .090, hy + .038, hz + .038],
      [s * .090, hy + .030, hz + .036], iris);
    for (const fore of [false, true]) {
      const hipZ = fore ? .153 : -.249, hipX = s * (fore ? .081 : .077);
      const lift = !attack&&move && (pose.endsWith("-a") === (fore === (s > 0)));
      const foot = hipZ + (attack?(fore?.115:-.070):move ? (lift ? 1 : -1) * (run ? .117 : .060) : fore ? .008 : -.018);
      const floor = lift ? (run ? .089 : .046) : 0;
      paws.push([hipX, floor, foot]);
      function rect(y: number, z: number, w: number, d: number, x = hipX): V[] {
        return [[x-w,y,z-d], [x+w,y,z-d], [x+w,y,z+d], [x-w,y,z+d]];
      }
      const bands = [
        rect(floor, foot, .029, .038), rect(floor + .048, foot - .012, .027, .035),
        rect(.197 + floor * .6, foot - (fore ? .024 : .065), .019, .023),
        rect(.336 + middle, hipZ + (fore ? -.012 : .069), fore ? .032 : .041, fore ? .036 : .050),
        rect(.483 + middle, hipZ, fore ? .043 : .050, .069, hipX - s * .023),
      ];
      if (high) bands.push(rect(.542 + middle, hipZ, .033, .049, hipX - s * .039));
      for (let r = 0; r < bands.length - 1; r++) for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        quad(bands[r][i], bands[r+1][i], bands[r+1][j], bands[r][j], r === 0 ? cream : r < 2 ? leg : gray);
      }
      const [i,j,k,l] = bands[0], [m,n,o,p] = bands.at(-1)!;
      quad(i,j,k,l,coal); quad(p,o,n,m,gray);
    }
  }
  // Idle shapes are a finite hero-only extension of the exact original mesh.
  // No new triangles, material, root translation or per-frame vertex work.
  const idle=pose.match(/^(stand|watch)-idle-([0-7])$/);
  if(high&&idle){
    const {headYaw,tailYaw,torsoSway,torsoBreath}=wolfIdleAngles(Number(idle[2]) as WildlifeIdleFrame,watch);
    for(let i=0;i<positions.length;i+=3){
      const [x,y,z]=wolfIdleVertex(positions[i],positions[i+1],positions[i+2],headYaw,tailYaw,torsoSway,torsoBreath);
      positions[i]=x;positions[i+1]=y;positions[i+2]=z;
    }
  }
  const gaze=pose.match(/^(stand|watch)-gaze-([np])(15|30|45)$/);
  if(high&&gaze){
    // Native compass yaw is clockwise from north; renderer maps local +Z
    // to bearing, thus positive world-relative yaw turns toward local -X.
    const localHead=(gaze[2]==="p"?-1:1)*Number(gaze[3])*Math.PI/180;
    for(let i=0;i<positions.length;i+=3){
      const [x,y,z]=wolfIdleVertex(positions[i],positions[i+1],positions[i+2],localHead,0);
      positions[i]=x;positions[i+1]=y;positions[i+2]=z;
    }
  }
  return { positions: new Float32Array(positions), colors: new Uint8Array(colors), triangles: positions.length / 9, paws };
}
