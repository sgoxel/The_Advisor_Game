import {planWoodTabletops} from "./wood-tabletop-placement.ts";
import {aldGalleryTrial} from "./ald-gallery-trial.ts";
import {hallDressingSlots,HALL_PROP_TARGET} from "./fortification-hall-dressing.ts";
import {KEEP_PILOT} from "./keep-native-plan.ts";
import {certifiedChateauOwner} from "./chateau-native-plan.ts";
import {LocalRenderFrame} from "./render-frame.ts";
import type {buildResidenceTileShell} from "./residence-tile-shell.ts";
import {residenceActualPlane} from "./residence-room-light.ts";
import {createResidenceDressingStream,residenceDressingRooms,type ResidenceDressingStreamRoom} from "./residence-dressing-stream.ts";
import {seededResidenceDressing,type ResidenceDressingKind} from "./residence-dressing-art.ts";
import type {ResidenceInteriorSource} from "./residence-interior-source.ts";
import type {ThemedWorldProp} from "./themed-world-scene.ts";
import type {Tile} from "./world.ts";
type Packet=NonNullable<ReturnType<typeof buildResidenceTileShell>>;
type KeepRow=ThemedWorldProp&{roomKey:string;storey:number};
type LightStation=readonly [number,number];
/** The four existing gallery circuits flank the real front and rear
 * cross-aisles. Their stations follow the admitted floor/room/stair geometry,
 * irrespective of SEED, owner, door offset or number of floors.
 * The caller still verifies all actual floor/ceiling mounts. */
export function galleryLanternStations(packet:Pick<Packet,"shell">,room:ResidenceDressingStreamRoom):readonly LightStation[]|undefined{
 const floor=packet.shell.floors[room.storey],authored=packet.shell.fortificationRoomPlans?.[room.storey];
 if(!floor||!authored?.rooms.some(r=>r.id===room.key)||!room.key.endsWith("/GALLERY")||Math.abs(floor.yM-room.floorYM)>.001)return;
 const [l,n,r,f]=room.rect,w=r-l,d=f-n,mid=(l+r)/2;
 if(![l,n,r,f].every(Number.isFinite)||w<4||d<3)return;
 const flights=packet.shell.stairs.filter(s=>s.fromLevel===room.storey||s.toLevel===room.storey);
 if(!flights.length)return;
 const front=Math.min(...flights.map(s=>s.startZM)),back=Math.max(...flights.map(s=>s.endZM));
 if(![front,back].every(Number.isFinite)||front<=n||back>=f||back<=front)return;
 // Set back from stair ends, but close enough to the circulation stations
 // to avoid the old centreward cluster. Equal lateral spacing preserves four
 // independent stock IDs and the open central axis.
 const near=n+(front-n)*.75,far=back+(f-back)*.35;
 const lateral=w*.24,rows:readonly LightStation[]=[[mid-lateral,near],[mid+lateral,near],[mid-lateral,far],[mid+lateral,far]];
 return rows.every(([x,z])=>x-l>.15&&r-x>.15&&z-n>.15&&f-z>.15&&
   flights.every(s=>x+.15<s.opening[0]||x-.15>s.opening[2]||z+.15<s.startZM||z-.15>s.endZM))?rows:undefined;
}
/** Exact installed native floor and ceiling (not approximate height), no
 * content until the pre-existing Debug-only portal has been authorized. */
