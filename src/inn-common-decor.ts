import {planResidenceThemedDressing,type DressingExclusion,type DressingSlot} from "./residence-themed-dressing.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import type {ThemedWorldSource} from "./themed-world-scene.ts";
import type {Tile} from "./world.ts";

type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type Stamp=Readonly<{tileKey:string;serial:number;seed:string;interiorId:string}>;
type Grant=Readonly<{ok:true;scope:"camera-only";actor:string;home:string;portal:string;service:"inn"}>;
type NativeTile=Pick<Tile,"key"|"minX"|"minZ"|"size">;
const same=(a:Stamp,b:Stamp)=>a.serial===b.serial&&a.tileKey===b.tileKey&&a.seed===b.seed&&a.interiorId===b.interiorId;
const finite=(...n:number[])=>n.every(Number.isFinite);
const close=(a:number,b:number)=>Math.abs(a-b)<.001;

/** A presentation receipt for the exact already-open city inn common hall.
 * Its camera-only workplace grant is not a home or occupancy grant. */
export function planInnCommonDecor(tile:NativeTile,p:Packet,source:ResidenceInteriorSource,installed:Stamp,opened:Stamp,grant:Grant){
 if(!source.innInteriorPilot||!source.ownerId||!grant.ok||grant.scope!=="camera-only"||grant.service!=="inn"||grant.actor!==source.ownerId||
   !source.interiorId.endsWith("/"+grant.home)||grant.portal!==grant.home+"/ENTRANCE"||
   !same(installed,opened)||!Number.isSafeInteger(installed.serial)||installed.serial<=0||installed.tileKey!==tile.key||p.tileKey!==tile.key||
   !source.interiorId.startsWith(installed.seed+"/")||installed.interiorId!==source.interiorId||tile.size!==2||
   p.portalKey!==JSON.stringify([installed.seed,source.interiorId,source.recipeVersion])||p.placement.portalKey!==p.portalKey||p.shell.portalKey!==p.portalKey||
   p.livedIn||p.physicsProps?.length||p.shell.farmsteadFixtures||p.shell.watchhouseFixtures||p.shell.forgeFixtures||p.shell.butcherFixtures)return;
 const {shell,floor,mesh}=p,ground=shell.floors[0],common=shell.roomPlan?.rooms[0],stairs=shell.stairs[0];
 const entrance=p.placement.toWorld(0,0,0),leaf=source.closedLeafDetailRange;
 if(!leaf||!leaf.every(Number.isSafeInteger)||leaf[0]<0||leaf[1]-leaf[0]!==30||
   entrance.x!==source.entranceX||entrance.z!==source.entranceZ||entrance.y!==floor.floorY)return;
 if(shell.storeys!==2||shell.floors.length!==2||shell.stairs.length!==1||ground?.level!==0||ground.yM!==0||ground.panels.length!==1||
   shell.roomPlan?.rooms.length!==1||shell.roomPlan?.partitions.length!==0||common?.purpose!=="shared-living"||!common.lateral||!stairs)return;
 const [l,n,r,f]=ground.panels[0];
 if(!finite(l,n,r,f,shell.clearHeightM)||!close(r-l,16.4)||n!==0||!close(f,18.7)||!close(common.near,n)||!close(common.far,f)||
   !close(common.lateral[0],l)||!close(common.lateral[1],r)||shell.clearHeightM<2.3)return;
 // Exact upward quad from the admitted native support mesh; all four vertices
 // coincide with the canonical floor, apart from the measured display lift.
 const range=mesh.supports[0],g=mesh.geometry,frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2);
 if(!range||range[0]!==0||range[1]!==6||floor.topVertexCount!==4||floor.positions.length!==12)return;
 const native=Array.from(g.indices.slice(0,6));if(new Set(native).size!==4)return;
 const corners=[[l,n],[r,n],[r,f],[l,f]].map(([x,z])=>{const w=p.placement.toWorld(x,z,0);return frame.sourceToRender(w.x,w.z,w.y);});
 const found=new Set<number>();let lift:number|undefined;
 for(const k of native){const i=k*3,x=g.positions[i],y=g.positions[i+1],z=g.positions[i+2];
   if(!finite(x,y,z)||!close(g.normals[i+1],1))return;
   const c=corners.findIndex(q=>close((q.x-x)*M,0)&&close((q.z-z)*M,0));if(c<0)return;found.add(c);
   const d=(y-corners[c].y)*M;if(d<-.001||d>.041||lift!==undefined&&!close(lift,d))return;lift=d;
 }
 if(found.size!==4||lift===undefined)return;lift=Math.max(0,lift);
 // Preserve full front landing/door swing, central corridor and full stair
 // and adjacent approach. Perimeter exclusion never guesses window geometry.
 const key=source.interiorId+"/COMMON-GROUND-DECOR",token={roomKey:key,storey:0};
 const roof=shell.clearHeightM,box=(x0:number,z0:number,x1:number,z1:number)=>({x0,z0,x1,z1,y0:0,y1:roof});
 const [sl,sn,sr,sf]=stairs.opening;
 const exclusions:DressingExclusion[]=[{kind:"door",bounds:box(l,n,r,2)},
   {kind:"passage",bounds:box(-1.2,n,1.2,f)},
   {kind:"stair",bounds:box(sl-.8,Math.max(n,sn-1.05),sr+.8,Math.min(f,sf+1.05))},
   {kind:"window",bounds:box(l,n,l+.68,f)},{kind:"window",bounds:box(r-.68,n,r,f)},{kind:"window",bounds:box(l,f-.68,r,f)}];
 const x=l+(r-l)*.25,z=n+(f-n)*.6;
 const anchors:DressingSlot[]=[{...token,key:"table",supportKey:"floor",zone:"living",allowed:["trestle-table"],x,y:0,z,direction:0},
   {...token,key:"seat-front",supportKey:"floor",zone:"living",allowed:["carved-chair","low-stool"],x,y:0,z:z-.88,direction:0},
   {...token,key:"seat-back",supportKey:"floor",zone:"living",allowed:["carved-chair","low-stool"],x,y:0,z:z+.88,direction:2}];
 const bounds=box(l,n,r,f),rows=planResidenceThemedDressing({seed:installed.seed,interiorId:source.interiorId,
   room:{key,storey:0,bounds,zones:["living"]},supports:[{...token,key:"floor",kind:"floor",y:0,contact:bounds}],anchors,exclusions,limit:3});
 if(rows.length!==3||rows.reduce((a,v)=>a+v.recipe.maxTriangles,0)>720)return;
 const decor=rows.map(row=>{
   const [x,y,z]=row.centerM,c=p.placement.toWorld(x,z,y+lift),q=p.placement.toWorld(x+Math.sin(row.yawRad),z+Math.cos(row.yawRad),y+lift),u=sourceUnitsPerMetreAt(c.z);
   const prop={id:row.id,art:{family:"residence" as const,kind:row.recipe.key,variant:(row.recipe.condition==="maintained"?0:1) as 0|1},...c,yaw:Math.atan2(wrapSourceX(q.x-c.x)/u.x,(q.z-c.z)/u.z)};
   return {...row,prop};
 });
 if(decor.some(v=>!finite(v.prop.x,v.prop.y,v.prop.z,v.prop.yaw)))return;
 const visual:ThemedWorldSource={id:"inn-common/"+source.interiorId,serial:installed.serial,props:decor.map(v=>v.prop)};
 return {owner:{...installed},lift,decor,exclusions,visual};
}
