/** Bounded hall dressing slots in the certified native metre frame. Only
 * large halls are expanded: private chambers retain their existing receipts.
 * Seating faces its trestle; the outer/rear slots serve as storage. */
import type {ResidenceDressingKind} from "./residence-dressing-art.ts";
export type HallSlot=readonly [kind:ResidenceDressingKind,x:number,z:number,yaw:number,role:string];
export const HALL_PROP_TARGET={keep:15,gallery:10} as const;
export function hallDressingSlots(gallery:boolean,doorX:number):readonly HallSlot[]{
 return [-1,1].flatMap(side=>{
  const x=(gallery?2.45:2.7)*side-doorX,tableZ=gallery?3.7:6.7;
  const base:HallSlot[]=[
   ["trestle-table",x,tableZ,0,"banquet-table"],
   ["carved-chair",x,tableZ-.95,0,"banquet-seat-front"],
   ["carved-chair",x,tableZ+.95,Math.PI,"banquet-seat-rear"],
   ["travel-trunk",side*(gallery?6.25:4.1)-doorX,gallery?5.7:11.5,Math.PI,"storage-trunk"],
  ];
  if(!gallery)base.push(["food-hutch",side*6-doorX,11.6,Math.PI,"provision-hutch"],
   ["low-stool",side*3.2-doorX,10.3,Math.PI,"service-seat"]);
  return base.map(([kind,a,b,yaw,role])=>[kind,a,b,yaw,(side<0?"west/":"east/")+role] as const);
 });
}
