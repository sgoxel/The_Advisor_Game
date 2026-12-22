import {matchesCaveDressingCommit,type CaveDressingCommit} from "./cave-dressing-runtime-source.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";
import {nearbyCaveSections} from "./cave-room-plan.ts";
import type {InspectionBounds} from "./inspection-contact.ts";
import type {InspectionPoint} from "./inspection-locomotion.ts";
import {MEDIEVAL_POI_DRESSING_ART,medievalPoiDressingVariant} from "./medieval-poi-dressing-art.ts";
import {SUNKEN_STAIR_LANDING_END_M,SUNKEN_STAIR_VERSION} from "./sunken-stair-approach.ts";
import {planSunkenStairInterior,sunkenStairFloor} from "./sunken-stair-plan.ts";

export const ASH_DUNGEON_SEED="ADVISOR-0126-ALDERWICK";
export const ASH_DUNGEON_ID=ASH_DUNGEON_SEED+"/WILDERNESS/828/31/1";
export const ASH_DUNGEON_SECTION=ASH_DUNGEON_ID+"/SUNKEN/CAVERN";
const MODELS=["carved-fragment","fallen-capital"] as const;
const SAMPLES=[-.5,-.25,0,.25,.5] as const,SLOTS=12;
const PATH_EXTRA_M=.12,WALL_PAD_M=.16,PROP_PAD_M=.08,FIXTURE_PAD_M=.65;
const FLOOR_TOLERANCE_M=.001,MAX_STONE_EMBED_M=.085;
type Model=(typeof MODELS)[number];
type V=readonly [number,number];
type LocalGround=(x:number,z:number,enteredId:string)=>Readonly<{owner:string;heightM:number;slope:number}>|undefined;

export type AshDungeonNativeSection=Readonly<{
  /** Caller must attest the currently installed stock sunken-stair packet;
   * no planned/synthetic shell, external ground, or other active collision owner. */
  stockShell:"sunken-stair-v1";loadedSectionIds:readonly string[];loadedSectionKey:string;
  localGround:LocalGround;
  /** The installed underground contact's opaque faces, not open world terrain. */
  activeSolids(bounds:InspectionBounds,enteredId:string):readonly unknown[]|undefined;
}>;
type Movement=Readonly<{
  project(x:number,z:number,relativeY:number):InspectionPoint;
  toSource(x:number,z:number):Readonly<{x:number;z:number}>;
}>;
export type AshDungeonDressingReceipt=Readonly<{
  id:string;art:Readonly<{family:"poi";kind:Model;variant:number}>;
  x:number;y:number;z:number;yaw:number;
  /** Local contact evidence for the caller; y above is already the mesh centre. */
  support:Readonly<{x:number;z:number;floorBaseM:number;embedM:number;radiusM:number}>;
}>;
const EMPTY:readonly AshDungeonDressingReceipt[]=Object.freeze([]);
const unit=(s:string)=>{
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return (h>>>0)/4294967296;
};
function segmentDistance(x:number,z:number,a:V,b:V){
  const dx=b[0]-a[0],dz=b[1]-a[1],length2=dx*dx+dz*dz;
  const t=length2>0?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length2)):0;
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}

/** One bounded source-only pilot: two existing dungeon masonry silhouettes,
 * late in Ash's genuine cavern. External scene code still owns install,
 * fixture freshness and withdrawal; this function never changes native
 * geometry, collision, shadow or lamp state. */
