import type {buildCaveShell} from "./cave-shell-mesh.ts";
import type {CaveInteriorPlan,CaveRoom} from "./cave-room-plan.ts";
import type {Geometry} from "./geometry-core.ts";
import {packedMineSurface,MINE_SURFACE_KIND} from "./mine-surface-encoding.ts";
import {isMossVisualPilot} from "./moss-cave-visual.ts";

type Shell=NonNullable<ReturnType<typeof buildCaveShell>>;
type P=readonly [number,number,number];
type Fixture=Readonly<{id:string;kind:"stone-reliquary"|"broken-gateway-jamb";owner:string;x:number;z:number;y:number;width:number;depth:number;height:number}>;
const tint=(a:number[])=>a.map(n=>Math.max(0,Math.min(255,Math.round(n))));
const hash=(s:string)=>{let v=2166136261;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);return v>>>0;};
function distance(x:number,z:number,a:CaveRoom,b:CaveRoom){const dx=b.point[0]-a.point[0],dz=b.point[1]-a.point[1],l=dx*dx+dz*dz;
 const t=Math.max(0,Math.min(1,((x-a.point[0])*dx+(z-a.point[1])*dz)/l));return Math.hypot(x-a.point[0]-t*dx,z-a.point[1]-t*dz);}

/** Shared shaft and real native floor remain unchanged. Different architectural
 * shell palettes use stable local metre coordinates, not draw/rebase order.
 * Interior fittings are emitted into the same opaque contact mesh only when
 * the actual loaded hall owns the entire footprint and the path stays clear. */
