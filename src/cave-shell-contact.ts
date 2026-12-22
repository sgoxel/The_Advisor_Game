import type {InspectionPoint,InspectionGround} from "./inspection-locomotion.ts";
import type {InspectionBounds,InspectionSolid} from "./inspection-contact.ts";
import type {buildCaveShell} from "./cave-shell-mesh.ts";

type Shell=NonNullable<ReturnType<typeof buildCaveShell>>;
type Frame=Readonly<{
  project(across:number,inward:number,relativeY:number):InspectionPoint;
  local(x:number,z:number):{acrossM:number;inwardM:number};
}>;
const overlaps=(a:InspectionBounds,b:InspectionBounds)=>
  a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ;

/** Build physical blockers from exactly the rendered opaque faces. The
 * caller must carry the explicit current portal side/identity after entry;
 * proximity or the highest surrounding surface never inherits this mesh. */
export function buildCaveContact(shell:Shell,frame:Frame){
  const {positions,indices}=shell.geometry,solids:InspectionSolid[]=[];
  const v=(i:number)=>frame.project(positions[i*3],positions[i*3+2],positions[i*3+1]);
  let floorRange=0,riserRange=0;
  for(let i=0;i<indices.length;i+=3){
    // Up-facing floor is resolved with one supported step, as in ordinary
    // terrain; treating the neighbouring upslope triangle as a wall would
    // refuse the capsule even on the centre of a perfectly clear walkway.
    while(shell.supports[floorRange]&&i>=shell.supports[floorRange][1])floorRange++;
    const support=shell.supports[floorRange];
    if(support&&i>=support[0]&&i<support[1])continue;
    while(shell.stepRisers[riserRange]&&i>=shell.stepRisers[riserRange][1])riserRange++;
    const riser=shell.stepRisers[riserRange];
    // The real upper tread is authoritative; an authored riser that is
    // within the ordinary step limit is not an independent vertical wall.
    if(riser&&i>=riser[0]&&i<riser[1])continue;
    const [a,b,c]=[v(indices[i]),v(indices[i+1]),v(indices[i+2])];
    if(![a,b,c].every(p=>[p.x,p.y,p.z].every(Number.isFinite)))return;
    solids.push({triangle:[a,b,c],
      minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
      minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y),
      minZ:Math.min(a.z,b.z,c.z),maxZ:Math.max(a.z,b.z,c.z)});
  }
  return {
    ground(x:number,z:number,enteredCaveId:string|undefined,reachYM:number):InspectionGround|undefined{
      if(![x,z,reachYM].every(Number.isFinite))return;
      const p=frame.local(x,z),hit=shell.ground(p.acrossM,p.inwardM,enteredCaveId);
      if(!hit)return;
      const h=frame.project(p.acrossM,p.inwardM,hit.heightM).y;
      if(!Number.isFinite(h)||h>reachYM)return;
      return {heightM:h,walkable:true,slope:hit.slope};
    },
    solids(bounds:InspectionBounds,enteredCaveId:string|undefined){
      if(enteredCaveId!==shell.interiorId)return;
      return solids.filter(s=>overlaps(s,bounds));
    },
  };
}
