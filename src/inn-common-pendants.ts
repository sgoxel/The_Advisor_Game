import {planInnCommonDecor} from "./inn-common-decor.ts";
import {residenceRoomPendant} from "./residence-room-light.ts";
import type {ThemedWorldSource} from "./themed-world-scene.ts";

/** Four native visual mounting regions, not rooms, circuits, guest facilities,
 * or a new occupancy/state model. The existing renderer owns its one active
 * spot and admits each shared instance under the unchanged global budget. */
export function planInnCommonPresentation(...args:Parameters<typeof planInnCommonDecor>){
 const [tile,p,source]=args,decor=planInnCommonDecor(...args);if(!decor)return;
 const [l,n,r,f]=p.shell.floors[0].panels[0],mx=(l+r)/2,mz=(n+f)/2;
 const regions=[[l,n,mx,mz],[mx,n,r,mz],[l,mz,mx,f],[mx,mz,r,f]] as const;
 const candidates=regions.map((rect,i)=>{
   const key=source.interiorId+"/COMMON-GROUND-VISUAL-LIGHT/"+i;
   const lamp=residenceRoomPendant(p,tile,{key,storey:0,rect,floorYM:0},source.interiorId);
   if(!lamp?.residenceLight||lamp.residenceLight.roomKey!==key)return;
   const loc=p.placement.fromWorld(lamp),cx=(rect[0]+rect[2])/2,cz=(rect[1]+rect[3])/2;
   // Only exact verified centers, not the helper's alternate candidates:
   // no shifted layouts or spacing claim when a native support rejects.
   if(Math.abs(loc.acrossM-cx)>.001||Math.abs(loc.inwardM-cz)>.001)return;
   const [sl,sn,sr,sf]=p.shell.stairs[0].opening;
   if(!(cx+.14<sl||cx-.14>sr||cz+.14<sn||cz-.14>sf))return;
   return {key,rect,lamp};
 });
 const mounts=candidates.every(c=>c!==undefined)&&r-l<=20&&f-n<=20?candidates.filter(c=>c!==undefined):[];
 const props=[...decor.visual.props,...mounts.map(m=>m.lamp)];
 const variants:readonly ThemedWorldSource[]=mounts.map(m=>({...decor.visual,props,residenceLightRoom:m.key}));
 const same=(a:typeof decor.owner)=>a.tileKey===decor.owner.tileKey&&a.serial===decor.owner.serial&&a.seed===decor.owner.seed&&a.interiorId===decor.owner.interiorId;
 return {decor,mounts,sourceAt(point:Readonly<{acrossM:number;inwardM:number;aboveFloorM:number;grounded:boolean}>,
  current:Readonly<{installed:typeof decor.owner;opened:typeof decor.owner;authorized:boolean}>):ThemedWorldSource|undefined{
   if(!current.authorized||!same(current.installed)||!same(current.opened)||!point.grounded||
     ![point.acrossM,point.inwardM,point.aboveFloorM].every(Number.isFinite)||Math.abs(point.aboveFloorM)>.12||
     point.acrossM<l||point.acrossM>r||point.inwardM<=n+.12||point.inwardM>=f)return;
   if(mounts.length!==4)return decor.visual;
   const index=(point.acrossM<mx?0:1)+(point.inwardM<mz?0:2);
   return variants[index];
 }};
}
