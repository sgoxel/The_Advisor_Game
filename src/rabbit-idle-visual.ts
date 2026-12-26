import type { AssetMesh } from "./asset-meshes.ts";
import type { RabbitForageState } from "./rabbit-forage-state.ts";
import { rabbitPoseMesh, type RabbitPose } from "./rabbit-pose.ts";

// Keep the two existing stock batches/geometry intact. Adapter owns only five
// additional, finite hero keys; renderer may prewarm or lazily cache by key.
export const RABBIT_IDLE_VARIANTS = ["idle-left","idle-centre","idle-right","nibble-down","nibble-up"] as const;
export type RabbitIdleVariant = typeof RABBIT_IDLE_VARIANTS[number];
export type RabbitVisualPose = RabbitPose | RabbitIdleVariant;
export const RABBIT_HERO_VISUAL_POSES = ["rest","forage",...RABBIT_IDLE_VARIANTS] as const;

function hash(code:string){let h=2166136261;for(let i=0;i<code.length;i++)h=Math.imul(h^code.charCodeAt(i),16777619);return h>>>0;}
function smooth(v:number){const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);}
const lookSequence=["idle-centre","idle-left","idle-centre","idle-right"] as const;
const biteSequence=["forage","nibble-down","nibble-up","nibble-down"] as const;

export function rabbitVisualPoseForState(state:Pick<RabbitForageState,"phase"|"action"|"code">,
  tick:number,tier:"hero"|"close",canAnimate:boolean,clockwiseGazeRad?:number):RabbitVisualPose {
  const stock=state.phase==="outbound"||state.phase==="inbound"?"rest":state.action;
  // Caller must exclude active reaction/hop/motion, not only its moving flag.
  // Uncertified home/forage stays the legacy static pose, never a nibble frame.
  if(tier!=="hero"||!canAnimate||!state.code||!Number.isSafeInteger(tick)||tick<0)return stock;
  const h=hash(state.code),phase=(h>>>16)%4;
  if(state.phase==="feeding"&&state.action==="forage")
    return biteSequence[(Math.floor(tick/(5+(h%2)))+phase)%4];
  if(state.phase==="home"&&state.action==="rest"){
    // Native heading increases clockwise from north, whereas the +Z model
    // is rotated into world coordinates by yaw=180-heading. Reuse the three
    // existing local mesh keys with the opposite sign; zero is a real target,
    // not an absent target. Nearest available pose has amplitude .11 rad.
    if(clockwiseGazeRad!==undefined&&Number.isFinite(clockwiseGazeRad)){
      const local=-clockwiseGazeRad;
      return local<-.055?"idle-left":local>.055?"idle-right":"idle-centre";
    }
    return lookSequence[(Math.floor(tick/(12+(h%5)))+phase)%4];
  }
  return stock;
}

export function rabbitVisualBase(pose:RabbitVisualPose):RabbitPose{
  return pose==="forage"||pose.startsWith("nibble-")?"forage":"rest";
}

/** Only build once per new mesh key; no per-rabbit rig or vertex buffer.
 * The new feeding shapes reuse the exact stock neck field and raw metric asset,
 * not procedural food or a replacement route. The same coordinate maps to
 * the same displacement on every material primitive, also at the seams. */
export function rabbitVisualMesh(source:AssetMesh,pose:RabbitVisualPose):AssetMesh {
  const base=rabbitVisualBase(pose);
  if(pose===base)return rabbitPoseMesh(source,base);
  const positions=source.positions.slice();
  const nibble=base==="forage",look=pose==="idle-left"?-1:pose==="idle-right"?1:0;
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1],z=positions[i+2];
    const neck=smooth((y-.105)/.105)*smooth((z+.012)/.108);
    // Weight-shift breathing only across upper back/shoulder; ground/feet fixed.
    const chest=smooth((y-.105)/.12)*smooth((.12-z)/.13)*smooth((.31-y)/.07);
    if(nibble){
      if(!neck)continue;
      // Signed shallow neck nod around the original stock lowering, plus
      // subtle snout flex during confirmed feeding phase.
      const down=pose==="nibble-down",a=(.67+(down ? .046 : -.025))*neck,c=Math.cos(a),s=Math.sin(a);
      const muzzle=smooth((z-.155)/.055)*smooth((y-.145)/.075);
      positions[i+1]=.17+c*(y-.17)-s*(z-.036)-(down ? .004 : -.002)*muzzle;
      positions[i+2]=.036+s*(y-.17)+c*(z-.036)-(down ? .002 : 0)*muzzle;
      continue;
    }
    // Gentle head yaw; ears receive small asymmetric flick above their base.
    const ear=smooth((y-.32)/.11);
    if(!neck&&!ear&&!chest)continue;
    const angle=look*.11*neck,c=Math.cos(angle),s=Math.sin(angle),d=z-.036;
    positions[i]=c*x+s*d+ear*(look*.006);
    positions[i+1]=y+chest*(look===0 ? .005 : .002);
    positions[i+2]=.036-s*x+c*d-ear*Math.abs(look)*.005;
  }
  return {...source,positions};
}
