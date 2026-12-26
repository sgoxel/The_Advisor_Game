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

/** Visual-only stationary channels from the original alert curve. Positive
 * yaw turns +Z towards +X; positive pitch raises the muzzle. */
export type DogVisualAngles=Readonly<{headYaw:number;headPitchUp:number;earLift:number;tailLift:number;/** Independent original neutral idle channels. */bodySwayM?:number;tailWagDeg?:number}>;
const rad=(v:number)=>v*Math.PI/180;
const bounded=(v:number,a:number,b:number)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):0;
function liftAt([x,y,z]:V,p:V,a:number):V{if(!a)return [x,y,z];const v=y-p[1],w=z-p[2],c=Math.cos(a),s=Math.sin(a);return [x,p[1]+v*c+w*s,p[2]-v*s+w*c];}
function turnAt([x,y,z]:V,p:V,a:number):V{if(!a)return [x,y,z];const v=x-p[0],w=z-p[2],c=Math.cos(a),s=Math.sin(a);return [p[0]+v*c+w*s,y,p[2]-v*s+w*c];}
export function domesticDogModel(tier: DogTier, pose: DogPose, visual?:DogVisualAngles) {
  const idle=tier==="hero"&&pose==="stand"&&visual?{headYaw:bounded(visual.headYaw,-28,28),headPitchUp:bounded(visual.headPitchUp,-16,12),earLift:bounded(visual.earLift,0,6),tailLift:bounded(visual.tailLift,0,5),bodySwayM:bounded(visual.bodySwayM??0,-.005,.005),tailWagDeg:bounded(visual.tailWagDeg??0,-6,6)}:undefined;
  const headPivot:V=[0,.482,.166];
  const headTransform=(p:V):V=>{if(!idle||!idle.headYaw&&!idle.headPitchUp)return p;
    // Keep the rear skull embedded in the existing neck/collar. The whole
    // muzzle and both eyes share the same full rotation beyond the shoulder.
    const v=Math.max(0,Math.min(1,(p[2]-.145)/.065)),w=v*v*(3-2*v);
    return turnAt(liftAt(p,headPivot,rad(idle.headPitchUp*w)),headPivot,rad(idle.headYaw*w));
  };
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
  function loft(rings: readonly Profile[], paint: (band: number, height: number) => RGB, x = 0, steps = sides, transform:(p:V)=>V=p=>p) {
    const point = (r: Profile, i: number): V => {
      const a = i * Math.PI * 2 / steps;
      return transform([x + r.w * Math.cos(a), r.y + r.h * Math.sin(a), r.z]);
    };
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < steps; i++) {
      const a = point(rings[r], i), b = point(rings[r], i + 1), c = point(rings[r + 1], i + 1), d = point(rings[r + 1], i);
      quad(a, b, c, d, paint(r, Math.sin((i + .5) * Math.PI * 2 / steps)));
    }
    for (let i = 0; i < steps; i++) {
      const a = rings[0], b = rings.at(-1)!;
      tri(transform([x, a.y, a.z]), point(a, i + 1), point(a, i), paint(0, 0));
      tri(transform([x, b.y, b.z]), point(b, i), point(b, i + 1), paint(rings.length - 2, 0));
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
  ], (i, y) => i === 3 ? eye : y < .12 && i >= 1 ? cream : tan,0,sides,headTransform);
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
    const earTransform=(p:V):V=>{
      if(!idle?.earLift)return headTransform(p);
      const a=(p[0]-earRoot[0]),b=p[1]-earRoot[1],w=Math.max(0,Math.min(1,(Math.abs(a)-.026)/.045)),r=rad(idle.earLift*sign*w),c=Math.cos(r),s=Math.sin(r);
      return headTransform([earRoot[0]+a*c-b*s,earRoot[1]+a*s+b*c,p[2]]);
    };
    const ear=(a:V,b:V,c:V,color:RGB)=>tri(earTransform(a),earTransform(b),earTransform(c),color);
    ear(earRoot, earBack, fold, shadow); ear(earRoot, fold, edge, inner);
    ear(edge, fold, tip, shadow); ear(earRoot, edge, tip, tan);
    ear(earBack, tip, fold, leather); ear(earBack, earRoot, tip, shadow);
    const x = sign * .073, y = headY + .031, z = headZ + .044;
    loft([{ z: z - .010, y, w: .006, h: .006 }, { z: z + .009, y, w: .009, h: .008 }], () => eye, x, 5,headTransform);
    if (hero) tri(headTransform([x + sign * .008, y + .003, z - .002]), headTransform([x + sign * .009, y + .005, z + .004]),
      headTransform([x + sign * .009, y, z + .003]), cream);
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
  const tailPivot:V=[0,.405,-.289];
  const tailTransform=(p:V,t:number)=>idle?turnAt(liftAt(p,tailPivot,-rad(idle.tailLift*t*t)),tailPivot,rad(idle.tailWagDeg*t*t)):p;
  const tail = (t: number, i: number): V => {
    const a = Math.PI * 2 * i / 6, r = .031 * (1 - t * .88);
    return tailTransform([wag * t + r * Math.cos(a), .405 + .184 * t + r * Math.sin(a),
      -.289 - .131 * Math.sin(t * 1.5) + r * Math.sin(a) * .26],t);
  };
  const links = hero ? 6 : 3;
  for (let j = 0; j < links; j++) for (let i = 0; i < 6; i++)
    quad(tail(j / links, i), tail((j + 1) / links, i), tail((j + 1) / links, i + 1), tail(j / links, i + 1),
      j >= links - 2 ? cream : saddle);
  for (let i = 0; i < 6; i++) tri(tailTransform([wag, .589, -.289 - .131 * Math.sin(1.5)],1), tail(1, i + 1), tail(1, i), cream);
  // Tiny lateral standing weight shift, continuously blended through the
  // upper legs/body. The lower legs, paws and world root are unchanged; no
  // collision authority or geometry topology is altered. Alert/gait legacy
  // shapes have zero sway unless the neutral-idle preview supplies it.
  if(idle?.bodySwayM)for(let i=0;i<positions.length;i+=3){
    const v=Math.max(0,Math.min(1,(positions[i+1]-.14)/.28));
    positions[i]+=idle.bodySwayM*v*v*(3-2*v);
  }
  const model = new Float32Array(positions);
  let radiusM = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < model.length; i += 3) {
    radiusM = Math.max(radiusM, Math.hypot(model[i], model[i + 2]));
    minY = Math.min(minY, model[i + 1]); maxY = Math.max(maxY, model[i + 1]);
  }
  return { positions: model, colors: new Uint8Array(colors), triangles: positions.length / 9, radiusM, minY, maxY, paws,
    noseY: idle?headTransform([0,headY-.052,headZ+.145])[1]:headY - (sniff ? .167 : .052) };
}
