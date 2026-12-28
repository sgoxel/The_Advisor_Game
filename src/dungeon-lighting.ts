import type {CaveInteriorPlan} from "./cave-room-plan.ts";
import type {buildSunkenStairShell} from "./sunken-stair-plan.ts";
import type {Geometry} from "./geometry-core.ts";
import {MINE_SURFACE_KIND,packedMineSurface,unpackMineSurface} from "./mine-surface-encoding.ts";
import {isMossVisualPilot} from "./moss-cave-visual.ts";
import {enclosedBakedSurfaceEnergy} from "./enclosed-light-tone.ts";

export const MAX_ACTIVE_DUNGEON_LIGHTS=24;
const MAX_PLANNED_DUNGEON_LIGHTS=36,S=.5,RANGE=6.3;
const dirs=[[-1,0],[1,0],[0,-1],[0,1]] as const;
type P=readonly [number,number,number];
type Shell=NonNullable<ReturnType<typeof buildSunkenStairShell>>;
export type DungeonLamp=Readonly<{id:string;owner:string;kind:"aged-iron-sconce"|"sealed-brass-lantern"|"ruined-gate-firebasket";
  cell?:readonly [number,number,number,number];fixtureId?:string;wall:P;head:P;inward:readonly [number,number]}>;
type RoutePoint={owners:readonly [string,string];id:string;x:number;y:number;z:number;edge:string;stationM:number;lengthM:number;from:readonly [number,number];to:readonly [number,number]};
const segmentDistance=(x:number,z:number,a:readonly [number,number],b:readonly [number,number])=>{
 const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l)):0;
 return {t,d:Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)};};
const key=(l:DungeonLamp)=>l.fixtureId??l.cell!.join("/");
export function installedDungeonLamp(shell:Shell,l:DungeonLamp){
 return l.cell?shell.loadedDungeonWall(...l.cell)===l.owner:!!l.fixtureId&&shell.dungeonFixtures?.some(f=>f.id===l.fixtureId&&f.kind==="broken-gateway-jamb"&&f.owner===l.owner);
}
const distance=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

/** Native footprint and static architecture occlusion. This is shared by
 * the planner and baked light; no ray may illuminate through a closed
 * frontier or a solid coffer/jamb. */
function visible(shell:Shell,a:P,b:P,routeProof=false){
 const length=distance(a,b);if(length<.01)return true;
 for(let i=.10;i<length-.08;i+=.30){const t=i/length,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,z=a[2]+(b[2]-a[2])*t;
  const g=shell.ground(x,z,shell.interiorId);if(!g||y<g.heightM+.02||(routeProof&&y>g.heightM+2.42))return false;
  if(shell.dungeonFixtures?.some(f=>Math.abs(x-f.x)<f.width/2&&Math.abs(z-f.z)<f.depth/2&&y>f.y+.015&&y<f.y+f.height))return false;
 }
 return true;
}

/** Plan every actual walking link, not just the main spine. Every dense
 * centreline witness requires a real visible fixture whose projected station
 * is at most 4.4 metres away (with a conservative stair/slope multiplier).
 * The lamp owner must be an endpoint of that edge, so it remains in both
 * endpoint streaming rosters while traversing the actual connection.
 * Overlapping coverage therefore has <= 9m projected gap; room centres,
 * branches, dead-end endpoints, and staircase all participate. */
