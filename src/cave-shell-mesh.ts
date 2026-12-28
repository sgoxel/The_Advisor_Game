import {CAVE_NATIVE_SURFACE_PALETTE} from "./cave-surface-palette.ts";
import { mossRockTone, mossRoofRelief, isMossVisualPilot, mossTorchEnergy, MOSS_TORCH, mossWallCrownOffset, mossVaultShoulder, mossNaturalRibs } from "./moss-cave-visual.ts";
import type {Geometry,StructureSurfaceRange} from "./geometry-core.ts";
import {caveFloorAtDepth as floor,CAVE_FLOOR_GRADE,type CaveInteriorPlan,type CaveRoom,type CaveLink} from "./cave-room-plan.ts";

export const CAVE_CELL_M=.5;
const MAX_CELLS=24_000;
type Point=readonly [x:number,y:number,z:number];
type Cell=Readonly<{i:number;j:number;owner:string}>;
export type CaveShellStairProfile=Readonly<{stepsEndM:number; heightM(inwardM:number):number; slope(inwardM:number):number;
  roofOpening?:Readonly<{halfWidthM:number;endM:number}>}>;
type Link=Readonly<{plan:CaveLink;a:CaveRoom;b:CaveRoom;length2:number}>;
const key=(i:number,j:number)=>i+"/"+j;

/** Rasterise the bounded union of chamber and connector footprints into one
 * continuous local metric shell. The same cells own the rendered floor and
 * its support; a loaded region emits frontier walls, not imaginary ground. */
