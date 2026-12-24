// Development-only inspection movement in physical metres. This module has no
// DOM, renderer, campaign, persistence, protagonist or NPC dependencies.
export const INSPECTION_BODY = Object.freeze({
  radiusM: 0.26,
  eyeHeightM: 1.68,
  heightM: 1.78,
  maxStepM: 0.30,
  maxSlopeDeg: 35,
  speedMps: 3.2,
  gravityMps2: 9.81,
  maxFallSpeedMps: 12,
  sprintSpeedMps: 5.5,
  jumpSpeedMps: 4.0,
} as const);
export const INSPECTION_CROUCH = Object.freeze({
  radiusM: INSPECTION_BODY.radiusM,
  heightM: 1.16,
  eyeHeightM: 1.06,
  speedMps: 1.65,
} as const);
type InspectionBodyShape = Readonly<{radiusM: number; heightM: number}>;
const SLOPE = Math.tan(INSPECTION_BODY.maxSlopeDeg * Math.PI / 180);
const ONE_FRAME = 1 / 15;
const ONE_STEP = 1 / 120;
const SEAM_TOLERANCE_M = .012;

export type InspectionPoint = Readonly<{ x: number; z: number; y: number }>;
export type InspectionPose = Readonly<{
  feet: InspectionPoint; yaw: number; pitch: number; verticalMps: number; grounded: boolean; crouched?: boolean;
}>;
export type InspectionKeys = Readonly<{ forward: boolean; back: boolean; left: boolean; right: boolean;
  sprint?: boolean; crouch?: boolean;
  analog?: Readonly<{forward:number;strafe:number}>;
  // A key-down edge, not a held button: the input accumulator consumes it once.
  jumpPressed?: boolean;
}>;
export type InspectionGround = Readonly<{ heightM: number; slope: number; walkable: boolean }>;
export type InspectionStepContact = Readonly<{
  ground: InspectionGround | undefined;
  clear?: (from:InspectionPoint,to:InspectionPoint,body:InspectionBodyShape)=>boolean|undefined;
  accept?: (landed:InspectionPoint)=>void;
}>;

export type InspectionCollision = {
  // Optional support transition at an authored doorway. The decision is
  // speculative until the complete sweep accepts the movement.
  // undefined: use ordinary support; null: refuse the attempted movement.
  prepareStep?(from:InspectionPoint,destination:InspectionPoint,body:InspectionBodyShape,reachableRiseM:number):InspectionStepContact|null|undefined;
  // Unknown tiles and holes MUST produce undefined. Return the surface under
  // this capsule, not an occluding roof picked from the camera.
  // Optional height ceiling for authored stacked support only; stock terrain
  // keeps its own single-ground query, including normal external stairs.
  ground(x: number, z: number, radiusM: number, reachYM?:number): InspectionGround | undefined;
  // Conservative swept capsule/column. Undefined means unverified geometry.
  clear(from: InspectionPoint, to: InspectionPoint, body: InspectionBodyShape): boolean | undefined;
};

export function inspectionWheelAction(mode: 'disabled' | 'map' | 'immersive', atCloseLimit: boolean,
  deltaY: number, browserGesture: boolean): 'map' | 'enter' | 'exit-current' | 'hold' {
  if (browserGesture || !Number.isFinite(deltaY) || deltaY === 0)
    return mode === 'immersive' ? 'hold' : 'map';
  if (mode === 'immersive') return deltaY > 0 ? 'exit-current' : 'hold';
  return mode === 'map' && atCloseLimit && deltaY < 0 ? 'enter' : 'map';
}

const MOUSE_LOOK_GAIN = .0022;
const TOUCH_LOOK_GAIN = MOUSE_LOOK_GAIN * 2;
function rotateInspection(pose: InspectionPose, yawDelta:number, pitchDelta:number): InspectionPose {
  const tau = Math.PI * 2, limit = Math.PI * (85 / 180);
  const yaw = (((pose.yaw + yawDelta + Math.PI) % tau) + tau) % tau - Math.PI;
  const pitch = Math.max(-limit, Math.min(limit, pose.pitch - pitchDelta));
  return {...pose, yaw, pitch};
}
export function lookInspection(pose: InspectionPose, dx: number, dy: number): InspectionPose {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return pose;
  // Preserve desktop pointer-lock recenter/spike protection and gain.
  const delta = (n: number) => Math.max(-96, Math.min(96, n)) * MOUSE_LOOK_GAIN;
  return rotateInspection(pose,delta(dx),delta(dy));
}
/** Touch delivers bounded absolute canvas pointer coordinates, not pointer-lock
 * recenter deltas. A captured swipe keeps its full travelled CSS-pixel distance
 * even when the browser coalesces events on a slow phone. */
export function lookTouchInspection(pose: InspectionPose, dx: number, dy: number): InspectionPose {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return pose;
  return rotateInspection(pose,dx*TOUCH_LOOK_GAIN,dy*TOUCH_LOOK_GAIN);
}

const acceptable = (floor: InspectionGround | undefined): floor is InspectionGround =>
  !!floor && floor.walkable && Number.isFinite(floor.heightM) &&
  Number.isFinite(floor.slope) && floor.slope >= 0 && floor.slope <= SLOPE;

export function beginInspection(x: number, z: number, yaw: number,
  world: InspectionCollision): InspectionPose | undefined {
  if (![x, z, yaw].every(Number.isFinite)) return;
  const floor = world.ground(x, z, INSPECTION_BODY.radiusM);
  if (!acceptable(floor)) return;
  const feet = {x, y: floor.heightM, z};
  if (world.clear(feet, feet, INSPECTION_BODY) !== true) return;
  return {feet, yaw, pitch: 0, verticalMps: 0, grounded: true};
}

