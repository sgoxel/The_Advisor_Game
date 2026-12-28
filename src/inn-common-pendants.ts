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
 const table=decor.decor.find(row=>row.recipe.key==="trestle-table"),reachM=3;
 const candidates=regions.map((rect,i)=>{
   const key=source.interiorId+"/COMMON-GROUND-VISUAL-LIGHT/"+i,[left,near,right,far]=rect;
   const cx=(left+right)/2,cz=(near+far)/2;
   // The only shifted mount follows the actual supported table footprint in
   // the rear-left visual quadrant, never a named inn or absolute coordinate.
   const preferred=i===2&&table&&table.centerM[0]-.14>left&&table.centerM[0]+.14<right&&
     table.centerM[2]-.14>near&&table.centerM[2]+.14<far?[table.centerM[0],table.centerM[2]] as const:undefined;
   const lamp=residenceRoomPendant(p,tile,{key,storey:0,rect,floorYM:0,...(preferred?{preferredLantern:preferred}:{})},source.interiorId);
   if(!lamp?.residenceLight||lamp.residenceLight.roomKey!==key)return;
   const loc=p.placement.fromWorld(lamp),x=loc.acrossM,z=loc.inwardM;
   const at=(a:number,b:number)=>Math.abs(x-a)<.001&&Math.abs(z-b)<.001;
   // A failed preferred mount may use the native centre, not an invented
   // intermediate placement. The native helper checks nine physical pairs.
   if(!at(cx,cz)&&!(preferred&&at(...preferred)))return;
   const [sl,sn,sr,sf]=p.shell.stairs[0].opening;
   if(!(x+.14<sl||x-.14>sr||z+.14<sn||z-.14>sf))return;
   const clear=Math.min(x-left,right-x,z-near,far-z)-.12;
   if(clear<=0)return;
   // Full shadowless sphere/cone intersection stays horizontally inside its
   // actual visual region, even below the slab. No global material or light
   // setting changes; other residence lanterns retain their original reach.
   const cone=Math.min(lamp.residenceLight.outerConeDeg,Math.asin(Math.min(1,clear/reachM))*180/Math.PI);
   if(!Number.isFinite(cone)||cone<=0)return;
   return {key,rect,local:[x,z] as const,lamp:{...lamp,residenceLight:{...lamp.residenceLight,rangeM:reachM,outerConeDeg:cone}}};
 });
 const valid=candidates.every(c=>c!==undefined)&&r-l<=20&&f-n<=20?candidates.filter(c=>c!==undefined):[];
 const mounts=valid.length===4&&[[0,1],[0,2],[1,3],[2,3]].every(([a,b])=>Math.hypot(valid[a].local[0]-valid[b].local[0],valid[a].local[1]-valid[b].local[1])<10)?valid:[];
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
