import {HARBOR_SHORE_SEED,HARBOR_SHORE_OWNER,HARBOR_SHORE_TILE,HARBOR_SHORE_ID,HARBOR_SHORE_SLOT} from "./harbor-art-metadata.ts";
export {HARBOR_SHORE_SEED,HARBOR_SHORE_OWNER,HARBOR_SHORE_TILE,HARBOR_SHORE_ID,HARBOR_SHORE_SLOT} from "./harbor-art-metadata.ts";
import {countryAt,roads} from "./geography.ts";
import {transportNetwork} from "./transport-network.ts";
import {finalSurfaceAt,featuresFor,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as M,wrapSourceX} from "./planet.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import {marketPropRecipe} from "./market-prop-art.ts";
import type {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";

export const HARBOR_SHORE_ROAD=HARBOR_SHORE_SEED+"/v5/TRANSPORT/ROAD/MAIN/HARBOR/0";
export const HARBOR_SHORE_COUNTRY=HARBOR_SHORE_SEED+"/v4/CONT/0/COUNTRY/9";
/** This is the existing public #1368 dry coastal test anchor, not a claimed
 * pier or transport-node shore road. The node is 723m inland. */
export const HARBOR_SHORE_WITNESS={x:-68224.08007142543,z:32754.86197685511} as const;
export const HARBOR_SHORE_NODE={x:-68160.11253087899,z:32740.88749824409} as const;
/** Authored four metres to the side and four metres inland from that anchor.
 * Same seed, route endpoint and actual current native fine tile only. */
const OCEAN_CONTACT={x:-68224.66875651732,z:32754.534395442053};
const RECIPE=marketPropRecipe("street-bench",1);
const RACK=marketPropRecipe("fish-drying-rack",0);
export const HARBOR_RACK_SLOT={x:-68223.83551704999,z:32754.3379356395,yaw:HARBOR_SHORE_SLOT.yaw} as const;
export const HARBOR_RACK_ID=JSON.stringify([HARBOR_SHORE_OWNER,"harbor-foreshore-dressing-v1","shore-side/fish-drying-rack"]);
export const HARBOR_RACK_SIZE=RACK.sizeM;
const NEAR_M=12,PAD=.10;
export const HARBOR_SHORE_SIZE=RECIPE.sizeM;
type Native=Pick<NonNullable<ReturnType<typeof buildInspectionNativeIndex>>,"support"|"obstacles">;
type Focus=Readonly<{x:number;z:number}>;
export function harborShoreNear(seed:string,tile:Tile,focus:Focus){
 if(seed!==HARBOR_SHORE_SEED||tile.key!==HARBOR_SHORE_TILE||tile.level!==17||tile.size!==2||![focus.x,focus.z].every(Number.isFinite))return false;
 return withinHarborRadius(HARBOR_SHORE_SLOT,focus)||withinHarborRadius(HARBOR_RACK_SLOT,focus);
}
function withinHarborRadius(slot:Focus,focus:Focus){
 const m=sourceUnitsPerMetreAt(slot.z);
 return Math.hypot(wrapSourceX(focus.x-slot.x)/m.x,(focus.z-slot.z)/m.z)<=NEAR_M;
}
export function nearHarborShoreRows(rows:readonly ThemedWorldProp[],focus:Focus){
 return rows.filter(row=>(row.id===HARBOR_SHORE_ID||row.id===HARBOR_RACK_ID)&&withinHarborRadius(row,focus));
}
export function harborShoreRowMask(rows:readonly ThemedWorldProp[]){
 return rows.reduce((mask,row)=>mask|(row.id===HARBOR_SHORE_ID?1:row.id===HARBOR_RACK_ID?2:0),0);
}
/** Certify once per installed native index+serial. No terrain, collision,
 * road, water or physics changes, only one render-only decorative receipt. */
function certifyShoreSlot(seed:string,tile:Tile,serial:number,native:Native,slot:typeof HARBOR_SHORE_SLOT|typeof HARBOR_RACK_SLOT,recipe:typeof RECIPE|typeof RACK,pad:number):ThemedWorldProp|undefined{
 if(WORLD_SEED!==HARBOR_SHORE_SEED||seed!==HARBOR_SHORE_SEED||!Number.isSafeInteger(serial)||serial<=0||!harborShoreNear(seed,tile,HARBOR_SHORE_SLOT))return;
 const h=transportNetwork.harbors.find(q=>q.code===HARBOR_SHORE_OWNER),r=roads.find(q=>q.code===HARBOR_SHORE_ROAD);
 if(!h||h.countryCode!==HARBOR_SHORE_COUNTRY||h.roadCode!==HARBOR_SHORE_ROAD||h.x!==HARBOR_SHORE_NODE.x||h.z!==HARBOR_SHORE_NODE.z||!r||r.to!==h.sourceId||finalSurfaceAt(h.x,h.z).reservedUse!==r.code)return;
 if(countryAt(HARBOR_SHORE_SLOT.x,HARBOR_SHORE_SLOT.z)?.code!==h.countryCode||finalSurfaceAt(OCEAN_CONTACT.x,OCEAN_CONTACT.z).water.kind!=="ocean"||featuresFor(tile,true).length)return;
 const {x,z,yaw}=slot,[w,height,d]=recipe.sizeM,m=sourceUnitsPerMetreAt(z),c=Math.cos(yaw),s=Math.sin(yaw);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),xs:number[]=[],zs:number[]=[],ys:number[]=[];
 // Full reserved footprint incl padding, not a single center sample.
 for(const p of [-w/2-pad,0,w/2+pad])for(const q of [-d/2-pad,0,d/2+pad]){
  const X=x+(p*c+q*s)*m.x,Z=z+(-p*s+q*c)*m.z,g=finalSurfaceAt(X,Z);
  if(tileForPosition(X,Z,17).key!==tile.key||countryAt(X,Z)?.code!==h.countryCode||g.water.kind!=="none"||g.deckHeight!==null||g.reservedUse!==null||g.material!=="Sandy beach"||!g.walkable||g.traversal!=="open")return;
  const at=frame.sourceToRender(X,Z),lx=at.x*M,lz=at.z*M,n=native.support(lx,lz);
  if(!n?.walkable||!Number.isFinite(n.heightM+n.slope)||n.slope>.12||Math.abs(n.heightM-g.groundHeight)>.03)return;
  xs.push(lx);zs.push(lz);ys.push(n.heightM);
 }
 const y=Math.min(...ys);if(Math.max(...ys)-y>.02)return;
 const blockers=native.obstacles({minX:Math.min(...xs),maxX:Math.max(...xs),minY:y+.01,maxY:y+height,minZ:Math.min(...zs),maxZ:Math.max(...zs)});
 if(!blockers||blockers.length)return;
 return recipe===RECIPE?{id:HARBOR_SHORE_ID,art:{family:"market",kind:"street-bench",variant:1},x,z,y:y+height/2,yaw,harborOriginal:true}:
  {id:HARBOR_RACK_ID,art:{family:"market",kind:"fish-drying-rack",variant:0},x,z,y:y+height/2,yaw};
}
export function certifyHarborShore(seed:string,tile:Tile,serial:number,native:Native){
 return certifyShoreSlot(seed,tile,serial,native,HARBOR_SHORE_SLOT,RECIPE,PAD);
}
/** The second authored dry station is three metres south of the first. No
 * new asset, marine floor or navigation: only its existing stock mesh. */
