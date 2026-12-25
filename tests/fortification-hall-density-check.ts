import assert from "node:assert/strict";
import {themedArtGeometry,themedArtId} from "../src/themed-art-geometry.ts";
import {THEMED_PROP_BUDGETS} from "../src/themed-render-budget.ts";
import {residenceActualPlane} from "../src/residence-room-light.ts";
import {LocalRenderFrame} from "../src/render-frame.ts";
import type {ThemedWorldProp} from "../src/themed-world-scene.ts";
import type {residenceDressingRooms} from "../src/residence-dressing-stream.ts";
import type {buildResidenceTileShell} from "../src/residence-tile-shell.ts";
import type {Tile} from "../src/world.ts";
// Independent exact native receipt check: new furniture only, preserving the
// legacy collision contract while reserving visible clear movement lanes.
export function assertHallDensity(packet:NonNullable<ReturnType<typeof buildResidenceTileShell>>,tile:Tile,room:ReturnType<typeof residenceDressingRooms>[number],own:readonly ThemedWorldProp[],gallery:boolean){
 const props=own.filter(q=>!q.residenceLight),added=props.filter(q=>q.id.includes("/hall-density-v1/"));
 assert.equal(added.length,gallery?8:12);
 assert.deepEqual(props.filter(q=>!q.id.includes("/hall-density-v1/")).map(q=>q.id.slice(room.key.length+1)).sort(),gallery?["low-stool","trestle-table"]:["low-stool","travel-trunk","trestle-table"]);
 const frame=new LocalRenderFrame(tile.minX+tile.size/2,tile.minZ+tile.size/2),boxes=added.map(q=>{
  const geo=themedArtGeometry(q.art)!;assert(geo&&geo.triangles<=324);
  const [w,h,d]=geo.sizeM,{acrossM:x,inwardM:z,aboveFloorM:y}=packet.placement.fromWorld(q);
  assert(Math.abs(y-h/2-room.floorYM-(room.storey===0?.035:0))<.004);
  for(const dx of [-w/2,0,w/2])for(const dz of [-d/2,0,d/2])assert(residenceActualPlane(packet,frame,x+dx,z+dz,room.floorYM,true));
  const b=[x-w/2,z-d/2,x+w/2,z+d/2];
  assert(b[0]>=room.rect[0]&&b[1]>=room.rect[1]&&b[2]<=room.rect[2]&&b[3]<=room.rect[3]);
  assert(b[0]>1.1||b[2]<-1.1,"central egress is clear");
  for(const s of packet.shell.stairs.filter(s=>s.fromLevel===room.storey||s.toLevel===room.storey))assert(b[0]>=s.opening[2]+.35||b[2]<=s.opening[0]-.35||b[1]>=s.endZM+.7||b[3]<=s.startZM-.6,"stair and landing are clear");
  return b;
 });
 for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){const a=boxes[i],b=boxes[j];assert(a[2]<b[0]-.11||a[0]>b[2]+.11||a[3]<b[1]-.11||a[1]>b[3]+.11,"new prop footprints separated");}
 const kinds=new Set(added.map(p=>p.art.kind));for(const k of ["trestle-table","carved-chair","travel-trunk"])assert(kinds.has(k));
}
export function hallRenderBudget(rows:readonly ThemedWorldProp[]){
 const triangles=rows.reduce((sum,r)=>sum+themedArtGeometry(r.art)!.triangles,0),groups=new Set(rows.map(r=>themedArtId(r.art))).size,limits=THEMED_PROP_BUDGETS.low;
 assert(rows.length<=limits.count&&triangles<=limits.triangles&&groups<=limits.groups,JSON.stringify({count:rows.length,triangles,groups,limits}));
 return {count:rows.length,triangles,groups};
}
