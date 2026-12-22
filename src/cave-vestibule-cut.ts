import {CAVE_FLOOR_GRADE} from "./cave-room-plan.ts";

export type PortalPoint=Readonly<{x:number;inward:number;y:number}>;
type Weights=readonly [number,number,number];
export type CaveClipVertex=PortalPoint & Readonly<{weights:Weights}>;
export type CaveCutVolume=Readonly<{halfWidth:number;depth:number;clearance:number;profile?:"sunken-stair"}>;

const basis=[[1,0,0],[0,1,0],[0,0,1]] as const;
const mix=(a:CaveClipVertex,b:CaveClipVertex,t:number):CaveClipVertex=>({
  x:a.x+(b.x-a.x)*t,inward:a.inward+(b.inward-a.inward)*t,y:a.y+(b.y-a.y)*t,
  weights:[a.weights[0]+(b.weights[0]-a.weights[0])*t,
    a.weights[1]+(b.weights[1]-a.weights[1])*t,
    a.weights[2]+(b.weights[2]-a.weights[2])*t],
});
const signedArea=(a:CaveClipVertex,b:CaveClipVertex,c:CaveClipVertex)=>
  (b.weights[1]-a.weights[1])*(c.weights[2]-a.weights[2])-
  (b.weights[2]-a.weights[2])*(c.weights[1]-a.weights[1]);
const area=(p:readonly CaveClipVertex[])=>p.slice(1,-1).reduce((s,q,i)=>s+signedArea(p[0],q,p[i+2]),0);

/** Difference of one terrain surface triangle and a bounded cave vestibule.
 * Uses local metres relative to mouth height; keeps original exterior as
 * barycentric polygons. Terrain already above the cave roof is untouched.
 * Undefined: no nonzero intersection (or invalid bounds), preserve source.
 * Empty: original surface is wholly inside the reserved opening. */
export function cutCaveVestibule(
  input:readonly [PortalPoint,PortalPoint,PortalPoint],v:CaveCutVolume,
):readonly (readonly CaveClipVertex[])[]|undefined {
  if(![v.halfWidth,v.depth,v.clearance,...input.flatMap(p=>[p.x,p.inward,p.y])].every(Number.isFinite)||
     v.halfWidth<=0||v.halfWidth>2.5||v.depth<=0||v.depth>(v.profile==="sunken-stair"?7.5:6)||v.clearance<1.8||v.clearance>3.5)return;
  const planes:Array<(p:PortalPoint)=>number>=[p=>p.x+v.halfWidth,p=>v.halfWidth-p.x,
    p=>p.inward,p=>v.depth-p.inward,
    p=>p.y+CAVE_FLOOR_GRADE*p.inward,
    p=>v.clearance-p.y-CAVE_FLOOR_GRADE*p.inward];
  let polygon:CaveClipVertex[]=input.map((p,i)=>({...p,weights:basis[i]}));
  const preserved:CaveClipVertex[][]=[];
  for(const signed of planes){
    const inside:CaveClipVertex[]=[],outside:CaveClipVertex[]=[];
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],sa=signed(a),sb=signed(b);
      if(sa>=0)inside.push(a);
      if(sa<=0)outside.push(a);
      if((sa<0&&sb>0)||(sa>0&&sb<0)){
        const hit=mix(a,b,sa/(sa-sb));
        inside.push(hit);outside.push(hit);
      }
    }
    if(inside.length<3||area(inside)<=1e-10)return;
    if(outside.length>=3&&area(outside)>1e-10&&area(outside)<area(polygon)-1e-10)
      preserved.push(outside);
    polygon=inside;
  }
  return preserved;
}
