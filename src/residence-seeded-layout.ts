import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ResidenceRoomPlan,RoomPartition} from "./residence-room-plan.ts";
import type {ResidentFoundation} from "./simulation.ts";
import type {ClimateZone} from "./climate.ts";
import {rectangularCirculationBounds} from "./residence-circulation-bounds.ts";
type Rect=readonly [number,number,number,number];
type Identity=Pick<ResidentFoundation,"code"|"homeBuilding"|"homeOwner"|"role">;
export type ResidenceLayoutFacts=Readonly<{identity?:Identity;zone?:ClimateZone}>;
type Style="compact"|"I"|"L"|"H";
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
const HALF_HALL=.72;
function ownerRole(source:ResidenceInteriorSource,facts?:ResidenceLayoutFacts){
 const id=facts?.identity;return id&&source.ownerId===id.code&&id.homeOwner===id.code&&source.interiorId.endsWith("/"+id.homeBuilding)?id.role:undefined;
}
/** Footprint-first choice; verified canonical occupation and region/settlement
 * facts only alter the stable hash/weights, never override physical fit.
 * No economic class or wealth is inferred from house size; absent identity
 * or climate falls back to the home SEED and available feature facts. */
export function seededResidenceLayoutCandidates(seed:string,source:ResidenceInteriorSource,w:number,d:number,h:number,facts?:ResidenceLayoutFacts):readonly ResidenceRoomPlan[] {
 if(!seed||!source.interiorId.startsWith(seed+"/")||source.authoredStoreys!==1||source.authoredRoomCount!==3||!source.hasWindowOpenings||
    ![w,d,h].every(Number.isFinite)||w<2.50||d<7.0||h<2.23)return [];
 const role=ownerRole(source,facts),context=source.layoutHints;
 const bits=hash(JSON.stringify([seed,source.interiorId,source.ownerId??null,role??null,context?.houseType??null,context?.urban??null,context?.capacity??null,context?.residents??null,facts?.zone??null,"layout-v1"]));
 const weights:Record<Style,number>={compact:3,I:3,L:3,H:0};
 if(context?.urban===true){weights.I+=2;weights.L+=1;}else if(context?.urban===false)weights.compact+=2;
 if(role==="farmer"||role==="butcher"){weights.L+=2;weights.compact++;}
 if(role==="merchant"||role==="trader"||role==="innkeeper"){weights.I+=2;weights.L++;}
 if(role==="guard"||role==="guard-officer"||role==="elder")weights.compact++;
 if(facts?.zone==="Polar"||facts?.zone==="Subpolar")weights.compact+=2;
 const candidates:Style[]=["compact"];
 if(w-HALF_HALL>=1.90&&d>=7.4)candidates.push("I");
 if(2*w-2*HALF_HALL>=3.4&&d>=7.75)candidates.push("L");
 const total=candidates.reduce((s,k)=>s+weights[k],0);let pick=bits%total,selected:Style="compact";
 for(const k of candidates){if(pick<weights[k]){selected=k;break;}pick-=weights[k];}
 const ordered=[selected,...candidates.filter(k=>k!==selected)],result:ResidenceRoomPlan[]=[];
 for(const style of ordered){
  const plan=makeStyle(source.interiorId,w,d,h,style,bits,role);
  if(plan&&rectangularCirculationBounds(plan,[-w,0,w,d],h))result.push(plan);
 }
 return result;
}
export function chooseSeededResidenceLayout(seed:string,source:ResidenceInteriorSource,w:number,d:number,h:number,facts?:ResidenceLayoutFacts){
 return seededResidenceLayoutCandidates(seed,source,w,d,h,facts)[0];
}
function makeStyle(home:string,w:number,d:number,h:number,style:Style,bits:number,role:ReturnType<typeof ownerRole>,deepCompact=false,iDoorFactor=.52):ResidenceRoomPlan|undefined {
 const base=home+"/FLOOR/0",lobby=style==="compact"?Math.min(d-2.4,d*(deepCompact?.64:.56)):Math.min(3.2,Math.max(2.7,d*.35));
 const purposeA=role==="merchant"||role==="trader"?"trade-storage":role==="blacksmith"||role==="artisan"?"tool-storage":"sleeping";
 const purposeB=role==="farmer"||role==="butcher"||role==="innkeeper"?"storage":role==="merchant"||role==="trader"||role==="blacksmith"||role==="artisan"?"sleeping":"wash";
 const rooms:ResidenceRoomPlan["rooms"][number][]=[{id:base+"/ROOM/0",near:0,far:lobby,lateral:[-w,w],purpose:"shared-living"}],partitions:RoomPartition[]=[],circulation:Rect[]=[],solidWalls:Rect[]=[];
 const add=(rect:Rect,axis:"x"|"z",at:number,span:readonly [number,number],doorCentre:number)=>{
  const i=rooms.length;rooms.push({id:base+"/ROOM/"+i,near:rect[1],far:rect[3],lateral:[rect[0],rect[2]],purpose:i===1?purposeA:purposeB});
  partitions.push({doorKey:base+"/CONNECTION/0-"+i,floor:0,rooms:[rooms[0].id,rooms[i].id],...(axis==="x"?{axis}:{}),z:at,span,opening:{left:doorCentre-.5,right:doorCentre+.5,height:Math.min(2.1,h-.13)}});
 };
 if(style==="compact"){
  const split=(bits&256)?(deepCompact?.65:.22):-(deepCompact?.65:.22);
  // Deep compact shares more living space and moves the wide rear room
  // aperture beside the divider, away from a wall-side retained fixture.
  const left=deepCompact&&split>0?split-.64:(-w+split)*.5,
    right=deepCompact&&split<0?split+.64:(w+split)*.5;
  add([-w,lobby,split,d],"z",lobby,[-w,split],left);
  add([split,lobby,w,d],"z",lobby,[split,w],right);
  solidWalls.push([split-.06,lobby+.06,split+.06,d]);
  circulation.push([-HALF_HALL,0,HALF_HALL,lobby-.55],[left-.65,lobby-1.35,right+.65,lobby]);
 }else if(style==="I"){
  solidWalls.push([-w,lobby-.06,-HALF_HALL,lobby+.06],[HALF_HALL,lobby-.06,w,lobby+.06]);
  const door=lobby+(d-lobby)*iDoorFactor;
  add([-w,lobby,-HALF_HALL,d],"x",-HALF_HALL,[lobby,d],door);
  add([HALF_HALL,lobby,w,d],"x",HALF_HALL,[lobby,d],door);
  circulation.push([-HALF_HALL,0,HALF_HALL,d]);
 }else if(style==="H"){
  const rear=d-1.44,door=(lobby+rear)*.5;if(rear-lobby<2.4||w-HALF_HALL<1.9)return;
  solidWalls.push([-w,lobby-.06,-HALF_HALL,lobby+.06],[HALF_HALL,lobby-.06,w,lobby+.06],[-w,rear-.06,-HALF_HALL,rear+.06],[HALF_HALL,rear-.06,w,rear+.06]);
  add([-w,lobby,-HALF_HALL,rear],"x",-HALF_HALL,[lobby,rear],door);
  add([HALF_HALL,lobby,w,rear],"x",HALF_HALL,[lobby,rear],door);
  circulation.push([-HALF_HALL,0,HALF_HALL,d],[-w,rear+.06,w,d]);
 }else{
  const leftSide=(bits&128)!==0,edge=leftSide?-w+2*HALF_HALL:w-2*HALF_HALL;
  const a=leftSide?edge:-w,b=leftSide?w:edge,mid=(lobby+d)*.5;
  if(mid-lobby<2.2||d-mid<2.2)return;
  const hallCentre=leftSide?-w+HALF_HALL:w-HALF_HALL;
  circulation.push([-HALF_HALL,0,HALF_HALL,lobby-.55],
    [Math.min(0,hallCentre)-.65,lobby-1.35,Math.max(0,hallCentre)+.65,lobby],
    leftSide?[-w,lobby,edge,d]:[edge,lobby,w,d]);
  solidWalls.push([a,lobby-.06,b,lobby+.06],[a,mid-.06,b,mid+.06]);
  add([a,lobby,b,mid],"x",edge,[lobby,mid],(lobby+mid)*.5);
  add([a,mid,b,d],"x",edge,[mid,d],(mid+d)*.5);
 }
 return {layout:"circulation-rects",style,rooms,circulation,solidWalls,partitions};
}

