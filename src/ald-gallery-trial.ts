import {ALD_ART_RECIPES} from "./ald-original-art-metadata.ts";
import {KERRAN_ALD_PILOT} from "./chateau-native-plan.ts";
import {seededResidenceDressing, type ResidenceDressingKind} from "./residence-dressing-art.ts";
import {seededMarketPropRecipe,marketPropRecipe,type MarketPropKind} from "./market-prop-art.ts";
import {PROP_PHYSICS_PROFILES} from "./prop-physics-profile.ts";
import {buildMedievalWoodVariant} from "./medieval-prop-wood-variants.ts";
import {CAFE_SERVING_LIMITS,type CafeServingKind} from "./cafe-serving-art.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";
import type {ThemedArtKey} from "./themed-art-geometry.ts";
import type {ResidenceTileShellPacket} from "./residence-tile-shell.ts";
import type {ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";

type Row=ThemedWorldProp&{roomKey:string;storey:number};
type Rect=readonly [number,number,number,number];
type Size=readonly [number,number,number];
const overlaps=(a:readonly number[],b:Rect,pad=0)=>a[0]<b[2]+pad&&a[2]>b[0]-pad&&a[1]<b[3]+pad&&a[3]>b[1]-pad;
function box(x:number,z:number,size:Size,yaw:number):Rect{const w=(Math.abs(Math.cos(yaw))*size[0]+Math.abs(Math.sin(yaw))*size[2])*.5,d=(Math.abs(Math.sin(yaw))*size[0]+Math.abs(Math.cos(yaw))*size[2])*.5;return [x-w,z-d,x+w,z+d];}
/** Use generated normalized tabletop plank faces, not a fictitious flat support.
 * The 0.008-unit seams between real planks are allowed only when all four
 * footprint corners and centre meet a genuine top. */
export function aldTabletopSupported(size:Size,dx:number,dz:number,foot:Size){
 const tops:Rect[]=[];buildMedievalWoodVariant({box(x,y,z,w,h,d){if(Math.abs(y+h/2-.5)<1e-7)tops.push([size[0]*(x-w/2),size[2]*(z-d/2),size[0]*(x+w/2),size[2]*(z+d/2)]);},pot(){throw new Error("table art must not use pot");}},"table",1);
 return [-foot[0]/2,0,foot[0]/2].every(x=>[-foot[2]/2,0,foot[2]/2].every(z=>tops.some(t=>dx+x>=t[0]+.0002&&dx+x<=t[2]-.0002&&dz+z>=t[1]+.0002&&dz+z<=t[3]-.0002)));
}
/** Exact native Ald owner only, two largest public galleries. Each fifteen-slot
 * addition is atomic. No other owner, floor, light, collision or budget changes. */
export function aldGalleryTrial(packet:ResidenceTileShellPacket,source:ResidenceInteriorSource,room:ResidenceDressingStreamRoom,doorX:number,
 historic:readonly Row[],reserved:readonly (readonly number[])[],mounted:(x:number,z:number,w:number,d:number)=>boolean):readonly Row[]{
 if(source.interiorId!==KERRAN_ALD_PILOT.owner||packet.tileKey!==KERRAN_ALD_PILOT.tile||!source.chateauInteriorPilot||packet.shell.storeys!==5||room.storey>1||room.storey<0||room.key!==source.interiorId+"/FLOOR/"+room.storey+"/GALLERY"||historic.length!==10||reserved.some(q=>q.length!==4||!q.every(Number.isFinite)))return [];
 const [l,n,r,f]=room.rect,baseYaw=Math.atan2(-source.sinYaw,-source.cosYaw),floor=packet.shell.floors[room.storey],lift=room.storey===0?.035:0;
 const seed=KERRAN_ALD_PILOT.seed,owner=source.interiorId,ret:Row[]=[],occupied:Rect[]=[];
 const res=(kind:ResidenceDressingKind,level=room.storey)=>{const q=seededResidenceDressing(kind,seed,owner,level);return {art:{family:"residence",kind,variant:q.condition==="maintained"?0:1} as ThemedArtKey,size:q.sizeM};};
 const market=(kind:MarketPropKind)=>{const v=seededMarketPropRecipe(kind,seed,owner,0).variant,q=marketPropRecipe(kind,v);return {art:{family:"market",kind,variant:v} as ThemedArtKey,size:q.sizeM};};
 const barrel={art:{family:"medieval",kind:"barrel",variant:seededMarketPropRecipe("woven-basket",seed,owner,0).variant} as ThemedArtKey,size:PROP_PHYSICS_PROFILES.barrel.sizeM};
 for(const row of historic){if(row.art.family!=="residence")return [];const q=packet.placement.fromWorld(row),size=res(row.art.kind).size;occupied.push(box(q.acrossM,q.inwardM,size,row.yaw-baseYaw));}
 const add=(role:string,x:number,z:number,yaw:number,model:{art:ThemedArtKey;size:Size})=>{
  x-=doorX;const b=box(x,z,model.size,yaw),w=(b[2]-b[0])/2,d=(b[3]-b[1])/2;
  if(b[0]<l+.12||b[1]<n+.12||b[2]>r-.12||b[3]>f-.12||reserved.some(t=>overlaps(t,b))||occupied.some(t=>overlaps(t,b,.12))||!mounted(x,z,w+.015,d+.015))return false;
  // Tall objects stay out of real side-window aperture bands (near z=3.05,
  // rear z=9.95); other room boundaries/doors are excluded by the prior bands.
  if((b[0]<l+.8||b[2]>r-.8)&&model.size[1]+lift>.86&&b[1]<3.71&&b[3]>2.39)return false;
  const lute=ALD_ART_RECIPES["silent-lute-display"].sizeM,aldOriginal=room.storey===0&&role==="west/service-basket"&&lute[0]<=model.size[0]&&lute[2]<=model.size[2]&&lute[1]+lift<.86&&mounted(x,z,lute[0]/2+.015,lute[2]/2+.015)?"silent-lute-display" as const:undefined;
  ret.push({id:room.key+"/hall-trial-v2/"+role,roomKey:room.key,storey:room.storey,art:model.art,...(aldOriginal?{aldOriginal}:{}),...packet.placement.toWorld(x,z,floor.yM+lift+model.size[1]/2),yaw:baseYaw+yaw});occupied.push(b);return true;
 };
 for(const side of [-1,1]){const key=side<0?"west":"east";
  if(!add(key+"/banquet-bench",side*6.35,4.49,Math.PI/2,market("street-bench"))||!add(key+"/provision-hutch",side*6.65,6.75,side<0?Math.PI/2:-Math.PI/2,res("food-hutch",1))||!add(key+"/service-basket",side*1.75,5.35,0,market("woven-basket")))return [];
 }
 if(!add("east/drink-barrel-near",2.55,5.7,0,barrel)||!add("east/drink-barrel-far",2.55,6.65,0,barrel)||!add("west/service-table",-2.45,6.1,0,res("trestle-table"))||!add("west/service-seat-front",-2.45,5.25,0,res("carved-chair"))||!add("west/service-seat-rear",-2.45,6.95,Math.PI,res("carved-chair")))return [];
 // Real plain feast items on the existing TWO banquet tables. They use the
 // same actual art scale/top, and do not create an extra table or light.
 for(const side of ["west","east"]){const table=historic.find(q=>q.id===room.key+"/hall-density-v1/"+side+"/banquet-table");if(!table||table.art.family!=="residence"||table.art.kind!=="trestle-table"||Math.abs(table.yaw-baseYaw)>.001)return [];
  const q=packet.placement.fromWorld(table),size=res("trestle-table").size,placed:Rect[]=[];
  for(const [kind,dx] of [["oat-loaf",-.205],["cut-cheese",.205]] as const){const foot=CAFE_SERVING_LIMITS[kind].sizeM,b=box(q.acrossM+dx,q.inwardM,foot,0);if(!aldTabletopSupported(size,dx,0,foot)||placed.some(t=>overlaps(t,b,.04)))return [];
   const seal=ALD_ART_RECIPES["blank-wax-seal-display"].sizeM,aldOriginal=room.storey===0&&side==="west"&&kind==="oat-loaf"&&seal[0]<=foot[0]&&seal[2]<=foot[2]&&aldTabletopSupported(size,dx,0,seal)?"blank-wax-seal-display" as const:undefined;
   ret.push({id:room.key+"/hall-trial-v2/"+side+"/"+kind,roomKey:room.key,storey:room.storey,art:{family:"cafe",kind:kind as CafeServingKind,variant:0},...(aldOriginal?{aldOriginal}:{}),...packet.placement.toWorld(q.acrossM+dx,q.inwardM,q.aboveFloorM+size[1]/2+foot[1]/2),yaw:table.yaw});placed.push(b);}
 }
 return ret.length===15?ret:[];
}