export const inspectionStepDuration = (seconds:number) =>
  Number.isFinite(seconds) && seconds > 0 ? Math.min(ONE_FRAME, seconds) : 0;

export function stepInspection(pose: InspectionPose, keys: InspectionKeys, rawSeconds: number,
  world: InspectionCollision): InspectionPose {
  const elapsed = inspectionStepDuration(rawSeconds);
  if (elapsed === 0) return pose;
  let power = keys.analog?.forward ?? (Number(keys.forward) - Number(keys.back));
  let strafe = keys.analog?.strafe ?? (Number(keys.right) - Number(keys.left));
  const inputLength = Math.hypot(power, strafe);
  if (inputLength > 1) { power /= inputLength; strafe /= inputLength; }
  const sn = Math.sin(pose.yaw), cs = Math.cos(pose.yaw);
  const steps = Math.ceil(elapsed / ONE_STEP), dt = elapsed / steps;
  let {feet, verticalMps, grounded, crouched = false} = pose;

  for (let i = 0; i < steps; i++) {
    const groundHere = world.ground(feet.x, feet.z, INSPECTION_BODY.radiusM,feet.y+SEAM_TOLERANCE_M);
    // Losing coverage does not become fall-through, penetration or a respawn.
    if (!acceptable(groundHere)) return {...pose, feet, verticalMps: 0, grounded, crouched};
    // A held crouch reduces the standing profile; release is a new full-
    // height clearance query, not an expansion through a ceiling or unknown.
    if (keys.crouch) crouched = true;
    else if (crouched && world.clear(feet, feet, INSPECTION_BODY) === true) crouched = false;
    const body = crouched ? INSPECTION_CROUCH : INSPECTION_BODY;
    const speed = crouched ? INSPECTION_CROUCH.speedMps :
      keys.sprint ? INSPECTION_BODY.sprintSpeedMps : INSPECTION_BODY.speedMps;
    const vx = (sn * power + cs * strafe) * speed;
    const vz = (-cs * power + sn * strafe) * speed;
    if (i === 0 && keys.jumpPressed && grounded) {
      verticalMps = INSPECTION_BODY.jumpSpeedMps;
      grounded = false;
    }
    const move = (dx: number, dz: number): boolean => {
      if (dx === 0 && dz === 0) return false;
      const x = feet.x + dx, z = feet.z + dz;
      const reachableRiseM=grounded?INSPECTION_BODY.maxStepM:SEAM_TOLERANCE_M;
      const prepared=world.prepareStep?.(feet,{x,z,y:feet.y},body,reachableRiseM);
      if(prepared===null)return false;
      const ground=prepared?prepared.ground:world.ground(x,z,INSPECTION_BODY.radiusM,feet.y+reachableRiseM);
      if (!acceptable(ground)) return false;
      const rise = ground.heightM - feet.y;
      if (rise > (grounded ? INSPECTION_BODY.maxStepM : SEAM_TOLERANCE_M)) return false;
      if (rise > SEAM_TOLERANCE_M) {
        // Check the full lifted capsule before moving it across the step, in
        // addition to checking the swept horizontal passage. No head tunnelling.
        const raised = {...feet, y: ground.heightM};
        const landed = {x, z, y: raised.y};
        const clear=prepared?.clear;
        if ((clear?clear(feet,raised,body):world.clear(feet,raised,body))!==true ||
            (clear?clear(raised,landed,body):world.clear(raised,landed,body))!==true)return false;
        feet = landed;
      } else {
        const target = {x, z, y: Math.max(feet.y, ground.heightM)};
        const clear=prepared?.clear;
        if ((clear?clear(feet,target,body):world.clear(feet,target,body))!==true)return false;
        feet = target;
      }
      prepared?.accept?.(feet);
      return true;
    };
    if (!move(vx * dt, vz * dt) && vx !== 0 && vz !== 0) {
      // On blocked diagonals, slide along one wall axis without increasing speed.
      if (Math.abs(vx) >= Math.abs(vz)) {
        if (!move(vx * dt, 0)) move(0, vz * dt);
      } else if (!move(0, vz * dt)) move(vx * dt, 0);
    }

    const ground = world.ground(feet.x, feet.z, INSPECTION_BODY.radiusM,feet.y+SEAM_TOLERANCE_M);
    if (!acceptable(ground)) return {...pose, feet, verticalMps: 0, grounded, crouched};
    if (feet.y <= ground.heightM + SEAM_TOLERANCE_M && verticalMps <= 0) {
      const settled = {...feet, y: ground.heightM};
      if (world.clear(feet, settled, body) === true) {
        feet = settled;
        grounded = true;
        verticalMps = 0;
        continue;
      }
    }
    verticalMps = Math.max(-INSPECTION_BODY.maxFallSpeedMps, verticalMps - INSPECTION_BODY.gravityMps2 * dt);
    const verticalTarget = {...feet, y: Math.max(ground.heightM, feet.y + verticalMps * dt)};
    if (world.clear(feet, verticalTarget, body) === true) {
      feet = verticalTarget;
      grounded = verticalTarget.y <= ground.heightM;
      if (grounded) verticalMps = 0;
    } else {
      verticalMps = 0;
      grounded = false;
    }
  }
  return {...pose, feet, verticalMps, grounded, crouched};
}