// Exact first native rollout identities. The selector computes the style
// from SEED/physical context, never from a hardcoded style per house.
// Other homes retain their installed layout until their physical audit.
export const HEARTHBROOK_FURNISHED_HOME="ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENCE/37";
export const HEARTHBROOK_FURNISHED_TILE="ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1488899/723465/PATCH";
const verifiedPilots=new Map<string,string>([
 [HEARTHBROOK_FURNISHED_HOME,HEARTHBROOK_FURNISHED_TILE],
 ["ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENCE/1","ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1488899/723760/PATCH"],
 ["ADVISOR-0126-ALDERWICK/v5/F/0/0/0/0/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENCE/14","ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1489077/723563/PATCH"],
 ["ADVISOR-0126-ALDERWICK/v5/F/0/0/0/ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/RESIDENCE/1","ADVISOR-0126-ALDERWICK/PLANET/v5/F1/L21/1464386/726874/PATCH"],
]);
export function seededResidenceLayoutPilot(seed:string,source:ResidenceInteriorSource,tileKey:string){
 return seed==="ADVISOR-0126-ALDERWICK"&&verifiedPilots.get(source.interiorId)===tileKey&&
   source.ownerId!==undefined&&source.interiorId.endsWith("/"+source.ownerId.replace("/RESIDENT/","/RESIDENCE/"))&&
   source.hasWindowOpenings===true&&source.closedLeafDetailRange!==undefined&&source.closedLeafDetailRange[1]-source.closedLeafDetailRange[0]===30;
}

