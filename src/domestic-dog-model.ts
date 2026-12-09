/** Original low-poly household dog, in metres. +Z is forward, y=0 is ground.
 * The pose follows simulation facts and cannot change where the dog travels. */
import type { domesticDogAt } from "./domestic-dog.ts";
type Action = ReturnType<typeof domesticDogAt>["action"];
export type DogTier = "hero" | "close";
export const DOG_GAIT_STRIDE_M=.32;
export const DOG_GAIT_PHASES=[0,1,2,3,4,5,6,7] as const;
type GaitPhase=typeof DOG_GAIT_PHASES[number];
export type DogPose="stand"|"sniff"|GaitPhase;
type V = readonly [number, number, number];
type RGB = readonly [number, number, number];
const tan: RGB = [187, 126, 66], saddle: RGB = [120, 70, 44], cream: RGB = [226, 192, 134],
  shadow: RGB = [136, 76, 45], leather: RGB = [72, 46, 32], eye: RGB = [35, 25, 21],
  inner: RGB = [144, 83, 64], red: RGB = [119, 38, 32], amber: RGB = [191, 149, 73];

export function dogPoseForAction(action: Action, travelM: number): DogPose {
  if (action === "home") return "stand";
  if (action === "sniff") return "sniff";
  const bin=Math.floor(Math.max(0,travelM)/DOG_GAIT_STRIDE_M*DOG_GAIT_PHASES.length);
  return DOG_GAIT_PHASES[bin%DOG_GAIT_PHASES.length]??0;
}

