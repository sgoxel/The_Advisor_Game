/** Original pig geometry. Metres, +Z forward, y=0 at the ground/bed.
 * None of the vertex poses change the underlying simulation or mud depth. */
export type PigTier = "hero" | "close";
export type PigPose = "rest" | "root" | "wallow" | "walk-a" | "walk-b";
type V = readonly [number, number, number];
type Color = readonly [number, number, number];
const hide: Color = [187, 121, 110], cheek: Color = [208, 146, 133], snout: Color = [223, 153, 146],
  ear: Color = [158, 83, 83], inner: Color = [178, 91, 99], foot: Color = [85, 55, 53],
  eye: Color = [44, 29, 29], shadow: Color = [138, 70, 65], gleam: Color = [224, 197, 166];

export function pigPoseForAction(action: "rest" | "walk" | "root" | "wallow", tick: number): PigPose {
  return action === "walk" ? (tick % 2 === 0 ? "walk-a" : "walk-b") : action;
}

export function domesticPigModel(tier: PigTier, pose: PigPose) {
  const positions: number[] = [], colors: number[] = [];
  const hero = tier === "hero", low = pose === "wallow", root = pose === "root";
  const bodyY = low ? .242 : .353, headY = low ? .212 : root ? .195 : .331;
  const noseY = low ? .192 : root ? .068 : .275;
  const headZ = root ? .285 : .265, noseZ = root ? .444 : .438;
  const tri = (a: V, b: V, c: V, rgb: Color) => {
    for (const p of [a, b, c]) { positions.push(...p); colors.push(...rgb, 255); }
  };
  const quad = (a: V, b: V, c: V, d: V, rgb: Color) => { tri(a, b, c, rgb); tri(a, c, d, rgb); };
  function ovoid(center: V, radii: V, rgb: Color, angle = 0, n = hero ? 10 : 6, m = hero ? 5 : 3) {
    const point = (i: number, j: number): V => {
      const u = i * Math.PI / m, v = j * 2 * Math.PI / n;
      const y = radii[1] * Math.cos(u), z = radii[2] * Math.sin(u) * Math.sin(v);
      return [center[0] + radii[0] * Math.sin(u) * Math.cos(v), center[1] + y * Math.cos(angle) - z * Math.sin(angle),
        center[2] + y * Math.sin(angle) + z * Math.cos(angle)];
    };
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
      const a = point(i, j), b = point(i, j + 1), c = point(i + 1, j), d = point(i + 1, j + 1);
      if (i > 0) tri(a, b, c, rgb);
      if (i < m - 1) tri(b, d, c, rgb);
    }
  }
  function leg(x: number, z: number, swing: boolean) {
    const step = swing ? .045 : 0, k = swing ? (z > 0 ? .036 : -.036) : 0;
    const ring = (a: number, b: number, dx: number, dz: number): [V, V, V, V] => [
      [x - dx, a, b - dz], [x + dx, a, b - dz], [x + dx, a, b + dz], [x - dx, a, b + dz],
    ];
    const base = ring(step, z + k, .032, .039), ankle = ring(step + .043, z + k, .037, .047);
    const shoulder = ring(bodyY + .008, z - (low ? .025 : 0), .040, .049);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(base[i], ankle[i], ankle[j], base[j], foot);
      quad(ankle[i], shoulder[i], shoulder[j], ankle[j], hide);
    }
    quad(base[0], base[1], base[2], base[3], foot);
    quad(shoulder[3], shoulder[2], shoulder[1], shoulder[0], hide);
  }
  ovoid([0, bodyY, -.055], [.186, low ? .171 : .203, .347], hide);
  ovoid([0, (bodyY + headY) / 2, .184], [.138, .147, .165], hide, root ? .51 : .19);
  ovoid([0, headY, headZ], [.131, low ? .102 : .117, .151], cheek, root ? .52 : .13);
  ovoid([0, (headY + noseY) / 2, (noseZ + headZ) / 2], [.094, .081, .086], cheek, root ? .68 : .29);
  // Broad flat-ended nose cap, clearly different from a dog or sheep muzzle.
  const count = hero ? 10 : 8;
  const taper = root ? .40 : .12;
  const end = (i: number, back: boolean): V => {
    const t = i * Math.PI * 2 / count, dy = Math.sin(t) * (back ? .047 : .050);
    return [Math.cos(t) * (back ? .074 : .078), noseY + dy + (back ? .018 : 0),
      noseZ + dy * taper - (back ? .057 : 0)];
  };
  for (let i = 0; i < count; i++) {
    const a = end(i, false), b = end(i + 1, false);
    tri([0, noseY, noseZ], a, b, snout);
    quad(a, end(i, true), end(i + 1, true), b, snout);
  }
  for (const s of [-1, 1]) {
    ovoid([s * .033, noseY + .008, noseZ + .004], [.014, .011, .006], shadow, 0, 5, 3);
    const ey = headY + .039, ez = headZ + .041;
    ovoid([s * .120, ey, ez], [.013, .016, .019], eye, 0, 5, 3);
    if (hero) ovoid([s * .132, ey + .005, ez + .006], [.0025, .004, .004], gleam, 0, 4, 2);
    const a: V = [s * .075, headY + .081, headZ - .057], b: V = [s * .134, headY + .048, headZ + .022],
      tip: V = [s * (low ? .189 : .174), headY + (low ? .098 : .207), headZ - .033],
      ridge: V = [s * .103, headY + .075, headZ - .089];
    tri(a, b, tip, inner); tri(b, ridge, tip, ear); tri(ridge, a, tip, hide); tri(b, a, ridge, ear);
    for (const z of [-.248, .147]) {
      const diagonal = s * z > 0;
      leg(s * .115, z, (pose === "walk-a" && diagonal) || (pose === "walk-b" && !diagonal));
    }
  }
  // Curled tail has a taper and a small silhouette gap instead of a solid blob.
  const links = hero ? 12 : 8, sides = hero ? 5 : 4;
  const tail = (i: number, j: number): V => {
    const t = i / links, angle = -1.6 + t * 5.9, radius = .047 - t * .020, tube = .013 - t * .008;
    const u = j * 2 * Math.PI / sides, r = radius + tube * Math.sin(u);
    return [Math.cos(angle) * r, bodyY + .071 + Math.sin(angle) * r,
      -.393 - t * .081 + tube * Math.cos(u)];
  };
  for (let i = 0; i < links; i++) for (let j = 0; j < sides; j++) {
    const a = tail(i, j), b = tail(i, j + 1), c = tail(i + 1, j + 1), d = tail(i + 1, j);
    quad(a, b, c, d, cheek);
  }
  let radiusM = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    radiusM = Math.max(radiusM, Math.hypot(positions[i], positions[i + 2]));
    minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
  }
  return { positions: new Float32Array(positions), colors: new Uint8Array(colors), triangles: positions.length / 9,
    radiusM, minY, maxY, noseY };
}
