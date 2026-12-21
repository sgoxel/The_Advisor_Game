import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import type {planResidenceShell} from "./residence-shell.ts";
import type {ResidenceEntryWorldPoint} from "./residence-entry-placement.ts";

type Shell=NonNullable<ReturnType<typeof planResidenceShell>>;
type Point=readonly [x:number,y:number,z:number];
export type RoomLeafRange = Readonly<{doorKey:string;start:number;end:number}>;
const LEAF=[108,72,49,255];
const FLOOR=[153,120,83,255], WALL=[178,172,149,255], CEILING=[153,148,130,255], STAIR=[124,90,61,255];
export function buildResidenceShellMesh(
 shell:Shell, project:(x:number,z:number,y:number)=>ResidenceEntryWorldPoint,
 groundFloorRenderLiftM=0,
 outerWallsFromFacade=false,
):{geometry:Geometry; supports:readonly StructureSurfaceRange[];roomLeaves:readonly RoomLeafRange[]}|undefined{
 const a0=project(0,0,0),px=project(1,0,0),pz=project(0,1,0);
 const orientation=(px.x-a0.x)*(pz.z-a0.z)-(px.z-a0.z)*(pz.x-a0.x);
 if(!Number.isFinite(orientation)||orientation===0)return;
 const reflected=orientation<0;
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],supports:StructureSurfaceRange[]=[],roomLeaves:RoomLeafRange[]=[];
 const quad=(points:readonly Point[],rgb:readonly number[],support=false)=>{
    const [a,b,c,d]=points.map(([x,y,z])=>project(x,z,y));
    const u=[b.x-a.x,b.y-a.y,b.z-a.z],v=[c.x-a.x,c.y-a.y,c.z-a.z];
    let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n);
    if(!Number.isFinite(len)||len<1e-9)throw new RangeError("Degenerate home plane");
    const flip=reflected;
    if(support&&(flip?-n[1]:n[1])<=0)throw new RangeError("Invalid home tread orientation");
    if(flip)n=n.map(x=>-x);
    const k=positions.length/3,start=indices.length;
    for(const p of [a,b,c,d]){
      positions.push(p.x,p.y,p.z);normals.push(...n.map(x=>x/len));colors.push(...rgb);
    }
    indices.push(...(flip?[k,k+2,k+1,k,k+3,k+2]:[k,k+1,k+2,k,k+2,k+3]));
    if(support)supports.push([start,indices.length]);
 };
 const box=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,rgb:readonly number[],support=false)=>{
    if(!(x2>x1&&y2>y1&&z2>z1))return;
    const a:Point=[x1,y1,z1],b:Point=[x2,y1,z1],c:Point=[x2,y1,z2],d:Point=[x1,y1,z2],
          e:Point=[x1,y2,z1],f:Point=[x2,y2,z1],g:Point=[x2,y2,z2],h:Point=[x1,y2,z2];
    quad([e,h,g,f],rgb,support);
    quad([a,b,c,d],rgb);
    quad([a,e,f,b],rgb);quad([b,f,g,c],rgb);quad([c,g,h,d],rgb);quad([d,h,e,a],rgb);
 };
 try {
   if(!Number.isFinite(groundFloorRenderLiftM)||groundFloorRenderLiftM<0||groundFloorRenderLiftM>.04)return;
   for(const floor of shell.floors)for(const [x1,z1,x2,z2] of floor.panels){
     const surface=floor.yM+(floor.level===0?groundFloorRenderLiftM:0);
     box(x1,floor.yM-shell.slabThicknessM,z1,x2,surface,z2,FLOOR,true);
   }
   for(const flight of shell.stairs)for(const step of flight.steps){
     const [x1,z1,x2,z2]=step.tread;
     // A riser, not a full-height invisible block; overlaps the lower tread
     // slightly so a thin seam never becomes an unsupported foot cell.
     box(x1,step.yM-flight.riseM-.012,z1,x2,step.yM,z2,STAIR,true);
   }
   for(const [x1,z1,x2,z2] of shell.ceiling.panels)
     box(x1,shell.ceiling.yM,z1,x2,shell.ceiling.yM+shell.slabThicknessM,z2,CEILING);
   for(const [x1,z1,x2,z2] of outerWallsFromFacade?[]:shell.walls){
     let x0=Math.min(x1,x2),x=Math.max(x1,x2),z0=Math.min(z1,z2),z=Math.max(z1,z2);
     if(x===x0){x0-=.04;x+=.04}
     if(z===z0){z0-=.04;z+=.04}
     box(x0,0,z0,x,shell.ceiling.yM,z,WALL);
   }
   const w=shell.floors[0].panels[0][2];
   for(const partition of shell.roomPlan?.partitions??[]){
     const {z,opening:{left,right,height}}=partition,y=shell.ceiling.yM;
     box(-w,0,z-.06,left,y,z+.06,WALL);
     box(right,0,z-.06,w,y,z+.06,WALL);
     box(left,height,z-.06,right,y,z+.06,WALL);
     const start=indices.length;
     box(left,0,z-.04,right,height,z+.04,LEAF);
     roomLeaves.push({doorKey:partition.doorKey,start,end:indices.length});
   }
 } catch(error){if(error instanceof RangeError)return undefined;throw error;}
 return {geometry:{positions:Float32Array.from(positions),indices:Uint32Array.from(indices),
   colors:Uint8Array.from(colors),normals:Float32Array.from(normals)},supports,roomLeaves};
}
