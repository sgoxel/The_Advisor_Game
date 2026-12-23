import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import type {SettlementExteriorPlan} from "./settlement-exterior.ts";
import {isNativeTownSquareOwner} from "./town-square-dressing.ts";
import {tileForPosition,type featuresFor,type finalSurfaceAt,type Tile} from "./world.ts";

type Feature=ReturnType<typeof featuresFor>[number];
type Surface=ReturnType<typeof finalSurfaceAt>;
export type SquareXZ=readonly [number,number];
export type WestSquareEntry=Readonly<{west:number;inset:number;toe:number;end:number;half:number}>;
const HALF=.95, BURIAL=.026, BAND=.6, FINISH=.07;

export const SQUARE_WEST_TOE_Y=-BURIAL;
export const SQUARE_WEST_BAND=BAND;
export const SQUARE_WEST_FINISH=FINISH;

/** Explicitly authored ingress on the audited native park, never a generic
 * nearest-street hint. Probe only this owner's local tile generation. */
export function westSquareEntryPlan(seed:string,plan:SettlementExteriorPlan,feature:Feature,tile:Tile,
    ground:(x:number,z:number)=>Pick<Surface,"reservedUse"|"walkable"|"water"|"deckHeight"|"groundHeight">):WestSquareEntry|undefined{
  if(tile.level!==17||tile.size!==2||!isNativeTownSquareOwner(seed,plan,feature)||
     tile.key!==tileForPosition(feature.x,feature.z,17).key||feature.parkShape!=="octagon"||
     feature.widthM!==30.5||feature.depthM!==23||feature.variant!==903976400)return;
  const west=-feature.widthM/2,toe=west-.9,inset=west+BAND,end=inset+1.5,
    {x,z,y,yawRad}=feature,m=sourceUnitsPerMetreAt(z),c=Math.cos(yawRad!),s=Math.sin(yawRad!);
  // Same dry, continuous native city apron. Refuse even a little terrace/lip
  // or another known surface owner instead of adding unsupported geometry.
  for(let i=0;i<=14;i++)for(let j=-4;j<=4;j++){
    const a=toe-.75+i*(end+.27-toe+.75)/14,b=j*.3;
    const q=ground(x+(a*c+b*s)*m.x,z+(-a*s+b*c)*m.z);
    if(!q.walkable||q.water.kind!=="none"||q.deckHeight!==null||q.reservedUse!==plan.placeCode||
       !Number.isFinite(q.groundHeight)||Math.abs(q.groundHeight-y)>.004)return;
  }
  return {west,inset,toe,end,half:HALF};
}

/** Clip one original stock fan triangle around the rectangular entry cut.
 * Keep triangles outside the cut identical; cut portions retain existing
 * height, tint, winding and slab outline. */
export function westSquareOutside(face:readonly SquareXZ[],entry:WestSquareEntry):readonly (readonly SquareXZ[])[]{
  if(face.every(p=>p[1]>=entry.half)||face.every(p=>p[1]<=-entry.half)||face.every(p=>p[0]>=entry.end))return [face];
  const clip=(poly:readonly SquareXZ[],axis:0|1,pos:number,sign:1|-1)=>{
    const next:SquareXZ[]=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],da=sign*(a[axis]-pos),db=sign*(b[axis]-pos);
      if(da>=0)next.push(a);
      if(da*db<0){const t=da/(da-db);next.push(axis===0?[pos,a[1]+t*(b[1]-a[1])]:[a[0]+t*(b[0]-a[0]),pos]);}
    }
    return next;
  };
  const band=clip(clip(face,1,-entry.half,1),1,entry.half,-1),cut=clip(band,0,entry.end,-1);
  const area=cut.reduce((sum,[x,z],i)=>{
    const [a,b]=cut[(i+1)%cut.length];return sum+x*b-z*a;
  },0);
  if(Math.abs(area)<1e-8)return [face];
  const low=clip(face,1,-entry.half,-1),high=clip(face,1,entry.half,1),mid=clip(band,0,entry.end,1);
  return [low,high,mid].filter(p=>p.length>=3);
}
