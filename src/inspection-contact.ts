import type {InspectionCollision, InspectionGround, InspectionPoint} from "./inspection-locomotion.ts";

export type InspectionBounds=Readonly<{
  minX:number; maxX:number; minY:number; maxY:number; minZ:number; maxZ:number;
}>;
export type InspectionSolid=InspectionBounds & {triangle?:readonly [InspectionPoint,InspectionPoint,InspectionPoint]; residenceLeafId?:string};
export type InspectionSweep = Readonly<{
  // Unknown support at any overlapped tile seam must reject the whole sweep.
  supports(x:number,z:number): InspectionGround | undefined;
  // Optional highest certified tread intersecting the footprint. Null means
  // the loaded neighborhood has no stair; undefined means unknown coverage.
  tread?(x:number,z:number,radius:number): InspectionGround | null | undefined;
  // Bound the graph query to the provided swept AABB. Unknown fine coverage
  // is undefined, not an empty list; only actual solid world blockers belong.
  solids(query:InspectionBounds): readonly InspectionSolid[] | undefined;
}>;
const valid=(b:InspectionBounds)=>
  [b.minX,b.maxX,b.minY,b.maxY,b.minZ,b.maxZ].every(Number.isFinite) &&
  b.minX<=b.maxX&&b.minY<=b.maxY&&b.minZ<=b.maxZ;
const enclose=(a:InspectionPoint,b:InspectionPoint,r:number,h:number):InspectionBounds=>({
  minX:Math.min(a.x,b.x)-r,maxX:Math.max(a.x,b.x)+r,
  minY:Math.min(a.y,b.y),maxY:Math.max(a.y,b.y)+h,
  minZ:Math.min(a.z,b.z)-r,maxZ:Math.max(a.z,b.z)+r,
});

// The moving base of a conservative standing prism is tested against each
// solid expanded by the body profile. This is continuous, including thin walls
// with no volume; do not take discrete center samples through an obstacle.
function intersectsSweptBody(a:InspectionPoint,b:InspectionPoint,s:InspectionSolid,r:number,h:number):boolean {
  let enter=0,leave=1;
  const openVertical=.0005;
  const axes=[
    [a.x,b.x,s.minX-r,s.maxX+r],
    [a.y,b.y,s.minY-h+openVertical,s.maxY-openVertical],
    [a.z,b.z,s.minZ-r,s.maxZ+r],
  ];
  for(const [from,to,min,max] of axes){
    if(max<min)return false;
    const d=to-from;
    if(d===0){if(from<min||from>max)return false;continue;}
    const lo=(min-from)/d,hi=(max-from)/d;
    enter=Math.max(enter,Math.min(lo,hi));
    leave=Math.min(leave,Math.max(lo,hi));
    if(enter>leave)return false;
  }
  return !s.triangle||triangleSweep(a,b,s.triangle,r,h,enter,leave);
}

const xAxis={x:1,y:0,z:0},yAxis={x:0,y:1,z:0},zAxis={x:0,y:0,z:1};
const boxNormals=[xAxis,yAxis,zAxis];
const dot=(a:InspectionPoint,b:InspectionPoint)=>a.x*b.x+a.y*b.y+a.z*b.z;
const delta=(a:InspectionPoint,b:InspectionPoint)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const cross=(a:InspectionPoint,b:InspectionPoint)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
// Continuous separating-axis test: a broad-phase box around a rotated wall
// or stair can cover an entirely open lane. Test the original emitted facet
// against the moving standing box instead of deleting any riser or roof.
function triangleSweep(a:InspectionPoint,b:InspectionPoint,tri:readonly InspectionPoint[],r:number,h:number,enter:number,leave:number){
  const e=[delta(tri[1],tri[0]),delta(tri[2],tri[1]),delta(tri[0],tri[2])];
  const axes=[...boxNormals,cross(e[0],e[1]),...e.flatMap(v=>boxNormals.map(n=>cross(v,n)))];
  for(const n of axes){
    if(dot(n,n)<1e-20)continue;
    const p=tri.map(v=>dot(n,v)), pad=r*(Math.abs(n.x)+Math.abs(n.z))+(h*.5-.0005)*Math.abs(n.y);
    const lo=Math.min(...p)-pad, hi=Math.max(...p)+pad;
    const from=dot(n,a)+n.y*h*.5,to=dot(n,b)+n.y*h*.5,d=to-from;
    if(Math.abs(d)<1e-12){if(from<lo||from>hi)return false;continue;}
    const t0=(lo-from)/d,t1=(hi-from)/d;
    enter=Math.max(enter,Math.min(t0,t1));leave=Math.min(leave,Math.max(t0,t1));
    if(enter>leave)return false;
  }
  return true;
}

// Outer samples conservatively enclose the circular footprint. The probe
// provider must certify each point from the actual loaded floor support
// source. Do not promote a point ray to whole-region camera eligibility.
export function inspectionCollision(sweep:InspectionSweep):InspectionCollision {
  return {
    ground(x,z,radius){
      if(![x,z,radius].every(Number.isFinite)||radius<=0)return;
      const center=sweep.supports(x,z);
      if(!center?.walkable||!Number.isFinite(center.heightM)||!Number.isFinite(center.slope))return;
      let slope=center.slope;
      for(const [dx,dz] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]){
        const q=sweep.supports(x+dx*radius,z+dz*radius);
        if(!q?.walkable||!Number.isFinite(q.heightM)||!Number.isFinite(q.slope))return;
        slope=Math.max(slope,q.slope);
      }
      const tread=sweep.tread?.(x,z,radius);
      if(sweep.tread&&tread===undefined)return;
      if(tread&&tread.heightM>center.heightM){
        if(!tread.walkable||!Number.isFinite(tread.heightM)||!Number.isFinite(tread.slope))return;
        return {heightM:tread.heightM,slope:Math.max(slope,tread.slope),walkable:true};
      }
      return {heightM:center.heightM,slope,walkable:true};
    },
    clear(from,to,body){
      const a=enclose(from,to,body.radiusM,body.heightM);
      if(!valid(a))return;
      const cells=sweep.solids(a);
      if(!cells)return;
      for(const block of cells){
        if(!valid(block)||block.triangle?.some(v=>![v.x,v.y,v.z].every(Number.isFinite)))return;
        if(intersectsSweptBody(from,to,block,body.radiusM,body.heightM))return false;
      }
      return true;
    }
  };
}