export function domesticDogModel(tier: DogTier, pose: DogPose) {
  const hero = tier === "hero", positions: number[] = [], colors: number[] = [];
  const paws: V[] = [], sniff = pose === "sniff";
  const headY = sniff ? .232 : .502, headZ = sniff ? .239 : .201;
  const sides = hero ? 10 : 6;
  const tri = (a: V, b: V, c: V, rgb: RGB) => {
    for (const p of [a, b, c]) { positions.push(...p); colors.push(...rgb, 255); }
  };
  const quad = (a: V, b: V, c: V, d: V, rgb: RGB) => { tri(a, b, c, rgb); tri(a, c, d, rgb); };
  type Profile = { z: number; y: number; w: number; h: number };
  /** Lengthwise profiles, with z increasing. Shared topology at each material band. */
  function loft(rings: readonly Profile[], paint: (band: number, height: number) => RGB, x = 0, steps = sides) {
    const point = (r: Profile, i: number): V => {
      const a = i * Math.PI * 2 / steps;
      return [x + r.w * Math.cos(a), r.y + r.h * Math.sin(a), r.z];
    };
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < steps; i++) {
      const a = point(rings[r], i), b = point(rings[r], i + 1), c = point(rings[r + 1], i + 1), d = point(rings[r + 1], i);
      quad(a, b, c, d, paint(r, Math.sin((i + .5) * Math.PI * 2 / steps)));
    }
    for (let i = 0; i < steps; i++) {
      const a = rings[0], b = rings.at(-1)!;
      tri([x, a.y, a.z], point(a, i + 1), point(a, i), paint(0, 0));
      tri([x, b.y, b.z], point(b, i), point(b, i + 1), paint(rings.length - 2, 0));
    }
  }
  loft([
    { z: -.306, y: .367, w: .056, h: .075 },
    { z: -.225, y: .373, w: .113, h: .113 },
    { z: -.082, y: .374, w: .095, h: .102 },
    { z: .085, y: sniff ? .356 : .388, w: .118, h: .135 },
    { z: .181, y: sniff ? .348 : .421, w: .082, h: .116 },
    { z: .235, y: sniff ? .253 : .474, w: .056, h: .061 },
  ], (i, y) => (y > .26 && i < 3 ? saddle : y < -.3 ? cream : tan));
  loft([
    { z: headZ - .059, y: headY + .01, w: .065, h: .059 },
    { z: headZ + .005, y: headY + .012, w: .091, h: .084 },
    { z: headZ + .075, y: headY - (sniff ? .065 : .022), w: .066, h: .051 },
    { z: headZ + (sniff ? .119 : .126), y: headY - (sniff ? .159 : .052), w: .040, h: .032 },
    { z: headZ + (sniff ? .135 : .145), y: headY - (sniff ? .167 : .052), w: .032, h: .023 },
  ], (i, y) => i === 3 ? eye : y < .12 && i >= 1 ? cream : tan);
  // A short dark red leather band makes the silhouette read as a household dog.
  const collar = sniff ? .175 : .170, cy = sniff ? .337 : .416;
  loft([{ z: collar - .012, y: cy, w: .092, h: .124 },
    { z: collar + .007, y: cy + .003, w: .086, h: .116 }], () => red);
  if (hero) loft([{ z: collar + .009, y: cy - .103, w: .020, h: .021 },
    { z: collar + .017, y: cy - .103, w: .019, h: .019 }], () => amber, 0, 5);
  for (const sign of [-1, 1]) {
    const earRoot: V = [sign * .057, headY + .064, headZ - .022],
      earBack: V = [sign * .081, headY + .080, headZ - .052],
      edge: V = [sign * .095, headY + .059, headZ + .018],
      fold: V = [sign * .131, headY + (sniff ? .059 : .051), headZ - .006],
      tip: V = [sign * .130, headY - .039, headZ + .024];
    tri(earRoot, earBack, fold, shadow); tri(earRoot, fold, edge, inner);
    tri(edge, fold, tip, shadow); tri(earRoot, edge, tip, tan);
    tri(earBack, tip, fold, leather); tri(earBack, earRoot, tip, shadow);
    const x = sign * .073, y = headY + .031, z = headZ + .044;
    loft([{ z: z - .010, y, w: .006, h: .006 }, { z: z + .009, y, w: .009, h: .008 }], () => eye, x, 5);
    if (hero) tri([x + sign * .008, y + .003, z - .002], [x + sign * .009, y + .005, z + .004],
      [x + sign * .009, y, z + .003], cream);
    for (const fore of [false, true]) {
      // Four-beat walk: each paw starts a quarter-cycle after the
      // previous paw. During stance it moves back by travelled distance.
      const phase=typeof pose==="number"
        ? ((pose+(fore?(sign>0?6:2):(sign>0?4:0)))%8)/8 : 0;
      const stance=.625,swing=Math.max(0,(phase-stance)/(1-stance)),
        offset=phase<stance?.1-DOG_GAIT_STRIDE_M*phase : -.1+.2*swing,
        hip=fore?.112:-.213,
        foot=hip+(typeof pose==="number"?offset:(fore?.018:-.010)),
        step=typeof pose==="number"?.05*Math.sin(Math.PI*swing):0,
        lx=sign*(fore?.075:.087);
      paws.push([lx, step, foot]);
      const kneeZ = fore ? .097 : -.153, hockZ = fore ? foot - .024 : foot - .061;
      function ring(y: number, z: number, w: number, d: number, x = lx): V[] {
        return [[x - w, y, z - d], [x + w, y, z - d], [x + w, y, z + d], [x - w, y, z + d]];
      }
      const leg = [ring(step, foot, .029, .034), ring(step + .051, foot - .008, .025, .032),
        ring(step + .118, hockZ, .023, .028), ring(.241, kneeZ, fore ? .030 : .041, fore ? .030 : .046),
        ring(.333, hip, fore ? .041 : .051, fore ? .051 : .065, lx - sign * .008),
        ring(.416, hip, fore ? .032 : .038, fore ? .045 : .052, lx - sign * .036)];
      for (let r = 0; r < leg.length - 1; r++) for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        quad(leg[r][i], leg[r + 1][i], leg[r + 1][j], leg[r][j], r < 2 ? cream : tan);
      }
      const [a, b, c, d] = leg[0]; quad(a, b, c, d, leather);
      const [e, f, g, h] = leg.at(-1)!; quad(h, g, f, e, tan);
    }
  }
  // Upward taper, left/right tilt by stance, never extended outside the certified footprint.
  const wag=typeof pose==="number" ? .035*Math.sin(pose*Math.PI/4) : .016;
  const tail = (t: number, i: number): V => {
    const a = Math.PI * 2 * i / 6, r = .031 * (1 - t * .88);
    return [wag * t + r * Math.cos(a), .405 + .184 * t + r * Math.sin(a),
      -.289 - .131 * Math.sin(t * 1.5) + r * Math.sin(a) * .26];
  };
  const links = hero ? 6 : 3;
  for (let j = 0; j < links; j++) for (let i = 0; i < 6; i++)
    quad(tail(j / links, i), tail((j + 1) / links, i), tail((j + 1) / links, i + 1), tail(j / links, i + 1),
      j >= links - 2 ? cream : saddle);
  for (let i = 0; i < 6; i++) tri([wag, .589, -.289 - .131 * Math.sin(1.5)], tail(1, i + 1), tail(1, i), cream);
  const model = new Float32Array(positions);
  let radiusM = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < model.length; i += 3) {
    radiusM = Math.max(radiusM, Math.hypot(model[i], model[i + 2]));
    minY = Math.min(minY, model[i + 1]); maxY = Math.max(maxY, model[i + 1]);
  }
  return { positions: model, colors: new Uint8Array(colors), triangles: positions.length / 9, radiusM, minY, maxY, paws,
    noseY: headY - (sniff ? .167 : .052) };
}