export function applyDungeonTheme(plan:CaveInteriorPlan,shell:Shell):Shell&{dungeonFixtures?:readonly Fixture[]}{
 const kind=plan.dungeonArchetype??"sunken-stair";
 if(isMossVisualPilot(plan.interiorId,true))return shell;
 const base=shell.geometry,colors=Array.from(base.colors),seed=hash(plan.interiorId),stoneCode=packedMineSurface(MINE_SURFACE_KIND.stone,0);
 for(let i=3;i<colors.length;i+=4)colors[i]=stoneCode;
 // Bounded per-cell masonry colour variation on existing vertex topology.
 // No copied bitmap, UV atlas, extra draw or changes to normal/contact data.
 for(let i=0;i<base.indices.length;i+=6){
  const vis=[...new Set(base.indices.subarray(i,i+6))];if(vis.length!==4)continue;
  const p=vis.map(v=>[base.positions[v*3],base.positions[v*3+1],base.positions[v*3+2]]),x=p.reduce((s,q)=>s+q[0],0)/4,y=p.reduce((s,q)=>s+q[1],0)/4,z=p.reduce((s,q)=>s+q[2],0)/4;
  const ny=base.normals[vis[0]*3+1],floor=ny>.6,roof=ny<-.6;
  const material=kind==="forgotten-vault"?(floor?[132,117,91]:roof?[86,78,64]:[145,132,107]):
    kind==="buried-gate"?(floor?[91,91,73]:roof?[64,69,59]:[112,119,93]):
    (floor?[113,103,85]:roof?[70,69,63]:[112,108,97]);
  const h=hash(`${seed}/${Math.floor(x*2)}/${Math.floor(y*2)}/${Math.floor(z*2)}`),v=(h%17)-8;
  // Buried stone has patchy green weathering; coffer vault is drier ashlar.
  const weather=kind==="buried-gate"&&!floor&&!roof&&h%5===0?[-8,8,-10]:[0,0,0];
  const col=tint(material.map((n,k)=>n+v+weather[k]));
  for(const k of vis){colors[k*4]=col[0];colors[k*4+1]=col[1];colors[k*4+2]=col[2];}
 }
 if(kind==="sunken-stair")return {...shell,geometry:{...base,colors:Uint8Array.from(colors)}};
 const hall=plan.rooms.find(r=>r.role==="hall");if(!hall)return shell;
 const fixtures:Fixture[]=[];const map=new Map(plan.rooms.map(r=>[r.id,r]));
 const [cx,cz]=hall.point,w=kind==="forgotten-vault"?1.56:.95,d=kind==="forgotten-vault"?.92:.88;
 const boundingRadius=Math.hypot(w,d)*.5+.18;
 const floorFit=(x:number,z:number)=>{
   if(plan.links.some(l=>distance(x,z,map.get(l.from)!,map.get(l.to)!)<l.widthM*.5+boundingRadius+.3))return;
   const heights:number[]=[];
   for(const u of [-.5,-.25,0,.25,.5])for(const v of [-.5,-.25,0,.25,.5]){
      const q=shell.ground(x+u*w,z+v*d,plan.interiorId);
      if(q?.owner!==hall.id||q.slope>.121)return;
      heights.push(q.heightM);
   }
   const low=Math.min(...heights),high=Math.max(...heights);if(high-low>.13)return;
   return low;
 };
 // A pair is installed or nothing: both share the loaded hall and remain
 // outside every connector sweep. No centreline prop or phantom fixture.
 for(const offset of kind==="forgotten-vault"?[2.9,3.3,3.7]:[-2.7,-3.1,-3.5]){
  const x=kind==="forgotten-vault"?2.8:3.55,z=cz+offset;
  const a=floorFit(cx-x,z),b=floorFit(cx+x,z);if(a===undefined||b===undefined)continue;
  for(const [side,ground] of [[-1,a],[1,b]] as const)fixtures.push({id:`${hall.id}/${kind}/${side}`,kind:kind==="forgotten-vault"?"stone-reliquary":"broken-gateway-jamb",owner:hall.id,
    x:cx+side*x,z,y:ground,width:w,depth:d,height:kind==="forgotten-vault"?.83:2.45});
  break;
 }
 if(!fixtures.length)return {...shell,geometry:{...base,colors:Uint8Array.from(colors)},dungeonFixtures:fixtures};
 const positions=Array.from(base.positions),normals=Array.from(base.normals),indices=Array.from(base.indices);
 const quad=(a:P,b:P,c:P,d:P,color:readonly number[])=>{
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);if(l<1e-10)return;
  const k=positions.length/3;for(const q of [a,b,c,d]){positions.push(...q);normals.push(...n.map(e=>e/l));colors.push(...color,stoneCode);}indices.push(k,k+1,k+2,k,k+2,k+3);
 };
 const frustum=(f:Fixture,x:number,z:number,y:number,lowW:number,lowD:number,upW:number,upD:number,h:number,color:readonly number[])=>{
  const ring=(w:number,d:number,Y:number):P[]=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([a,b])=>[f.x+x+a,f.y+Y,f.z+z+b]);
  const A=ring(lowW,lowD,y),B=ring(upW,upD,y+h);
  for(let j=0;j<4;j++){const k=(j+1)%4;quad(A[j],B[j],B[k],A[k],color);}
  quad(B[0],B[3],B[2],B[1],color);quad(A[0],A[1],A[2],A[3],color);
 };
 const stone=[153,143,119],accent=[107,94,68],green=[102,113,83],dark=[78,83,63];
 for(const f of fixtures){
  if(f.kind==="stone-reliquary"){
   // Foot plinth, tapered casket, overhanging chamfered lid and quiet
   // bronze relief bars: an identifiable stone storage/reliquary, not cubes.
   frustum(f,0,0,.00,1.54,.9,1.44,.83,.12,accent);
   frustum(f,0,0,.12,1.39,.79,1.48,.85,.45,stone);
   frustum(f,0,0,.57,1.56,.92,1.4,.76,.1,accent);
   frustum(f,0,0,.67,1.4,.76,1.18,.46,.16,stone);
   for(const x of [-.42,.42])frustum(f,x,-.428,.27,.075,.028,.075,.028,.22,[156,130,78]);
  }else{
   // Two real broken stone jambs: stepped moulding, jointed blocks and
   // fractured upper crown. The wide central gateway remains walkable.
   const sign=Math.sign(f.x-cx),variation=(hash(f.id)%3)*.065;
   frustum(f,0,0,0,.95,.88,.85,.79,.18,dark);
   frustum(f,0,0,.18,.85,.79,.73,.68,.12,green);
   for(let j=0;j<3;j++)frustum(f,0,0,.30+j*.49,.67,.64,.67,.64,.465,j===1?dark:green);
   frustum(f,0,0,1.77,.74,.70,.86,.75,.14,dark);
   frustum(f,-sign*.07,0,1.91,.82,.72,.60,.59,.23,green);
   frustum(f,-sign*.12,0,2.14,.57,.59,.25,.39,.16+variation,dark);
  }
 }
 const geometry:Geometry={positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),indices:Uint32Array.from(indices)};
 return {...shell,geometry,dungeonFixtures:fixtures};
}