export function certifyHarborShoreRows(seed:string,tile:Tile,serial:number,native:Native):readonly ThemedWorldProp[]{
 const table=certifyHarborShore(seed,tile,serial,native);
 if(!table)return [];
 const m=sourceUnitsPerMetreAt(HARBOR_SHORE_SLOT.z),[w,,d]=HARBOR_SHORE_SIZE,[rw,,rd]=HARBOR_RACK_SIZE;
 const gap=Math.hypot(wrapSourceX(HARBOR_RACK_SLOT.x-table.x)/m.x,(HARBOR_RACK_SLOT.z-table.z)/m.z)-Math.hypot(w,d)/2-RECIPE.clearanceM-Math.hypot(rw,rd)/2-RACK.clearanceM;
 const vx=(HARBOR_SHORE_NODE.x-HARBOR_SHORE_WITNESS.x)/m.x,vz=(HARBOR_SHORE_NODE.z-HARBOR_SHORE_WITNESS.z)/m.z;
 const px=(HARBOR_RACK_SLOT.x-HARBOR_SHORE_WITNESS.x)/m.x,pz=(HARBOR_RACK_SLOT.z-HARBOR_SHORE_WITNESS.z)/m.z,k=Math.max(0,Math.min(1,(px*vx+pz*vz)/(vx*vx+vz*vz)));
 const routeGap=Math.hypot(px-k*vx,pz-k*vz)-Math.hypot(rw,rd)/2-RACK.clearanceM;
 if(!(gap>.5&&routeGap>1.25))return [table];
 const rack=certifyShoreSlot(seed,tile,serial,native,HARBOR_RACK_SLOT,RACK,RACK.clearanceM);
 return rack?[table,rack]:[table];
}