/** Generic first expansion: only source-authoritative native single-storey
 * three-room homes, established physical windows and exact closed leaf.
 * This is preparation eligibility, NOT a claim that any template fits. */
export function eligibleSeededResidenceLayout(seed:string,source:ResidenceInteriorSource,tile:{key:string;size:number;minX:number;minZ:number}){
 const r=source.closedLeafDetailRange;
 return !!seed&&source.interiorId.startsWith(seed+"/")&&!!source.ownerId&&
  source.interiorId.endsWith("/"+source.ownerId.replace("/RESIDENT/","/RESIDENCE/"))&&
  tile.key.startsWith(seed+"/PLANET/")&&tile.size===2&&
  [tile.minX,tile.minZ,source.centreX,source.centreZ,source.halfWidthM,source.halfDepthM,source.authoredWallHeightM].every(Number.isFinite)&&
  source.centreX>=tile.minX&&source.centreX<tile.minX+tile.size&&source.centreZ>=tile.minZ&&source.centreZ<tile.minZ+tile.size&&
  source.authoredStoreys===1&&source.authoredRoomCount===3&&source.hasWindowOpenings===true&&
  source.halfWidthM>=2.8&&source.halfWidthM<=4.2&&source.halfDepthM>=3.65&&source.halfDepthM<=4.65&&
  !!r&&r.every(Number.isSafeInteger)&&r[0]>=0&&[30,36].includes(r[1]-r[0]);
}

/** Verified first pilots retain their original seed choice. Broad migration
 * exhausts that same ordered set, then the mirrored L geometry when the
 * actual short side rooms still meet their minimum physical dimensions. */