export function planDungeonLighting(plan:CaveInteriorPlan,shell:Shell){
 const theme=plan.dungeonArchetype;if(!theme||plan.interiorId!==shell.interiorId||isMossVisualPilot(plan.interiorId,true))return;
 const kind:DungeonLamp["kind"]=theme==="sunken-stair"?"aged-iron-sconce":theme==="forgotten-vault"?"sealed-brass-lantern":"ruined-gate-firebasket";
 const map=new Map(plan.rooms.map(r=>[r.id,r])),points:RoutePoint[]=[],routes:{id:string;lengthM:number}[]=[];
 const links=plan.links.map(l=>({l,a:map.get(l.from),b:map.get(l.to)}));if(links.some(q=>!q.a||!q.b))return;
 for(const {l,a,b} of links){const from=[a!.point[0],a!.point[1]] as const,to=[b!.point[0],b!.point[1]] as const;
  const planar=Math.hypot(to[0]-from[0],to[1]-from[1]),lengthM=planar*(Math.min(from[1],to[1])<7.5?1.09:1.008);
  if(!(planar>0))return;routes.push({id:l.id,lengthM});
  const segments=Math.ceil(lengthM/.75);
  for(let i=0;i<=segments;i++){const t=i/segments,x=from[0]+(to[0]-from[0])*t,z=from[1]+(to[1]-from[1])*t;
   const g=shell.ground(x,z,plan.interiorId);if(!g)return;
   points.push({owners:[a!.id,b!.id],id:l.id+"/"+i,x,y:g.heightM+1.52,z,edge:l.id,stationM:t*lengthM,lengthM,from,to});}
 }
 const candidates:DungeonLamp[]=[],minX=Math.floor(Math.min(...plan.rooms.map(r=>r.point[0]-r.radiusM))/S),maxX=Math.ceil(Math.max(...plan.rooms.map(r=>r.point[0]+r.radiusM))/S),maxZ=Math.ceil(Math.max(...plan.rooms.map(r=>r.point[1]+r.radiusM))/S);
 for(let j=0;j<maxZ;j++)for(let i=minX;i<maxX;i++)for(const [di,dj] of dirs){
   const owner=shell.loadedDungeonWall(i,j,di,dj);if(!owner)continue;
   const wx=(i+.5+di*.5)*S,wz=(j+.5+dj*.5)*S,hx=wx-di*.20,hz=wz-dj*.20;
   if(wz<.35||links.some(q=>segmentDistance(hx,hz,[q.a!.point[0],q.a!.point[1]],[q.b!.point[0],q.b!.point[1]]).d<.73))continue;
   const g=shell.ground(hx,hz,plan.interiorId);if(g?.owner!==owner)continue;
   const head:[number,number,number]=[hx,g.heightM+1.82,hz],wall:[number,number,number]=[wx,g.heightM+1.55,wz];
   if(shell.dungeonFixtures?.some(f=>Math.hypot(Math.max(0,Math.abs(hx-f.x)-f.width/2),Math.max(0,Math.abs(hz-f.z)-f.depth/2))<.32&&f.y+f.height>head[1]-.4))continue;
   candidates.push({id:plan.interiorId+"/"+kind+`/${i}/${j}/${di}/${dj}`,owner,kind,head,wall,inward:[-di,-dj],cell:[i,j,di,dj]});
 }
 // A broad gatehouse cannot be lit adequately from its outer rim alone.
 // Its existing physical broken jambs provide two real inner shaft mounts.
 for(const f of shell.dungeonFixtures??[])if(f.kind==="broken-gateway-jamb"){
  const inward=(f.x<0?1:-1) as 1|-1;
  const wx=f.x+inward*.335,hx=wx+inward*.20;
  if(shell.ground(hx,f.z,plan.interiorId)?.owner!==f.owner)continue;
  candidates.push({id:f.id+"/firebasket",fixtureId:f.id,owner:f.owner,kind,
   wall:[wx,f.y+1.55,f.z],head:[hx,f.y+1.82,f.z],inward:[inward,0]});
 }
 function covers(l:DungeonLamp,p:RoutePoint){
  if(!p.owners.includes(l.owner)||Math.abs(segmentDistance(l.head[0],l.head[2],p.from,p.to).t*p.lengthM-p.stationM)>4.35||distance(l.head,[p.x,p.y,p.z])>RANGE-.5)return false;
  return visible(shell,[p.x,p.y,p.z],l.head,true);
 }
 const selected:DungeonLamp[]=[],used=new Set<string>(),covered=new Set<string>();
 const add=(l:DungeonLamp)=>{selected.push(l);used.add(key(l));for(const p of points)if(covers(l,p))covered.add(p.id);};
 for(const p of points){if(covered.has(p.id))continue;
  // Bounded nearest candidates per uncovered station, then choose a lamp
  // that illuminates the most as-yet uncovered actual route witnesses.
  const close=candidates.filter(l=>!used.has(key(l))&&distance(l.head,[p.x,p.y,p.z])<=RANGE-.5&&selected.every(s=>distance(s.head,l.head)>1.15))
   .sort((a,b)=>distance(a.head,[p.x,p.y,p.z])-distance(b.head,[p.x,p.y,p.z])||key(a).localeCompare(key(b))).slice(0,36).filter(l=>covers(l,p));
  const ranked=close.map(l=>({l,n:points.reduce((n,q)=>n+(!covered.has(q.id)&&covers(l,q)?1:0),0)})).sort((a,b)=>b.n-a.n||key(a.l).localeCompare(key(b.l)));
  if(!ranked.length||selected.length>=MAX_PLANNED_DUNGEON_LIGHTS)return;
  add(ranked[0].l);
 }
 // Broad chambers need more than a central corridor sconce: mount at
 // least three separated actual rim lamps, junctions at least two when
 // their bounded footprint permits. Never emit in an unloaded room.
 for(const room of plan.rooms.filter(r=>r.role==="hall"||r.role==="junction")){
  const target=room.role==="hall"?Math.min(5,Math.max(3,Math.ceil(room.radiusM/1.6))):2;
  while(selected.filter(l=>l.owner===room.id).length<target){
   const center:P=[room.point[0],room.point[2]+1.52,room.point[1]];
   const local=candidates.filter(l=>l.owner===room.id&&!used.has(key(l))&&selected.every(s=>distance(l.head,s.head)>2.5)&&visible(shell,center,l.head,true));
   const score=(l:DungeonLamp)=>Math.min(...selected.filter(a=>a.owner===room.id).map(a=>distance(a.head,l.head)),8);
   local.sort((a,b)=>score(b)-score(a)||key(a).localeCompare(key(b)));
   if(!local.length||selected.length>=MAX_PLANNED_DUNGEON_LIGHTS)return;
   add(local[0]);
  }
 }
 if(!points.every(p=>covered.has(p.id)))return;
 // Every ordinary streamed roster must fit without arbitrary lamp culling.
 for(const room of plan.rooms){const ids=new Set([plan.entranceId,room.id,...plan.links.flatMap(l=>l.from===room.id?[l.to]:l.to===room.id?[l.from]:[])]);
  if(selected.filter(l=>ids.has(l.owner)).length>MAX_ACTIVE_DUNGEON_LIGHTS)return;}
 const maxRouteGapM=Math.max(...routes.map(r=>{
  const route=points.filter(p=>p.edge===r.id),p=route[0];
  const stations=[0,...selected.filter(l=>route.some(q=>covers(l,q))).map(l=>segmentDistance(l.head[0],l.head[2],p.from,p.to).t*r.lengthM),r.lengthM].sort((a,b)=>a-b);
  return Math.max(...stations.slice(1).map((x,i)=>x-stations[i]));
 }));if(maxRouteGapM>9.8)return;
 return {lamps:Object.freeze(selected),routes,points,maxRouteGapM,coverageComplete:true as const};
}