export function planAshDungeonDressing(seed:string,mouth:CaveMouthReceipt,section:AshDungeonNativeSection,
  commit:CaveDressingCommit,movement:Movement):readonly AshDungeonDressingReceipt[]{
  if(seed!==ASH_DUNGEON_SEED||mouth.interiorId!==ASH_DUNGEON_ID||
     commit.sectionId!==ASH_DUNGEON_SECTION||section.stockShell!==SUNKEN_STAIR_VERSION||
     ![mouth.sourceX,mouth.sourceZ,mouth.yawRad,mouth.thresholdHeightM].every(Number.isFinite)||
     !matchesCaveDressingCommit(mouth,commit,section.loadedSectionKey,section.loadedSectionIds))return EMPTY;
  const fixtures=commit.fixtures.rects;
  if(fixtures.length>32||fixtures.some(q=>![q.x0,q.x1,q.z0,q.z1].every(Number.isFinite)||
     q.x0>=q.x1||q.z0>=q.z1))return EMPTY;
  const plan=planSunkenStairInterior(seed,{interiorId:mouth.interiorId,ownerKey:mouth.tileKey,recipeVersion:SUNKEN_STAIR_VERSION});
  const room=plan?.rooms.find(q=>q.id===commit.sectionId);
  if(!plan||!room||room.role!=="hall")return EMPTY;
  const roster=[...nearbyCaveSections(plan,room.id)].sort(),nativeRoster=[...section.loadedSectionIds].sort();
  if(roster.length!==nativeRoster.length||roster.some((id,i)=>id!==nativeRoster[i])||roster.join("|")!==section.loadedSectionKey)
    return EMPTY;
  const owners=new Map(plan.rooms.map(q=>[q.id,q])),[cx,cz]=room.point;
  const phase=unit(JSON.stringify([seed,room.id,"ashes-rim-v1"]))*Math.PI*2,rows:AshDungeonDressingReceipt[]=[];
  for(const model of MODELS){
    const spec=MEDIEVAL_POI_DRESSING_ART[model],[w,d]=spec.footprintM,pad=PROP_PAD_M+spec.minLandmarkBufferM;
    const radius=Math.hypot(w/2+pad,d/2+pad),line=room.radiusM-WALL_PAD_M-radius-.15;
    if(line<=0||spec.heightM+.26>=room.clearanceM)continue;
    for(let i=0;i<SLOTS;i++){
      const key=JSON.stringify([seed,room.id,"ashes-rim-v1",model,i]),theta=phase+(i+unit(key)*.2)*Math.PI*2/SLOTS;
      const x=cx+line*Math.cos(theta),z=cz+line*Math.sin(theta);
      if(z-radius<=SUNKEN_STAIR_LANDING_END_M+3||
         plan.links.some(l=>{
           const a=owners.get(l.from),b=owners.get(l.to);
           return !a||!b||segmentDistance(x,z,[a.point[0],a.point[1]],[b.point[0],b.point[1]])<
             l.widthM/2+radius+spec.minPathBufferM+PATH_EXTRA_M;
         })||fixtures.some(q=>x+radius>q.x0-FIXTURE_PAD_M&&x-radius<q.x1+FIXTURE_PAD_M&&
                     z+radius>q.z0-FIXTURE_PAD_M&&z-radius<q.z1+FIXTURE_PAD_M)||
         rows.some(r=>Math.hypot(x-r.support.x,z-r.support.z)<radius+r.support.radiusM+.2))continue;
      const support=SAMPLES.flatMap(a=>SAMPLES.map(b=>{
        const xx=x+a*w,zz=z+b*d,floor=section.localGround(xx,zz,mouth.interiorId),expected=sunkenStairFloor(zz);
        return floor&&floor.owner===room.id&&expected!==undefined&&Number.isFinite(floor.heightM)&&
          Math.abs(floor.heightM-expected)<=FLOOR_TOLERANCE_M&&Number.isFinite(floor.slope)&&
          floor.slope>=0&&floor.slope<=Math.tan(spec.maxSlopeDeg*Math.PI/180)?floor.heightM:NaN;
      }));
      if(!support.every(Number.isFinite))continue;
      const floorBaseM=Math.min(...support),embedM=Math.max(...support)-floorBaseM;
      // Rest the stone on the lowest footprint sample and let the uphill
      // edge be slightly buried, never float a flat prop on this 12% floor.
      if(embedM>MAX_STONE_EMBED_M||embedM>spec.heightM*.30)continue;
      const corners=[-1,1].flatMap(a=>[-1,1].map(b=>movement.project(x+a*(w/2+PROP_PAD_M),z+b*(d/2+PROP_PAD_M),floorBaseM)));
      if(corners.some(p=>![p.x,p.y,p.z].every(Number.isFinite)))continue;
      const bounds={minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),
        minZ:Math.min(...corners.map(p=>p.z)),maxZ:Math.max(...corners.map(p=>p.z)),
        minY:mouth.thresholdHeightM+floorBaseM,maxY:mouth.thresholdHeightM+floorBaseM+spec.heightM+.08};
      const solids=section.activeSolids(bounds,mouth.interiorId);
      if(!solids||solids.length)continue;
      const source=movement.toSource(x,z);
      if(![source.x,source.z].every(Number.isFinite))continue;
      rows.push({id:key,art:{family:"poi",kind:model,variant:medievalPoiDressingVariant(seed,room.id,key,model)},
        x:source.x,z:source.z,y:mouth.thresholdHeightM+floorBaseM+spec.heightM*.5,
        yaw:-mouth.yawRad,support:{x,z,floorBaseM,embedM,radiusM:radius}});
      break;
    }
  }
  return rows.length?rows:EMPTY;
}