export function seededResidenceMigrationCandidates(seed:string,source:ResidenceInteriorSource,w:number,d:number,h:number,facts?:ResidenceLayoutFacts){
 const initial=seededResidenceLayoutCandidates(seed,source,w,d,h,facts),result:ResidenceRoomPlan[]=[];
 if(!initial.length)return result;
 const bits=hash(JSON.stringify([seed,source.interiorId,source.ownerId,"retained-layout-v1"])),role=ownerRole(source,facts);
 const add=(plan:ResidenceRoomPlan|undefined)=>{
  if(plan&&rectangularCirculationBounds(plan,[-w,0,w,d],h)&&!result.some(r=>JSON.stringify(r)===JSON.stringify(plan)))result.push(plan);
 };
 for(const plan of initial){
   add(plan);
   if(plan.style==="compact"&&w>=2.65){
     add(makeStyle(source.interiorId,w,d,h,"compact",bits,role,true));
     add(makeStyle(source.interiorId,w,d,h,"compact",bits^256,role,true));
   }
   if(plan.style==="I"){
     for(const factor of (bits&1)?[.48,.46,.54]:[.54,.46,.48])
       add(makeStyle(source.interiorId,w,d,h,"I",bits,role,false,factor));
   }
   if(plan.style==="L"){
     add(makeStyle(source.interiorId,w,d,h,"L",bits,role));
     add(makeStyle(source.interiorId,w,d,h,"L",bits^128,role));
   }
 }
 if(w>=2.5&&d>=7.4&&2*w-2*HALF_HALL>=3.4){
  add(makeStyle(source.interiorId,w,d,h,"L",bits,role));
  add(makeStyle(source.interiorId,w,d,h,"L",bits^128,role));
 }
 return result;
}

/** Only fallback after the original exact-pose migration has declined. The
 * canonical 8/9/10m cottage/townhouse dimensions retain their real existing
 * wall/floor envelope; a 10m facade has the historical 9m capped shell. No
 * window is invented, and stock one/two-room and stair profiles are separate. */
export function eligibleResidenceLayoutRecovery(seed:string,source:ResidenceInteriorSource,tile:{key:string;size:number;minX:number;minZ:number}){
 const r=source.closedLeafDetailRange,type=source.layoutHints?.houseType;
 return !!seed&&source.interiorId.startsWith(seed+"/")&&!!source.ownerId&&source.interiorId.endsWith("/"+source.ownerId.replace("/RESIDENT/","/RESIDENCE/"))&&
   tile.key.startsWith(seed+"/PLANET/")&&tile.size===2&&source.centreX>=tile.minX&&source.centreX<tile.minX+tile.size&&source.centreZ>=tile.minZ&&source.centreZ<tile.minZ+tile.size&&
   source.authoredStoreys===1&&source.authoredRoomCount===3&&(type==="cottage"||type==="townhouse")&&
   [3,3.5,4].includes(source.halfWidthM)&&[4,4.5,5].includes(source.halfDepthM)&&
   (source.hasWindowOpenings===true||type==="townhouse"&&source.halfDepthM===5)&&!!r&&r.every(Number.isSafeInteger)&&r[0]>=0&&[30,36].includes(r[1]-r[0]);
}
export function seededResidenceRecoveryCandidates(seed:string,source:ResidenceInteriorSource,w:number,d:number,h:number,facts?:ResidenceLayoutFacts,hasStorage=false):readonly ResidenceRoomPlan[]{
 if(![w,d,h].every(Number.isFinite)||w<2.7||d<7.6||h<2.23)return [];
 const role=ownerRole(source,facts),bits=hash(JSON.stringify([seed,source.interiorId,source.ownerId,role,facts?.zone,source.layoutHints,"layout-recovery-v1"]));
 const styles:Style[]=["compact","I","L"];if(w>=3.2&&d>=8.3)styles.push("H");
 const selected=bits%styles.length,order=[styles[selected],...styles.filter((_,i)=>i!==selected)],out:ResidenceRoomPlan[]=[];
 for(const style of order)for(const variant of [bits,bits^128^256]){
   const plan=makeStyle(source.interiorId,w,d,h,style,variant,role);
   if(!plan)continue;
   // Preserve a real food/storage function when the old owner has a hutch or
   // rack. This is semantic, not an invented wealth/class or fake owner.
   const p=hasStorage&&!plan.rooms.some(r=>r.purpose==="storage"||r.purpose==="trade-storage"||r.purpose==="tool-storage")?{...plan,rooms:plan.rooms.map((r,i)=>i===2?{...r,purpose:"storage" as const}:r)}:plan;
   if(rectangularCirculationBounds(p,[-w,0,w,d],h)&&!out.some(q=>JSON.stringify(q)===JSON.stringify(p)))out.push(p);
 }
 return out;
}
