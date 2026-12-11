import type { SettlementExteriorPlan } from "./settlement-exterior.ts";
import { metresToSource, sourceUnitsPerMetreAt } from "./physical-scale.ts";
import { wrapSourceX } from "./planet.ts";

export const SETTLEMENT_GATE_WIDTH_M = 11;
export const GATE_JAMB_HALF_M = .9;
export const gatePostSpan = (width: number) => Math.max(5.8, width * .72);
export const gateClearHalfWidth = (width: number) => gatePostSpan(width) / 2 - GATE_JAMB_HALF_M;

type Point = { x: number; z: number };
export type GateWallTerminal = Point & { side: -1 | 1; pieceX: number; pieceZ: number };
type Gate = SettlementExteriorPlan["gates"][number];
type BorderPiece = {
  segment: number; piece: number; a: Point; b: Point;
  x: number; z: number; length: number; yawRad: number; omitFor?: string;
};
type Layout = { pieces: readonly BorderPiece[]; terminals: ReadonlyMap<string, readonly GateWallTerminal[]> };
const remembered = new WeakMap<SettlementExteriorPlan, Layout>();

export function gateToLocal(point: Point, gate: Point, yaw: number): Point {
  const m = sourceUnitsPerMetreAt(gate.z), x = wrapSourceX(point.x - gate.x) / m.x,
    z = (point.z - gate.z) / m.z, c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x*c-z*s, z: x*s+z*c };
}

export function settlementGateWallLayout(plan: SettlementExteriorPlan): Layout {
  const cached = remembered.get(plan);
  if (cached) return cached;
  const pieces: BorderPiece[] = [];
  const gateById = new Map<string, Gate>(plan.gates.map(gate=>[gate.id,gate]));
  const gap = metresToSource(9), maxPiece = metresToSource(10);
  for (let segment=0; segment<plan.border.length; segment++) {
    const a=plan.border[segment], b=plan.border[(segment+1)%plan.border.length],
      dx=wrapSourceX(b.x-a.x),dz=b.z-a.z,length=Math.hypot(dx,dz),
      count=Math.max(1,Math.ceil(length/maxPiece));
    const at=(t:number):Point=>({x:wrapSourceX(a.x+dx*t),z:a.z+dz*t});
    for(let piece=0;piece<count;piece++){
      const mid=at((piece+.5)/count);
      let omitFor: string|undefined, best=gap;
      for (const gate of plan.gates) {
        const d=Math.hypot(wrapSourceX(mid.x-gate.x),mid.z-gate.z);
        if (d<best){best=d;omitFor=gate.id;}
      }
      pieces.push({...mid,segment,piece,a:at(piece/count),b:at((piece+1)/count),
        length:length/count,yawRad:Math.atan2(dx,dz),omitFor});
    }
  }
  // Preserve original perimeter and gateway cutout. Identify the retained
  // wall on each side of the omitted run by topology, not by nearest prop.
  // Connecting two points from one side can bridge a road in angled plans.
  const byGate=new Map<string,Map<number, GateWallTerminal>>();
  const note=(gateId:string, edge:Point, kept:BorderPiece)=>{
    const gate=gateById.get(gateId)!;
    const p=gateToLocal(edge,gate,Math.PI/2-gate.bearingRad), side=p.x<0?-1:1;
    if(side*p.x<gateClearHalfWidth(SETTLEMENT_GATE_WIDTH_M)+.25||Math.hypot(p.x,p.z)>24)return;
    const prior=byGate.get(gateId)??new Map<number, GateWallTerminal>(),
      previous=prior.get(side);
    if(!previous||Math.hypot(p.x,p.z)<Math.hypot(previous.x,previous.z))
      prior.set(side,{...p,side,pieceX:kept.x,pieceZ:kept.z});
    byGate.set(gateId,prior);
  };
  for(let index=0;index<pieces.length;index++){
    const current=pieces[index],next=pieces[(index+1)%pieces.length];
    if(!current.omitFor&&next.omitFor)note(next.omitFor,current.b,current);
    else if(current.omitFor&&!next.omitFor)note(current.omitFor,next.a,next);
  }
  const terminals=new Map<string,readonly GateWallTerminal[]>();
  for (const [id, sides] of byGate) terminals.set(id,[...sides.values()].sort((a,b)=>a.side-b.side));
  const result={pieces,terminals}; remembered.set(plan,result); return result;
}
