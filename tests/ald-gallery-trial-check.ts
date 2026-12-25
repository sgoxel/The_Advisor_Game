import {ALD_ART_RECIPES,aldArtSlot,aldArtReplacement,ALD_ART_ROOM} from "../src/ald-original-art-metadata.ts";
import assert from "node:assert/strict";
import {aldGalleryTrial,aldTabletopSupported} from "../src/ald-gallery-trial.ts";
import {themedArtGeometry} from "../src/themed-art-geometry.ts";
import {residenceActualPlane} from "../src/residence-room-light.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import type {ResidenceTileShellPacket} from "../src/residence-tile-shell.ts";
import type {ResidenceInteriorSource} from "../src/residence-interior-source.ts";
import type {ResidenceDressingStreamRoom} from "../src/residence-dressing-stream.ts";
import type {ThemedWorldProp} from "../src/themed-world-scene.ts";
import type {Tile} from "../src/world.ts";
type Rect=readonly [number,number,number,number];
export function assertAldGalleryTrial(p:ResidenceTileShellPacket,tile:Tile,room:ResidenceDressingStreamRoom,own:readonly ThemedWorldProp[],doorX:number,source:ResidenceInteriorSource){
 const runtimeDoorX=-p.placement.fromWorld({x:source.centreX,z:source.centreZ,y:source.centreY}).acrossM;assert(Math.abs(runtimeDoorX-doorX)<1e-6);doorX=runtimeDoorX;
 const trial=own.filter(q=>q.id.includes("/hall-trial-v2/")),old=own.filter(q=>!q.residenceLight&&!q.id.includes("/hall-trial-v2/")),baseYaw=Math.atan2(-source.sinYaw,-source.cosYaw),frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),[l,n,r,f]=room.rect;
 assert.equal(old.length,10);assert.equal(trial.length,15);assert.equal(new Set(own.filter(q=>!q.residenceLight).map(q=>q.art.kind)).size,10);assert.equal(own.filter(q=>q.residenceLight).length,4);
 const reserved:Rect[]=[[-1.1,n,1.1,f],[-7.1-doorX,.42,7.1-doorX,1.8],[-7.1-doorX,7.3,7.1-doorX,8.74],...p.shell.stairs.filter(s=>s.fromLevel===room.storey||s.toLevel===room.storey).map(s=>[s.opening[0]-.35,s.startZM-.6,s.opening[2]+.35,s.endZM+.7] as const)];
 const bounds=(q:ThemedWorldProp)=>{const art=themedArtGeometry(q.art)!;assert(art&&art.triangles<=324);const {acrossM:x,inwardM:z,aboveFloorM:y}=p.placement.fromWorld(q),a=q.yaw-baseYaw,w=(Math.abs(Math.cos(a))*art.sizeM[0]+Math.abs(Math.sin(a))*art.sizeM[2])/2,d=(Math.abs(Math.sin(a))*art.sizeM[0]+Math.abs(Math.cos(a))*art.sizeM[2])/2;return {x,z,y,w,d,art,box:[x-w,z-d,x+w,z+d] as Rect};};
 const separated=(a:Rect,b:Rect,pad=0)=>a[2]<=b[0]-pad||a[0]>=b[2]+pad||a[3]<=b[1]-pad||a[1]>=b[3]+pad;
 const oldBoxes=old.map(bounds).map(q=>q.box),newBoxes:Rect[]=[];
 for(const q of trial){const a=bounds(q),{box:b,art,x,z,y,w,d}=a;
  if(q.art.family==="cafe"){const side=q.id.includes("/west/")?"west":"east",table=old.find(t=>t.id.endsWith("/hall-density-v1/"+side+"/banquet-table"));assert(table);const t=bounds(table);assert(Math.abs(y-art.sizeM[1]/2-t.y-t.art.sizeM[1]/2)<.001);assert(aldTabletopSupported(t.art.sizeM,x-t.x,z-t.z,art.sizeM));continue;}
  assert(Math.abs(y-art.sizeM[1]/2-room.floorYM-(room.storey===0?.035:0))<.004);assert(b[0]>=l+.12&&b[1]>=n+.12&&b[2]<=r-.12&&b[3]<=f-.12);
  assert(reserved.every(t=>separated(t,b)));assert([...oldBoxes,...newBoxes].every(t=>separated(t,b,.119)));
  for(const dx of [-w,0,w])for(const dz of [-d,0,d])assert(residenceActualPlane(p,frame,x+dx,z+dz,room.floorYM,true));
  newBoxes.push(b);
 }
 assert.equal(newBoxes.length,11);
 const marked=trial.filter(q=>q.aldOriginal);assert.equal(marked.length,room.storey===0?2:0);
 for(const old of marked){const slot=aldArtSlot({id:"residence/"+source.interiorId,serial:7,residenceLightRoom:ALD_ART_ROOM},old);assert(slot);const recipe=ALD_ART_RECIPES[slot.kind],replacement=aldArtReplacement(old,slot),q=p.placement.fromWorld(replacement);assert.equal(replacement.id,old.id);assert.equal(replacement.x,old.x);assert.equal(replacement.z,old.z);
  if(slot.kind==="silent-lute-display"){assert(Math.abs(q.aboveFloorM-recipe.sizeM[1]/2-.035)<.004);for(const dx of [-recipe.sizeM[0]/2,0,recipe.sizeM[0]/2])for(const dz of [-recipe.sizeM[2]/2,0,recipe.sizeM[2]/2])assert(residenceActualPlane(p,frame,q.acrossM+dx,q.inwardM+dz,0,true));}
  else {const table=oldBoxes.length&&own.find(t=>t.id.endsWith("/hall-density-v1/west/banquet-table"));assert(table);const t=bounds(table);assert(aldTabletopSupported(t.art.sizeM,q.acrossM-t.x,q.inwardM-t.z,recipe.sizeM));assert(Math.abs(q.aboveFloorM-recipe.sizeM[1]/2-t.y-t.art.sizeM[1]/2)<.001);}
 }
 assert(!aldTabletopSupported([.9,.72,.54],.42,0,[.28,.145,.28]));
 const rows=old.map(q=>({...q,roomKey:room.key,storey:room.storey}));assert.deepEqual(aldGalleryTrial(p,source,room,doorX,rows,reserved,(x,z,w,d)=>[-w,0,w].every(dx=>[-d,0,d].every(dz=>residenceActualPlane(p,frame,x+dx,z+dz,room.floorYM,true)))),trial,"seeded exact rerender preserves all 15 IDs, poses and art");assert.deepEqual(aldGalleryTrial(p,source,room,doorX,rows,reserved,()=>false),[],"missing real support cannot partially fill a trial gallery");
 assert.deepEqual(aldGalleryTrial(p,{...source,interiorId:"foreign"},room,doorX,rows,reserved,()=>true),[],"no foreign owner trial");
}
