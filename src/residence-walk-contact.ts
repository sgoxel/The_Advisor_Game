import type { InspectionBounds, InspectionSolid } from "./inspection-contact.ts";
import type { InspectionGround, InspectionPoint } from "./inspection-locomotion.ts";
import { residenceFootSupport } from "./residence-foot-support.ts";
import { buildResidenceShellMesh } from "./residence-shell-mesh.ts";
import {residenceDoorPartitions,residenceDoorFloorYM,type planResidenceShell} from "./residence-shell.ts";
import {roomDoorPoint} from "./residence-door-frame.ts";
import {rotateRoomLeaf} from "./residence-door-hinge.ts";

type Shell=NonNullable<ReturnType<typeof planResidenceShell>>;
type Transform=Readonly<{
  project(x:number,z:number,y:number):InspectionPoint;
  local(x:number,z:number):{acrossM:number;inwardM:number};
}>;
const flat=(heightM:number):InspectionGround=>({heightM,walkable:true,slope:0});
const overlaps=(a:InspectionBounds,b:InspectionBounds)=>
  a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ;

/** One exact, open, authoritative house. Unlifted collision triangles come from
 * the same authored envelope as the renderer. The game supplies ownership. */
export function buildResidenceWalkContact(shell:Shell,floorYM:number,transform:Transform,roomDoorAngle?:(doorKey:string)=>number,outerWallsFromFacade:boolean|"left"=false,extraSolids?:(bounds:InspectionBounds)=>readonly InspectionSolid[]){
  if((shell.storeys<2&&!shell.roomPlan)||!Number.isFinite(floorYM))return;
  const mesh=buildResidenceShellMesh(shell,transform.project,0,outerWallsFromFacade);
  if(!mesh)return;
  const {geometry:g}=mesh,solids:Array<InspectionSolid & {roomDoorKey?:string}>=[];
  const v=(i:number)=>({x:g.positions[i*3],y:g.positions[i*3+1],z:g.positions[i*3+2]});
  for(let i=0;i<g.indices.length;i+=3){
    const [a,b,c]=[v(g.indices[i]),v(g.indices[i+1]),v(g.indices[i+2])];
    const roomDoorKey=mesh.roomLeaves.find(leaf=>i>=leaf.start&&i<leaf.end)?.doorKey;
    solids.push({triangle:[a,b,c],roomDoorKey,
      minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
      minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y),
      minZ:Math.min(a.z,b.z,c.z),maxZ:Math.max(a.z,b.z,c.z)});
  }
  const pivots=new Map(residenceDoorPartitions(shell).map(p=>{const q=roomDoorPoint(p,p.opening.left,0),y=residenceDoorFloorYM(shell,p)!;return [p.doorKey,transform.project(q.x,q.z,y)] as const;}));
  const origin=transform.project(0,0,0),across=transform.project(1,0,0),depth=transform.project(0,1,0);
  // Match angle orientation even with a test or room using a non-reflected basis.
  const rotationSign=(across.x-origin.x)*(depth.z-origin.z)-(across.z-origin.z)*(depth.x-origin.x)<0?1:-1;
  const moved=new Map<typeof solids[number],{angle:number;solid:InspectionSolid}>();
  const rotated=(s:typeof solids[number]):InspectionSolid=>{
    const angle=s.roomDoorKey?roomDoorAngle?.(s.roomDoorKey)??0:0;
    const pivot=s.roomDoorKey?pivots.get(s.roomDoorKey):undefined;
    if(!angle||!Number.isFinite(angle)||!pivot||!s.triangle)return s;
    const old=moved.get(s);
    if(old?.angle===angle)return old.solid;
    const [a,b,c]=s.triangle.map(p=>rotateRoomLeaf(p,pivot,angle*rotationSign));
    const solid:InspectionSolid={triangle:[a,b,c],minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
      minY:s.minY,maxY:s.maxY,minZ:Math.min(a.z,b.z,c.z),maxZ:Math.max(a.z,b.z,c.z)};
    moved.set(s,{angle,solid});return solid;
  };
  const [left,near,right,far]=shell.floors[0].panels[0];
  return {
    ground(x:number,z:number,radiusM:number,maxHeightM:number|undefined):{owned:true;hit?:InspectionGround}|undefined{
      if(!Number.isFinite(maxHeightM)||radiusM<=0||!Number.isFinite(radiusM))return;
      const {acrossM:a,inwardM:b}=transform.local(x,z);
      if(![a,b].every(Number.isFinite)||a<left||a>right||b<=near+.012||b>far)return;
      const maxYM=maxHeightM!-floorYM;
      let best=residenceFootSupport(shell,a,b,{minYM:0,maxYM});
      for(const stair of shell.stairs){
        if(a<stair.opening[0]||a>stair.opening[2])continue;
        // A square capsule swept at arbitrary yaw protrudes at most sqrt(2)
        // radii. Catch the next reachable tread before touching its riser.
        const lead=radiusM*Math.SQRT2+.017;
        for(const step of stair.steps){
          if(step.yM>maxYM||step.yM<=(best??-Infinity))continue;
          if(b+lead>=step.tread[1]&&b<=step.tread[3])best=step.yM;
        }
        // The upper landing's nosing is a step too. Only admit it from the
        // end of its own run and within the caller's reachable height.
        const floor=shell.floors[stair.toLevel].yM;
        if(b<stair.endZM&&b+lead>=stair.endZM&&floor<=maxYM&&floor>(best??-Infinity))best=floor;
      }
      return {owned:true,hit:best===undefined?undefined:flat(floorYM+best)};
    },
    solids(bounds:InspectionBounds){
      const hits:InspectionSolid[]=[];
      for(const s of solids){const actual=rotated(s);if(overlaps(actual,bounds))hits.push(actual);}
      for(const extra of extraSolids?.(bounds)??[])hits.push(extra);
      return hits;
    },
  };
}