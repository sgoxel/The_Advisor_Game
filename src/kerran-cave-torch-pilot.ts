import {CAVE_ENTRY_VERSION} from "./cave-mouth-approach.ts";
import {enclosedBakedSurfaceEnergy} from "./enclosed-light-tone.ts";
import {caveFloorAtDepth,type CaveInteriorPlan,type CaveRoom} from "./cave-room-plan.ts";
import type {Geometry} from "./geometry-core.ts";
import type {UndergroundDressingKeepout} from "./underground-themed-dressing.ts";

export const KERRAN_CAVE_TORCH_ID="ADVISOR-0126-KERRAN/COUNTRYSIDE/-151/45/0/ENTRANCE";
const names=["MOUTH","A","B","C","HALL","POCKET-B"] as const;
const targetStations=[5,12.6,20.3,28,35.7,43.4] as const;
const MAX_GAP_M=9.8; // margin below 10 m also covers the native portal projection
const MAX_LAMPS=targetStations.length;
const dirs=[[-1,0],[1,0],[0,-1],[0,1]] as const;
type Point=readonly [x:number,y:number,z:number];
export type KerranTorch=Readonly<{
  id:string;owner:string;stationM:number;wall:Point;head:Point;inward:readonly [number,number];
  cell:readonly [i:number,j:number,di:number,dj:number];
}>;
type OwnerAt=(x:number,z:number)=>string|undefined;
export function kerranTorchKeepout(lamp:KerranTorch):UndergroundDressingKeepout {
  const [x,,z]=lamp.head,[wx,,wz]=lamp.wall;
  return {kind:"light",x0:Math.min(x,wx)-.092,z0:Math.min(z,wz)-.092,x1:Math.max(x,wx)+.092,z1:Math.max(z,wz)+.092};
}

/** Opt-in for one exact stock route. Plan only against the canonical grid;
 * absent cells in the current streamed section are not mounting surfaces. */
export function planKerranCaveTorches(plan:CaveInteriorPlan,cellSize:number,ownerAt:OwnerAt,
  clearsDressing:(rect:UndergroundDressingKeepout)=>boolean){
  if(plan.interiorId!==KERRAN_CAVE_TORCH_ID||plan.recipeVersion!==CAVE_ENTRY_VERSION||
     plan.shape!=="branched-hall"||cellSize!==.5)return;
  const prefix=plan.interiorId+"/INTERIOR/";
  const rooms=names.map(n=>plan.rooms.find(r=>r.id===prefix+n));
  if(!rooms.every((r):r is CaveRoom=>!!r)||rooms[0].id!==plan.entranceId||rooms[3].role!=="junction"||
     rooms.slice(0,-1).some((r,i)=>!plan.links.some(l=>l.from===r.id&&l.to===rooms[i+1].id))||
     rooms.some(r=>Math.abs(r.point[2]-caveFloorAtDepth(r.point[1]))>1e-8))return;
  let total=0;
  const legs=rooms.slice(0,-1).map((a,i)=>{
    const b=rooms[i+1],dx=b.point[0]-a.point[0],dz=b.point[1]-a.point[1],dy=b.point[2]-a.point[2];
    const start=total,length=Math.hypot(dx,dy,dz);total+=length;
    return {a,b,dx,dz,start,length};
  });
  const project=(a:CaveRoom,b:CaveRoom,x:number,z:number)=>{
    const dx=b.point[0]-a.point[0],dz=b.point[1]-a.point[1],d=dx*dx+dz*dz;
    const t=d?Math.max(0,Math.min(1,((x-a.point[0])*dx+(z-a.point[1])*dz)/d)):0;
    return {t,distance:Math.hypot(x-a.point[0]-t*dx,z-a.point[1]-t*dz)};
  };
  if(!Number.isFinite(total)||total<43.5||total>45.5||legs.some(l=>l.length<=0))return;
  const allLinks=plan.links.flatMap(l=>{
    const a=plan.rooms.find(r=>r.id===l.from),b=plan.rooms.find(r=>r.id===l.to);
    return a&&b?[{a,b}]:[];
  });
  if(allLinks.length!==plan.links.length)return;
  const lamps:KerranTorch[]=[],used=new Set<string>();
  const S=cellSize;
  for(const [index,goal] of targetStations.entries()){
    const leg=legs.find(l=>goal<l.start+l.length);
    if(!leg)return;
    const t=(goal-leg.start)/leg.length,x=leg.a.point[0]+t*leg.dx,z=leg.a.point[1]+t*leg.dz;
    const ci=Math.floor(x/S),cj=Math.floor(z/S);
    let best:{score:number;key:string;lamp:KerranTorch}|undefined;
    for(let j=Math.max(0,cj-10);j<=cj+10;j++)for(let i=ci-10;i<=ci+10;i++){
      const cx=(i+.5)*S,cz=(j+.5)*S,owner=ownerAt(cx,cz);
      if(!owner||(owner!==leg.a.id&&owner!==leg.b.id))continue;
      for(const [di,dj] of dirs){
        if(ownerAt(cx+di*S,cz+dj*S))continue;
        const wx=cx+di*S*.5,wz=cz+dj*S*.5;
        const hx=wx-.245*di,hz=wz-.245*dj;
        const nearest=legs.map(l=>({l,...project(l.a,l.b,hx,hz)})).sort((a,b)=>a.distance-b.distance)[0];
        // Stay within the usable warm bounce of the actual route, rather
        // than mounting a lamp on the far outer rim of a wide chamber.
        if(nearest.l!==leg||nearest.distance>4.5||wz<3.9||ownerAt(hx,hz)!==owner)continue;
        const stationM=leg.start+leg.length*nearest.t;
        if(Math.abs(stationM-goal)>1.0||stationM<=leg.start||stationM>=leg.start+leg.length||
          allLinks.some(l=>project(l.a,l.b,hx,hz).distance<.63))continue;
        const key=[i,j,di,dj].join("/");
        if(used.has(key))continue;
        const score=Math.abs(stationM-goal)*2.6+nearest.distance;
        if(!best||score<best.score){
          const y=caveFloorAtDepth(hz)+1.77;
          const lamp:KerranTorch={id:plan.interiorId+"/torch-pilot-v1/"+index,owner,stationM,
            head:[hx,y,hz],wall:[wx,y-.45,wz],inward:[-di,-dj],cell:[i,j,di,dj]};
          if(clearsDressing(kerranTorchKeepout(lamp)))best={score,key,lamp};
        }
      }
    }
    if(!best)return;
    lamps.push(best.lamp);used.add(best.key);
  }
  const gaps=[0,...lamps.map(q=>q.stationM),total].slice(1).map((v,i)=>v-(i?lamps[i-1].stationM:0));
  if(lamps.length!==MAX_LAMPS||gaps.some(g=>g<=0||g>MAX_GAP_M))return;
  return {lamps,total,owners:new Set(rooms.map(r=>r.id))};
}