export function createKeepFloorDressing(packet:Packet,tile:Pick<Tile,"key"|"minX"|"minZ"> & {size:number},source:ResidenceInteriorSource,authorized:()=>boolean){
 const profile=certifiedChateauOwner(source.interiorId);
 const chateau=source.chateauInteriorPilot===true&&profile!==undefined&&tile.key===profile.tile&&
  packet.shell.storeys===profile.storeys&&packet.shell.storeys===source.authoredStoreys&&packet.shell.storeys>=4&&packet.shell.storeys<=5&&packet.shell.fortificationRoomPlans?.length===packet.shell.storeys;
 const seed=source.interiorId.split("/")[0];
 const generic=source.keepInteriorPilot===true&&Number.isFinite(source.entranceAcrossM)&&Math.abs(source.entranceAcrossM!)<=2.2&&source.interiorId.endsWith("/PLOT/KEEP")&&tile.key.startsWith(seed+"/PLANET/")&&packet.portalKey===JSON.stringify([seed,source.interiorId,source.recipeVersion]);
 const keep=source.keepInteriorPilot===true&&packet.shell.storeys===3&&(source.interiorId===KEEP_PILOT.id&&tile.key===KEEP_PILOT.tile||generic);
 if(!keep&&!chateau||source.ownerId||packet.tileKey!==tile.key||!source.closedLeafDetailRange)return;
 const doorX=chateau?(packet.placement.fromWorld({x:source.centreX,z:source.centreZ,y:source.centreY}).acrossM*-1):generic?source.entranceAcrossM!:0;
 const dressingSeed=profile?.seed??(generic?seed:KEEP_PILOT.seed);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),rooms=residenceDressingRooms(packet,source.interiorId);
 const planFloor=(room:ResidenceDressingStreamRoom)=>{
   const floor=packet.shell.floors[room.storey],upper=packet.shell.floors[room.storey+1],roof=upper?upper.yM-packet.shell.slabThicknessM:packet.shell.ceiling.yM;
   if(!floor||roof-floor.yM<2.2)return [];
   const mounted=(x:number,z:number,w:number,d:number)=>[-w,0,w].every(dx=>[-d,0,d].every(dz=>residenceActualPlane(packet,frame,x+dx,z+dz,floor.yM,true)));
   const content:KeepRow[]=[],[l,n,r,f]=room.rect;
   const side=room.key.endsWith("/CHAMBER/0")?-1:1,gallery=room.key.endsWith("/GALLERY");
   const fixturePositions:readonly [ResidenceDressingKind,number,number][]=chateau?
    gallery?[["trestle-table",-5.7-doorX,1.65],["low-stool",6.15-doorX,7.8]]:
    [[room.storey===0?"travel-trunk":side<0?"food-hutch":"low-stool",side*5.7-doorX,11.3]]:
    [["low-stool",-3.6-doorX,5.4],["travel-trunk",3.6-doorX,5.4],["trestle-table",-doorX,9.4]];
   for(const [kind,x,z] of fixturePositions){
     const recipe=seededResidenceDressing(kind,dressingSeed,source.interiorId,room.storey),[w,h,d]=recipe.sizeM;
     if(!mounted(x,z,w/2+.015,d/2+.015))continue;
     const q=packet.placement.toWorld(x,z,floor.yM+h/2+.035*(floor.level===0?1:0));
     content.push({id:room.key+"/"+kind,roomKey:room.key,storey:room.storey,art:{family:"residence",kind,variant:recipe.condition==="maintained"?0:1},...q,yaw:0});
   }
   // Expand only the large native hall, preserving existing props/IDs and all
   // private room furniture. No new geometry or light is created at a distance.
   if(!chateau||gallery){
     const occupied=content.map(row=>{const a=packet.placement.fromWorld(row),recipe=seededResidenceDressing((row.art as {kind:ResidenceDressingKind}).kind,dressingSeed,source.interiorId,room.storey);
       const half=Math.hypot(recipe.sizeM[0],recipe.sizeM[2])/2;return [a.acrossM-half,a.inwardM-half,a.acrossM+half,a.inwardM+half];});
     const overlaps=(a:readonly number[],b:readonly number[],pad=0)=>a[0]<b[2]+pad&&a[2]>b[0]-pad&&a[1]<b[3]+pad&&a[3]>b[1]-pad;
     const reserved:readonly (readonly number[])[]=[[-1.1,n,1.1,f],...(generic?[[-1.1-doorX,n,1.1-doorX,f]]:[]),
       ...packet.shell.stairs.filter(s=>s.fromLevel===room.storey||s.toLevel===room.storey).map(s=>[s.opening[0]-.35,s.startZM-.6,s.opening[2]+.35,s.endZM+.7]),
       ...(chateau?[[-7.1-doorX,.42,7.1-doorX,1.8],[-7.1-doorX,7.3,7.1-doorX,8.74]]:
         [[-7.05-doorX,2.95,7.05-doorX,4.02],[-7.05-doorX,7.97,7.05-doorX,9.1],[-7.5-doorX,0,-4.3-doorX,3.2],[4.3-doorX,0,7.5-doorX,3.2]])];
     const target=chateau?HALL_PROP_TARGET.gallery:HALL_PROP_TARGET.keep;
     for(const [kind,x,z,yaw,role] of hallDressingSlots(chateau,doorX)){
       const recipe=seededResidenceDressing(kind,dressingSeed,source.interiorId,room.storey),[w,h,d]=recipe.sizeM;
       const box=[x-w/2,z-d/2,x+w/2,z+d/2];
       if(content.length>=target||box[0]<l+.12||box[1]<n+.12||box[2]>r-.12||box[3]>f-.12||
         reserved.some(a=>overlaps(a,box))||occupied.some(a=>overlaps(a,box,.12))||!mounted(x,z,w/2+.015,d/2+.015))continue;
       const q=packet.placement.toWorld(x,z,floor.yM+h/2+.035*(floor.level===0?1:0));
       content.push({id:room.key+"/hall-density-v1/"+role,roomKey:room.key,storey:room.storey,art:{family:"residence",kind,variant:recipe.condition==="maintained"?0:1},...q,yaw:Math.atan2(-source.sinYaw,-source.cosYaw)+yaw});
       occupied.push(box);
     }
     content.push(...aldGalleryTrial(packet,source,room,doorX,content,reserved,mounted));
     content.push(...planWoodTabletops(dressingSeed,packet,source,room,content,mounted));
   }
   const stockPositions:readonly LightStation[]=chateau?gallery?[[-3.4-doorX,1.4],[3.4-doorX,1.4],[-2-doorX,5.7],[2-doorX,5.7]]:[[side*3.6-doorX,10.8]]:[[-3-doorX,3.5],[3-doorX,3.5],[-3-doorX,9.4],[3-doorX,9.4]];
   const fitsLight=(x:number,z:number)=>mounted(x,z,.14,.14)&&[-.14,0,.14].every(dx=>[-.14,0,.14].every(dz=>residenceActualPlane(packet,frame,x+dx,z+dz,roof,false)));
   const proposed=chateau&&gallery?galleryLanternStations(packet,room):undefined;
   // Never trade an installed light for an unsupported one. Keep all four
   // stock stations if any new mounting plane cannot be certified.
   const positions=proposed?.every(([x,z])=>fitsLight(x,z))?proposed:stockPositions;
   for(const [i,[x,z]] of positions.entries()){
     if(!fitsLight(x,z))continue;
     const world=packet.placement.toWorld(x,z,roof-.16),rangeM=roof-.16-.12-floor.yM+.06;
     const turretClear=Math.hypot(Math.max(4.3-Math.abs(x+doorX),0),Math.max(z-3.2,0));
     const clear=Math.min(x-l,r-x,z-n,f-z,chateau?99:turretClear)-.15;
     if(rangeM<=0||clear<=0)continue;
     content.push({id:room.key+"/ceiling-lantern-v1/"+i,roomKey:room.key,storey:room.storey,art:{family:"residence-light",kind:"suspended-candle-lantern",variant:0},...world,yaw:0,residenceLight:{roomKey:room.key,rangeM,outerConeDeg:Math.min(55,Math.atan2(clear,rangeM)*180/Math.PI),intensity:2.6,color:[1,.72,.36]}});
   }
   return content;
 };
 const stream=createResidenceDressingStream(packet,source.interiorId,keys=>authorized()?rooms.filter(r=>keys?.has(r.key)).flatMap(planFloor):[],row=>row,undefined,true);
 return {...stream,get props(){return stream.props;},update(point:Parameters<typeof stream.update>[0],now:number,admit:boolean){return stream.update(point,now,admit&&authorized());},activeRoom(point:Parameters<typeof stream.activeRoom>[0]){return authorized()?stream.activeRoom(point):undefined;}};
}
