import {uncoveredResidenceFrontSkin} from "./residence-facade-skin.ts";
import type {WallRect} from "./residence-window-plan.ts";
import {roomDoorRect} from "./residence-door-frame.ts";
import {WORLD_SURFACE} from "./world-metal.ts";
import type {ResidenceLivedInPlan,FurnitureBox} from "./residence-lived-in-plan.ts";
import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import {residenceDoorPartitions,residenceDoorFloorYM,type planResidenceShell} from "./residence-shell.ts";
import type {ResidenceEntryPlan} from "./residence-entry-plan.ts";
import type {ResidenceEntryWorldPoint} from "./residence-entry-placement.ts";

type Shell=NonNullable<ReturnType<typeof planResidenceShell>>;
type Point=readonly [x:number,y:number,z:number];
export type RoomLeafRange = Readonly<{doorKey:string;start:number;end:number}>;
const LEAF=[108,72,49,WORLD_SURFACE.doorWood];
const STAIR=[124,90,61,WORLD_SURFACE.wood];
type Finish=Readonly<{floor:ResidenceEntryPlan["floor"]["material"];wall:ResidenceEntryPlan["wallFinish"]|"masonry"}>;
export function buildResidenceShellMesh(
 shell:Shell, project:(x:number,z:number,y:number)=>ResidenceEntryWorldPoint,
 groundFloorRenderLiftM=0,
 outerWallsFromFacade:boolean|"left"=false,
 livedIn?:ResidenceLivedInPlan,
 finish:Finish={floor:"plank",wall:"limewash"},
 frontFacadeCoverage?:readonly WallRect[],
):{geometry:Geometry; supports:readonly StructureSurfaceRange[];ceilingUndersides:readonly StructureSurfaceRange[];roomLeaves:readonly RoomLeafRange[]}|undefined{
 // The existing seeded plan already authored plank/flagstone and
 // timber/limewash choices, but the renderer previously ignored them.
 const plank=livedIn||finish.floor==="plank";
 const FLOOR=plank?[153,120,83,WORLD_SURFACE.floorPlank]:[149,140,122,WORLD_SURFACE.flagstone];
 const WALL=finish.wall==="masonry"?[157,149,134,WORLD_SURFACE.stone]:finish.wall==="timber"?[159,132,100,WORLD_SURFACE.wood]:[178,172,149,WORLD_SURFACE.plaster];
 const CEILING=finish.wall==="masonry"?[123,119,108,WORLD_SURFACE.ceilingStone]:finish.wall==="timber"?[135,113,88,WORLD_SURFACE.ceilingWood]:[153,148,130,WORLD_SURFACE.ceilingPlaster];
 const a0=project(0,0,0),px=project(1,0,0),pz=project(0,1,0);
 const orientation=(px.x-a0.x)*(pz.z-a0.z)-(px.z-a0.z)*(pz.x-a0.x);
 if(!Number.isFinite(orientation)||orientation===0)return;
 const reflected=orientation<0;
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[],supports:StructureSurfaceRange[]=[],ceilingUndersides:StructureSurfaceRange[]=[],roomLeaves:RoomLeafRange[]=[];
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
 const box=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,rgb:readonly number[],support=false,slab=false,ceiling=false,undersideRGB=rgb)=>{
    if(!(x2>x1&&y2>y1&&z2>z1))return;
    const a:Point=[x1,y1,z1],b:Point=[x2,y1,z1],c:Point=[x2,y1,z2],d:Point=[x1,y1,z2],
          e:Point=[x1,y2,z1],f:Point=[x2,y2,z1],g:Point=[x2,y2,z2],h:Point=[x1,y2,z2];
    quad([e,h,g,f],rgb,support);
    const underside=indices.length;quad([a,b,c,d],undersideRGB);
    if(ceiling)ceilingUndersides.push([underside,indices.length]);
    if(slab&&z1===0&&frontFacadeCoverage){
      for(const r of uncoveredResidenceFrontSkin({left:x1,right:x2,bottom:y1,top:y2},frontFacadeCoverage))
        quad([[r.left,r.bottom,z1],[r.left,r.top,z1],[r.right,r.top,z1],[r.right,r.bottom,z1]],rgb);
    }else quad([a,e,f,b],rgb);
    quad([b,f,g,c],rgb);quad([c,g,h,d],rgb);quad([d,h,e,a],rgb);
 };
 try {
   if(!Number.isFinite(groundFloorRenderLiftM)||groundFloorRenderLiftM<0||groundFloorRenderLiftM>.04)return;
   for(const floor of shell.floors)for(const [x1,z1,x2,z2] of floor.panels){
     const surface=floor.yM+(floor.level===0?groundFloorRenderLiftM:0);
     box(x1,floor.yM-shell.slabThicknessM,z1,x2,surface,z2,FLOOR,true,true,false,floor.level>0?CEILING:FLOOR);
   }
   for(const flight of shell.stairs)for(const step of flight.steps){
     const [x1,z1,x2,z2]=step.tread;
     // A riser, not a full-height invisible block; overlaps the lower tread
     // slightly so a thin seam never becomes an unsupported foot cell.
     box(x1,step.yM-flight.riseM-.012,z1,x2,step.yM,z2,STAIR,true);
   }
   for(const [x1,z1,x2,z2] of shell.ceiling.panels)
     box(x1,shell.ceiling.yM,z1,x2,shell.ceiling.yM+shell.slabThicknessM,z2,CEILING,false,true,true);
   for(const [x1,z1,x2,z2] of outerWallsFromFacade===true?[]:shell.walls){
     if(outerWallsFromFacade==="left"&&x1===shell.floors[0].panels[0][0]&&x2===x1)continue;
     let x0=Math.min(x1,x2),x=Math.max(x1,x2),z0=Math.min(z1,z2),z=Math.max(z1,z2);
     if(x===x0){x0-=.04;x+=.04}
     if(z===z0){z0-=.04;z+=.04}
     box(x0,0,z0,x,shell.ceiling.yM,z,WALL);
   }
   const w=shell.floors[0].panels[0][2],divider=shell.roomPlan?.divider;
   const firstRoof=shell.floors[1]?shell.floors[1].yM-shell.slabThicknessM:shell.ceiling.yM;
   if(divider)box(divider[0],0,divider[1],divider[2],firstRoof,divider[3],WALL);
   for(const wall of shell.roomPlan?.solidWalls??[])box(wall[0],0,wall[1],wall[2],firstRoof,wall[3],WALL);
   if(shell.upperRoomPlan?.solidWalls?.length&&shell.floors[1])for(const wall of shell.upperRoomPlan.solidWalls)box(wall[0],shell.floors[1].yM,wall[1],wall[2],shell.ceiling.yM,wall[3],WALL);
   for(const [level,programme] of (shell.fortificationRoomPlans??[]).entries()){
     const floor=shell.floors[level],next=shell.floors[level+1],roof=next?next.yM-shell.slabThicknessM:shell.ceiling.yM;
     for(const wall of programme.solidWalls??[])box(wall[0],floor.yM,wall[1],wall[2],roof,wall[3],WALL);
   }
   for(const partition of residenceDoorPartitions(shell)){
     const {opening:{left,right,height}}=partition,floorYM=residenceDoorFloorYM(shell,partition);
     if(floorYM===undefined)return;
     const nextFloor=shell.floors[partition.floor+1],y=nextFloor?nextFloor.yM-shell.slabThicknessM:shell.ceiling.yM;
     if(y-floorYM<height+.10)return;
     if(partition.axis==="x"&&!partition.span)return;
     const [startX,endX]=partition.span??[-w,w];
     if(partition.axis==="x"&&(![startX,endX,left,right,partition.z].every(Number.isFinite)||startX>left||endX<right||left>=right))return;
     const doorBox=(a:number,b:number,thick:number,low:number,high:number,rgb:readonly number[])=>{
       const r=roomDoorRect(partition,a,b,-thick,thick);box(r[0],low,r[1],r[2],high,r[3],rgb);
     };
     const wallHalf=shell.fortificationRoomPlans?.length?.11:.06;
     doorBox(startX,left,wallHalf,floorYM,y,WALL);
     doorBox(right,endX,wallHalf,floorYM,y,WALL);
     doorBox(left,right,wallHalf,floorYM+height,y,WALL);
     const start=indices.length;
     doorBox(left,right,.04,floorYM,floorYM+height,LEAF);
     roomLeaves.push({doorKey:partition.doorKey,start,end:indices.length});
   }
   if(shell.butcherFixtures?.length)for(const f of shell.butcherFixtures){
     const [l,b,n,r,t,z]=f.box,wood=[129,91,56,WORLD_SURFACE.wood],trim=[169,137,91,WORLD_SURFACE.wood],stone=[151,146,132,WORLD_SURFACE.stone];
     if(f.kind==="counter"){
       box(l,t-.15,n,r,t,z,stone);
       for(const x of [l+.055,r-.145])for(const zz of [n+.055,z-.145])box(x,b,zz,x+.09,t-.15,zz+.09,wood);
       box(l+.06,b+.24,n+.06,r-.06,b+.32,z-.06,wood);
     }else if(f.kind==="block"){
       box(l,b,n,r,t-.13,z,wood);
       box(l-.02,t-.13,n-.02,r+.02,t,z+.02,trim);
       for(const y of [b+.18,b+.52])box(l-.015,y,n-.015,r+.015,y+.055,z+.015,stone);
     }else{
       for(const x of [l,r-.10])for(const zz of [n,z-.10])box(x,b,zz,x+.10,t,zz+.10,wood);
       for(const y of [b+.36,b+.94,t-.08])box(l,y,n,r,y+.08,z,trim);
       // Grounded stock boxes on the lower shelf, leaving a discernible rack silhouette.
       box(l+.10,b+.44,n+.35,r-.10,b+.74,n+.91,wood);
       box(l+.10,b+.44,z-.92,r-.10,b+.74,z-.35,wood);
     }
   }
   if(shell.forgeFixtures?.length)for(const item of shell.forgeFixtures){
     const [l,b,n,r,t,z]=item.box,wood=[129,91,56,WORLD_SURFACE.wood],iron=[75,77,76,64],charcoal=[50,47,43,WORLD_SURFACE.stone];
     if(item.kind==="anvil"){
       const mx=(l+r)*.5,mz=(n+z)*.5;
       box(mx-.32,b,mz-.32,mx+.32,b+.49,mz+.32,wood);
       box(mx-.35,b+.49,mz-.29,mx+.35,b+.57,mz+.29,iron);
       box(mx-.19,b+.57,mz-.18,mx+.19,t-.13,mz+.18,iron);
       box(l+.13,t-.13,n+.16,r-.12,t,z-.16,iron);
       // Three stepped, narrow horn sections maintain a cheap nondegenerate silhouette.
       box(l+.08,t-.115,mz-.11,l+.13,t-.015,mz+.11,iron);
       box(l+.035,t-.095,mz-.075,l+.08,t-.035,mz+.075,iron);
       box(l,t-.08,mz-.04,l+.035,t-.05,mz+.04,iron);
     }else if(item.kind==="bench"){
       box(l,t-.12,n,r,t,z,wood);
       for(const x of [l+.055,r-.145])for(const zz of [n+.055,z-.145])box(x,b,zz,x+.09,t-.12,zz+.09,wood);
     }else{
       box(l,b,n,r,b+.12,z,wood);
       for(const x of [l,r-.10])box(x,b+.12,n,x+.10,t,z,wood);
       for(const zz of [n,z-.10])box(l+.10,b+.12,zz,r-.10,t,zz+.10,wood);
       box(l+.10,b+.12,n+.10,r-.10,t-.16,z-.10,charcoal);
     }
   }
   if(shell.watchhouseFixtures?.length)for(const f of shell.watchhouseFixtures){
     const [l,b,n,r,t,z]=f.box,wood=[129,91,56,WORLD_SURFACE.wood],trim=[153,110,69,WORLD_SURFACE.wood];
     if(f.kind==="chest"){box(l,b,n,r,t-.08,z,wood);box(l-.025,t-.08,n-.025,r+.025,t,z+.025,trim);for(const x of [l+.17,r-.22])box(x,b,n-.012,x+.05,t-.08,n,trim);}
     else{box(l,t-.09,n,r,t,z,trim);for(const x of [l+.055,r-.145])for(const zz of [n+.055,z-.145])box(x,b,zz,x+.09,t-.09,zz+.09,wood);}
   }
   if(shell.farmsteadFixtures?.length){
     for(const f of shell.farmsteadFixtures){
       const [l,b,n,r,t,z]=f.box,wood=[129,91,56,WORLD_SURFACE.wood],hay=[183,148,72,WORLD_SURFACE.cloth];
       if(f.kind==="trough"){box(l,b,n,r,b+.13,z,wood);for(const x of [l,r-.10])box(x,b+.13,n,x+.10,t,z,wood);for(const zz of [n,z-.10])box(l,b+.13,zz,r,t,zz+.10,wood);}
       else if(f.kind==="hay"){
         box(l,b,n,r,t-.015,z,hay);
         const rope=[118,93,46,WORLD_SURFACE.cloth];
         for(const x of [l+(r-l)*.25,l+(r-l)*.75]){
           box(x-.025,t-.015,n,x+.025,t,z,rope);
           box(x-.025,b,n-.015,x+.025,t-.015,n,rope);
           box(x-.025,b,z,x+.025,t-.015,z+.015,rope);
         }
       }else{
         box(l,b,n,r,t-.07,z,wood);
         const trim=[153,110,69,WORLD_SURFACE.wood];
         box(l-.02,t-.07,n-.02,r+.02,t,z+.02,trim);
         for(const x of [l,l+(r-l)-.06]){
           box(x,b,n-.015,x+.06,t-.07,n,trim);
           box(x,b,z,x+.06,t-.07,z+.015,trim);
         }
       }
     }
   }
   if(livedIn){
     // Render-only, appended after the original floor support and door ranges.
     const lift=groundFloorRenderLiftM+.003;
     const worn=livedIn.condition==="worn";
     const wood=worn?[112,77,47,WORLD_SURFACE.wood]:[141,97,60,WORLD_SURFACE.wood];
     const end=worn?[153,110,66,WORLD_SURFACE.wood]:[173,127,79,WORLD_SURFACE.wood];
     const furniture=([x,z,X,Z,y]:FurnitureBox,leg:number,top:number)=>{
       box(x,y-top+lift,z,X,y+lift,Z,end);
       for(const a of [x+.045,X-leg-.045]) for(const b of [z+.04,Z-leg-.04])
         box(a,lift,b,a+leg,y-top+lift,b+leg,wood);
     };
     furniture(livedIn.table,.085,.075);
     furniture(livedIn.stool,.063,.065);
     // Thin inlaid floor planks and a low stone wainscot, one existing
     // material and no new draw call. Stone is below the verified windows.
     const {halfWidthM:w,nearM:n,farM:f}=livedIn;
     const pz=n+.43,qz=f-.12;
     for(let i=0;i<22;i++){
       const x=-w+.024+(2*w-.048)*i/22,X=-w+.024+(2*w-.048)*(i+1)/22;
       const bias=((i*17)%7-3)*4;
       quad([[x,lift,pz],[x,lift,qz],[X-.012,lift,qz],[X-.012,lift,pz]],
         [wood[0]+bias,wood[1]+bias,wood[2]+bias,WORLD_SURFACE.wood]);
     }
     const wallX=-w+.014, near=n+.72, far=f-.15;
     for(let row=0;row<4;row++){
       const y=.09+row*.19,Y=y+.165;
       for(let j=0;j<Math.ceil((far-near)/.48)+1;j++){
         const z=Math.max(near,near+(j-(row%2)*.5)*.48),Z=Math.min(far,near+(j+1-(row%2)*.5)*.48-.022);
         if(Z-z<.09)continue;
         const bias=((row*23+j*11)%6-3)*5;
         quad([[wallX,y,z],[wallX,Y,z],[wallX,Y,Z],[wallX,y,Z]],[123+bias,116+bias,101+bias,WORLD_SURFACE.stone]);
       }
     }
   }
 } catch(error){if(error instanceof RangeError)return undefined;throw error;}
 return {geometry:{positions:Float32Array.from(positions),indices:Uint32Array.from(indices),
   colors:Uint8Array.from(colors),normals:Float32Array.from(normals)},supports,ceilingUndersides,roomLeaves};
}