/** Existing shared seeded stone shader consumes packed emission; add the
 * small physical-looking wall fixture triangles to the same draw only.
 * Native shell/contact arrays remain untouched. No runtime light entities. */
export function bakeDungeonLighting(base:Geometry,lamps:readonly DungeonLamp[],shell:Shell):Geometry{
 if(!lamps.length||lamps.length>MAX_ACTIVE_DUNGEON_LIGHTS)return base;
 const colors=Array.from(base.colors),positions=Array.from(base.positions),normals=Array.from(base.normals),indices=Array.from(base.indices);
 for(let i=0;i<base.positions.length;i+=3){const x=base.positions[i],y=base.positions[i+1],z=base.positions[i+2],n=base.normals.subarray(i,i+3);let glow=0;
  for(const l of lamps){const dx=l.head[0]-x,dy=l.head[1]-y,dz=l.head[2]-z,d=Math.hypot(dx,dy,dz);
   if(d<.01||d>=RANGE||z<.05||!visible(shell,[x+n[0]*.045+dx*.006,y+n[1]*.045+dy*.006,z+n[2]*.045+dz*.006],l.head))continue;
   const f=1-d/RANGE,lambert=Math.max(0,(n[0]*dx+n[1]*dy+n[2]*dz)/d);
   glow=Math.max(glow,Math.pow(f,1.38)*(.22+.78*lambert));
  }
  const k=i/3*4+3,code=unpackMineSurface(colors[k]);colors[k]=packedMineSurface(code.kind,Math.max(code.emission,enclosedBakedSurfaceEnergy(glow*.84)));
 }
 const face=(a:P,b:P,c:P,t:P,e:number)=>{const u=b.map((v,i)=>v-a[i]),v=c.map((q,i)=>q-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);if(len<1e-9)return;
  const k=positions.length/3;for(const p of [a,b,c]){positions.push(...p);normals.push(...n.map(v=>v/len));colors.push(...t,packedMineSurface(MINE_SURFACE_KIND.fixture,e));}indices.push(k,k+1,k+2);};
 const quad=(a:P,b:P,c:P,d:P,t:P,e=0)=>{face(a,b,c,t,e);face(a,c,d,t,e);};
 for(const l of lamps){const [x,y,z]=l.head,[ix,iz]=l.inward;
  const tr=(a:number,b:number,c:number):P=>[x+iz*a+ix*c,y+b,z-ix*a+iz*c];
  const dark:P=[73,65,54],brass:P=[146,112,58],iron:P=[84,80,68],amber:P=[205,154,78],flame:P=[255,200,91];
  const box=(a:number,b:number,c:number,w:number,h:number,d:number,t:P,e=0)=>{const q=(i:number,j:number,k:number)=>tr(a+i*w/2,b+j*h/2,c+k*d/2);const A=q(-1,-1,-1),B=q(1,-1,-1),C=q(1,-1,1),D=q(-1,-1,1),E=q(-1,1,-1),F=q(1,1,-1),G=q(1,1,1),H=q(-1,1,1);
   quad(A,E,F,B,t,e);quad(B,F,G,C,t,e);quad(C,G,H,D,t,e);quad(D,H,E,A,t,e);quad(E,H,G,F,t,e);quad(A,B,C,D,t,e);};
  const cone=(low:number,high:number,r0:number,r1:number,t:P,e=0,sides=6)=>{for(let i=0;i<sides;i++){const p=(b:number,r:number,j:number)=>tr(r*Math.cos(j*2*Math.PI/sides),b,r*Math.sin(j*2*Math.PI/sides));
    quad(p(low,r0,i),p(high,r1,i),p(high,r1,i+1),p(low,r0,i+1),t,e);}};
  if(l.kind==="aged-iron-sconce"){
   box(0,-.22,-.18,.12,.22,.035,iron);box(0,-.16,-.08,.045,.045,.23,dark);
   cone(-.15,-.05,.045,.11,iron);cone(-.055,.16,.075,0,flame,1);
  }else if(l.kind==="sealed-brass-lantern"){
   box(0,.14,-.17,.035,.045,.22,brass);box(0,-.095,0,.16,.026,.15,brass);
   box(0,0,0,.12,.16,.115,amber,.8);cone(.08,.16,.115,.025,brass,0,4);
   for(const u of [-.074,.074])for(const v of [-.066,.066])box(u,0,v,.015,.19,.015,dark);
  }else{
   box(0,-.16,-.17,.23,.15,.055,dark);box(0,-.12,-.08,.12,.06,.2,iron);
   cone(-.16,-.035,.055,.13,iron);cone(-.05,.18,.09,0,flame,1);
   for(let i=0;i<4;i++){const a=i*Math.PI/2;box(Math.cos(a)*.1,-.03,Math.sin(a)*.1,.033,.13,.033,dark);}
  }
 }
 return {...base,positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),indices:Uint32Array.from(indices)};
}