export function buildCaveShell(plan:CaveInteriorPlan,activeSectionIds:readonly string[], stair?:CaveShellStairProfile){
  if(stair&&(!Number.isFinite(stair.stepsEndM)||stair.stepsEndM<=0||stair.stepsEndM>7||stair.stepsEndM%CAVE_CELL_M!==0))return;
  if(stair?.roofOpening&&(![stair.roofOpening.halfWidthM,stair.roofOpening.endM].every(Number.isFinite)||
     stair.roofOpening.halfWidthM<=0||stair.roofOpening.halfWidthM>1.55||
     stair.roofOpening.endM<=0||stair.roofOpening.endM>stair.stepsEndM||stair.roofOpening.endM%CAVE_CELL_M!==0))return;
  if(!plan.interiorId||plan.rooms.length<2||plan.rooms.length>9||!activeSectionIds.includes(plan.entranceId))return;
  const rooms=new Map(plan.rooms.map(r=>[r.id,r]));
  const links:Link[]=[];
  for(const link of plan.links){
    const a=rooms.get(link.from),b=rooms.get(link.to);
    if(!a||!b||!Number.isFinite(link.widthM)||link.widthM<=0)return;
    const length2=(b.point[0]-a.point[0])**2+(b.point[1]-a.point[1])**2;
    if(length2<=0)return;
    links.push({plan:link,a,b,length2});
  }
  if(!plan.rooms.every(r=>r.radiusM>0&&r.clearanceM>=2.1&&[...r.point,r.radiusM,r.clearanceM].every(Number.isFinite)))return;
  const entrance=rooms.get(plan.entranceId);
  if(!entrance||entrance.point[0]!==0||entrance.point[1]!==0)return;
  const visualPilot=isMossVisualPilot(plan.interiorId,!!stair);
  const torchY=visualPilot?(stair?.heightM(MOSS_TORCH.z)??floor(MOSS_TORCH.z))+MOSS_TORCH.aboveFloor:0;
  const S=CAVE_CELL_M;
  const i0=Math.floor(Math.min(...plan.rooms.map(r=>r.point[0]-r.radiusM))/S),
        i1=Math.ceil(Math.max(...plan.rooms.map(r=>r.point[0]+r.radiusM))/S),
        j1=Math.ceil(Math.max(...plan.rooms.map(r=>r.point[1]+r.radiusM))/S);
  if(i1<=i0||j1<=0||(i1-i0)*j1>MAX_CELLS)return;
  const active=new Set(activeSectionIds),loaded=new Map<string,Cell>();
  function nearestBoundary(x:number,z:number,distanceOnly:true):number;
  function nearestBoundary(x:number,z:number,distanceOnly:false):string|undefined;
  function nearestBoundary(x:number,z:number,distanceOnly:boolean){
    let best=Infinity,owner:string|undefined;
    const consider=(distance:number,id:string)=>{
      if(distance<best){best=distance;owner=id;}
    };
    for(const r of plan.rooms)consider(Math.hypot(x-r.point[0],z-r.point[1])-r.radiusM,r.id);
    for(const {plan:edge,a,b,length2} of links){
      const dx=b.point[0]-a.point[0], dz=b.point[1]-a.point[1],
        t=Math.max(0,Math.min(1,((x-a.point[0])*dx+(z-a.point[1])*dz)/length2));
      consider(Math.hypot(x-(a.point[0]+t*dx),z-(a.point[1]+t*dz))-edge.widthM/2,t<.5?a.id:b.id);
    }
    return distanceOnly?best:best<=0?owner:undefined;
  }
  const nearestOwner=(x:number,z:number)=>nearestBoundary(x,z,false);
  for(let j=0;j<j1;j++)for(let i=i0;i<i1;i++){
    const owner=nearestOwner((i+.5)*S,(j+.5)*S);
    if(owner&&active.has(owner))loaded.set(key(i,j),{i,j,owner});
  }
  if(!loaded.size)return;
  const positions:number[]=[],normals:number[]=[],indices:number[]=[],colors:number[]=[],supports:StructureSurfaceRange[]=[];
  const stepRisers:StructureSurfaceRange[]=[];
  const rowFloor=(row:number,inwardM:number)=>stair?stair.heightM(row*S<stair.stepsEndM?(row+.5)*S:inwardM):floor(inwardM);
  const floorColor=CAVE_NATIVE_SURFACE_PALETTE.floor,rockColor=CAVE_NATIVE_SURFACE_PALETTE.wall,roofColor=CAVE_NATIVE_SURFACE_PALETTE.roof;
  const quad=(a:Point,b:Point,c:Point,d:Point,color:readonly number[],support=false)=>{
    const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);
    if(len<=1e-8)return;
    const offset=positions.length/3,start=indices.length;
    for(const p of [a,b,c,d]){
      positions.push(...p);normals.push(...n.map(q=>q/len));
      if(!visualPilot){colors.push(...color);continue;}
      const distance=p[1]-(stair?.heightM(p[2])??floor(p[2]));
      const tone=mossRockTone(p[0],p[1],p[2],distance,color===floorColor?"floor":color===roofColor?"roof":"wall");
      const glow=mossTorchEnergy(...p,n[0]/len,n[1]/len,n[2]/len,torchY);
      const warmth=[130,91,52];
      colors.push(...color.slice(0,3).map((c,i)=>Math.max(0,Math.min(255,Math.round(c+tone+glow*warmth[i])))),128+Math.round(127*glow));
    }
    indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
    if(support)supports.push([start,indices.length]);
  };
  const halls=plan.rooms.filter(r=>r.role==="hall");
  const ceiling=(x:number,z:number,base:number)=>base+2.45+halls.reduce((best,r)=>{
    const d=Math.hypot(x-r.point[0],z-r.point[1]);
    return Math.max(best,Math.max(0,1-d/(r.radiusM+1))*(r.clearanceM-2.45));
  },0)+(visualPilot?mossRoofRelief(x,z):0);
  // The crown uses the canonical full footprint, not streamed ownership.
  // A wall and ceiling sharing a corner therefore never split when a room loads.
  const crownOffsets=new Map<string,readonly [number,number]>();
  const crown=(x:number,z:number,base:number):Point=>{
    const h=ceiling(x,z,base);
    if(!visualPilot||z<=14)return [x,h,z];
    const edge=nearestBoundary(x,z,true);
    const ribs=halls.reduce((v,r)=>Math.max(v,mossNaturalRibs(x,z,r.point[0],r.point[1],r.radiusM)),0);
    const vault=Math.max(base+2.32,h+mossVaultShoulder(edge,x,z)-ribs);
    const k=key(x,z);
    let d=crownOffsets.get(k);
    if(!d){
      const between=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([a,b])=>!!nearestOwner(x+a*S*.5,z+b*S*.5));
      const outer=between.some(Boolean)&&between.some(s=>!s);
      const probe=(p:number,q:number)=>nearestBoundary(p,q,true);
      d=outer?mossWallCrownOffset(x,z,probe):[0,0];
      crownOffsets.set(k,d);
    }
    return [x+d[0],vault,z+d[1]];
  };
  let frontierFaces=0;
  for(const {i,j} of loaded.values()){
    const x=i*S,z=j*S,X=x+S,Z=z+S;
    const low=rowFloor(j,z),high=rowFloor(j,Z);
    if(!Number.isFinite(low)||!Number.isFinite(high))return;
    const a:Point=[x,low,z],b:Point=[X,low,z],c:Point=[X,high,Z],d:Point=[x,high,Z],
      e=crown(x,z,low),f=crown(X,z,low),g=crown(X,Z,high),h=crown(x,Z,high);
    // The actual surface shaft is open above its descending treads. Keep
    // every floor and side wall; only omit roof cells wholly inside the
    // admitted stair opening, leaving the covered landing and tunnel intact.
    const opening=stair?.roofOpening,openRoof=Boolean(opening&&z>=0&&Z<=opening.endM&&
      x>=-opening.halfWidthM&&X<=opening.halfWidthM);
    quad(a,d,c,b,floorColor,true);if(!openRoof)quad(e,f,g,h,roofColor);
    if(stair&&loaded.has(key(i,j-1))){
      const above=rowFloor(j-1,z);
      if(above>low+1e-8){
        const start=indices.length;
        quad(a,b,[X,above,z],[x,above,z],rockColor);
        if(indices.length>start)stepRisers.push([start,indices.length]);
        if(!openRoof)quad(e,[x,ceiling(x,z,above),z],[X,ceiling(X,z,above),z],f,roofColor);
      }
    }
    const wall=(di:number,dj:number,points:readonly [Point,Point,Point,Point])=>{
      if(!loaded.has(key(i+di,j+dj))){
        if(j+dj>=0&&nearestOwner((i+di+.5)*S,(j+dj+.5)*S))frontierFaces++;
        quad(...points,rockColor);
      }
    };
    wall(-1,0,[a,e,h,d]);wall(1,0,[b,c,g,f]);wall(0,1,[d,h,g,c]);
    if(j!==0||Math.abs((i+.5)*S)>entrance.radiusM)wall(0,-1,[a,b,f,e]);
  }
  const geometry:Geometry={positions:Float32Array.from(positions),normals:Float32Array.from(normals),
    colors:Uint8Array.from(colors),indices:Uint32Array.from(indices)};

  return {
    interiorId:plan.interiorId,geometry,supports,stepRisers,frontierFaces,cellCount:loaded.size,
    // Canonical half-metre grid support and loaded real wall evidence. A
    // front face between two native cells only exists while one is unloaded.
    nativeCellOwner(x:number,z:number){
      const i=Math.floor(x/S),j=Math.floor(z/S);
      return j>=0?nearestOwner((i+.5)*S,(j+.5)*S):undefined;
    },
    // Dungeon fixtures have their own explicit native-wall receipt; ordinary
    // cave/mine callers keep their original non-stepped wall policy below.
    loadedDungeonWall(i:number,j:number,di:number,dj:number){
      if(!stair||j<0||Math.abs(di)+Math.abs(dj)!==1||(j===0&&dj===-1))return;
      const cell=loaded.get(key(i,j));
      if(cell&&!nearestOwner((i+di+.5)*S,(j+dj+.5)*S))return cell.owner;
    },
    loadedNativeWall(i:number,j:number,di:number,dj:number){
      if(stair||j<0||Math.abs(di)+Math.abs(dj)!==1||(j===0&&dj===-1))return;
      const cell=loaded.get(key(i,j));
      if(cell&&!nearestOwner((i+di+.5)*S,(j+dj+.5)*S))return cell.owner;
    },
    /** Caller supplies explicit entered cave identity; outdoor terrain, fog,
     * or a close map-marker projection cannot select this floor by height. */
    ground(x:number,z:number,enteredCaveId:string|undefined){
      if(enteredCaveId!==plan.interiorId||![x,z].every(Number.isFinite)||z<0)return;
      const cell=loaded.get(key(Math.floor(x/S),Math.floor(z/S)));
      if(!cell)return;
      return {owner:cell.owner,heightM:stair?stair.heightM(z):floor(z),slope:stair?stair.slope(z):CAVE_FLOOR_GRADE};
    },
  };
}