/** One batched upright flame, dark iron cup and straight wall bracket.
 * Alpha is emission, not transparency. This mesh is never fed to contact. */
export function bakeKerranCaveTorches(base:Geometry,lamps:readonly KerranTorch[],allowed:OwnerAt):Geometry{
  const p:number[]=[],n:number[]=[],c:number[]=[],idx:number[]=[];
  const stone=new Uint8Array(base.colors);
  for(let i=0,k=0;i<base.positions.length;i+=3,k+=4){
    const x=base.positions[i],y=base.positions[i+1],z=base.positions[i+2];
    const nx=base.normals[i],ny=base.normals[i+1],nz=base.normals[i+2];
    let glow=0;
    for(const lamp of lamps){
      const dx=lamp.head[0]-x,dy=lamp.head[1]-y,dz=lamp.head[2]-z,d=Math.hypot(dx,dy,dz);
      if(d<.01||d>=4.5||z<3.6||!allowed(x+nx*.035+dx*.006,z+nz*.035+dz*.006))continue;
      // Refuse a ray that cuts through rock, an unloaded section, or the
      // other pocket. The direct baked bounce cannot leak around the bend.
      let visible=true;
      for(let t=.10;t<1;t+=.40/d)if(!allowed(x+dx*t,z+dz*t)){visible=false;break;}
      if(!visible)continue;
      const f=1-d/4.5,lambert=Math.max(0,(dx*nx+dy*ny+dz*nz)/d);
      glow=Math.max(glow,f*f*(.24+.76*lambert)*Math.min(1,(z-3.6)/.6));
    }
    stone[k+3]=Math.round(255*enclosedBakedSurfaceEnergy(138*glow/255));
  }
  function face(a:Point,b:Point,d:Point,color:Point,alpha:number){
    const u=b.map((v,i)=>v-a[i]),v=d.map((q,i)=>q-a[i]);
    const norm=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...norm);
    if(len<1e-8)return;
    const start=(base.positions.length+p.length)/3;
    for(const point of [a,b,d]){p.push(...point);n.push(...norm.map(v=>v/len));c.push(...color,alpha);}
    idx.push(start,start+1,start+2);
  }
  function cone(low:Point,high:Point,rl:number,rh:number,color:Point,alpha:number){
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5,b=(i+1)*Math.PI*2/5;
      const pt=(v:Point,r:number,q:number):Point=>[v[0]+r*Math.cos(q),v[1],v[2]+r*Math.sin(q)];
      const l0=pt(low,rl,a),l1=pt(low,rl,b),h0=pt(high,rh,a),h1=pt(high,rh,b);
      face(l0,h0,l1,color,alpha);face(h0,h1,l1,color,alpha);
    }
  }
  for(const {head:[x,y,z],wall:[wx,wy,wz],inward:[ix,iz]} of lamps){
    cone([wx-ix*.018,wy,wz-iz*.018],[x,y-.12,z],.033,.042,[83,61,41],0);
    cone([x,y-.14,z],[x,y-.035,z],.045,.090,[58,54,49],0);
    cone([x,y-.04,z],[x+ix*.030,y+.18,z+iz*.030],.068,0,[254,144,45],235);
    cone([x+iz*.025,y-.032,z-ix*.025],[x+iz*.018,y+.114,z-ix*.018],.039,0,[255,225,122],255);
  }
  const positions=new Float32Array(base.positions.length+p.length),normals=new Float32Array(base.normals.length+n.length),
    colors=new Uint8Array(stone.length+c.length),indices=new Uint32Array(base.indices.length+idx.length);
  positions.set(base.positions);positions.set(p,base.positions.length);
  normals.set(base.normals);normals.set(n,base.normals.length);
  colors.set(stone);colors.set(c,stone.length);
  indices.set(base.indices);indices.set(idx,base.indices.length);
  return {...base,positions,normals,colors,indices};
}
