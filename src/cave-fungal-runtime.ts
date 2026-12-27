import {fungalCaveAdmitted,planCaveFungalBiome,selectFungalLights,type FungalLight,type FungalProp} from "./fungal-biome.ts";
import {fungalArtForSpecies,FUNGAL_ART_RECIPES} from "./fungal-prop-art.ts";
import {planUndergroundThemedDressing,type UndergroundDressingKeepout,type UndergroundDressingNativeSection} from "./underground-themed-dressing.ts";
import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";
import type {CaveInteriorPlan} from "./cave-room-plan.ts";
import {CAVE_ENTRY_VERSION,type CaveMouthReceipt} from "./cave-mouth-approach.ts";
import {matchesCaveDressingCommit,type CaveDressingCommit,type CaveDressingNativeFixtures} from "./cave-dressing-runtime-source.ts";

import type {ThemedWorldProp} from "./themed-world-scene.ts";

export type CaveFungalWorldLight=FungalLight&Readonly<{propId:string}>;
export type CaveFungalWorld=Readonly<{props:readonly ThemedWorldProp[];lights:readonly CaveFungalWorldLight[]}>;
const EMPTY:CaveFungalWorld={props:[],lights:[]};
/** Seeded biome eligibility is identity-local, not a place/seed allowlist.
 * This is only a preliminary filter, never installed cave authority. */
export const ordinaryCaveFungalAdmitted=(seed:string,id:string)=>Boolean(seed&&id.startsWith(seed+"/")&&id.endsWith("/ENTRANCE")&&fungalCaveAdmitted(seed,id));
/** Same exact stock shell as the native committed cave packet. Per-room
 * familiar dressing is reserved first (including rooms adjacent to player).
 * Mineral caves retain their authored baked palette; never wash those lights. */
export function caveFungalWorld(seed:string,mouth:CaveMouthReceipt,plan:CaveInteriorPlan,
 installed:Readonly<{loadedSectionIds:readonly string[];loadedSectionKey:string;localGround:UndergroundDressingNativeSection["ground"];localWall:(i:number,j:number,di:number,dj:number)=>string|undefined;mineral?:unknown}>,
 nativeFixtures:CaveDressingNativeFixtures,commit:CaveDressingCommit,toSource:(x:number,z:number)=>{x:number;z:number}):CaveFungalWorld{
 if(!ordinaryCaveFungalAdmitted(seed,mouth.interiorId)||!mouth.tileKey.startsWith(seed+"/PLANET/")||
    mouth.dungeonArchetype||plan.dungeonArchetype||plan.recipeVersion!==CAVE_ENTRY_VERSION||plan.interiorId!==mouth.interiorId||
    installed.mineral||nativeFixtures.shell!=="stock-cave"||nativeFixtures.rects.length>32||nativeFixtures.timber.length!==0||
    !matchesCaveDressingCommit(mouth,commit,installed.loadedSectionKey,installed.loadedSectionIds)||
    new Set(installed.loadedSectionIds).size!==installed.loadedSectionIds.length||
    installed.loadedSectionIds.some(id=>!plan.rooms.some(room=>room.id===id)))return EMPTY;
 const footprint={kind:"installed-surface-mouth" as const,interiorId:mouth.interiorId,outsideSurfaceKey:mouth.tileKey,widthM:mouth.widthM,approachDepthM:2,thresholdHeightM:mouth.thresholdHeightM};
 const rects=[...nativeFixtures.rects,...commit.fixtures.rects];
 if(rects.length>64||installed.loadedSectionIds.length>9)return EMPTY;
 const props:ThemedWorldProp[]=[],lights:CaveFungalWorldLight[]=[],occupied:UndergroundDressingKeepout[]=[];
 for(const roomId of installed.loadedSectionIds){
  const native={kind:"installed-underground-section" as const,interiorId:mouth.interiorId,sectionId:roomId,outsideSurfaceKey:mouth.tileKey,
   serial:commit.nativeSerial,ground:installed.localGround,wall:installed.localWall};
  const keepouts={interiorId:mouth.interiorId,sectionId:roomId,serial:commit.nativeSerial,complete:true,rects};
  const ordinary=planUndergroundThemedDressing({seed,kind:"cave",mouth:footprint,native,keepouts});
  const exclusions=ordinary.map(p=>{
   const size=MEDIEVAL_WORLD_PROP_RECIPES[p.model].footprintM,r=Math.hypot(...size)*.5+.08;
   return {x0:p.x-r,x1:p.x+r,z0:p.z-r,z1:p.z+r};
  });
  const fungal=planCaveFungalBiome({seed,mouth:footprint,plan,native,keepouts,occupied:[...exclusions,...occupied]});
  const admitted=new Map<string,FungalProp>();
  for(const p of fungal.props){
   const art=fungalArtForSpecies(p.kind,p.species);if(!art)continue;
   // Vine's centre lies halfway through its real model thickness, against
   // the certified wall face, not intersecting the rock. Ground ownership
   // and the same base height must still hold at the shifted centre.
   const offset=p.attachment?Math.max(0,FUNGAL_ART_RECIPES[p.kind].sizeM[2]*p.scale*.5-.02):0;
   const x=p.x+(p.attachment?.nx??0)*offset,z=p.z+(p.attachment?.nz??0)*offset;
   const g=installed.localGround(x,z,mouth.interiorId);
   if(g?.owner!==roomId||Math.abs(g.heightM+(p.attachment ? .08 : 0)-p.y)>.08)continue;
   const anchor=toSource(x,z),height=FUNGAL_ART_RECIPES[p.kind].sizeM[1]*p.scale*p.heightScale;
   props.push({id:p.id,art,...anchor,y:mouth.thresholdHeightM+p.y+height*.5,yaw:p.yaw-mouth.yawRad,scale:p.scale,heightScale:p.heightScale});
   admitted.set(p.id,p);const r=p.kind==="mushroom-cluster"?.45:.30;
   occupied.push({kind:"structure",x0:x-r,x1:x+r,z0:z-r,z1:z+r});
  }
  for(const l of fungal.lights){
   const owner=[...admitted.values()].find(p=>p.emissive>0&&p.owner===l.owner&&p.x===l.x&&p.z===l.z);
   if(!owner)continue;
   // No invisible-source light: renderer additionally requires actual active
   // instance ID, and no shared spot duplicates the route lighting roster.
   const anchor=toSource(l.x,l.z);
   lights.push({...l,...anchor,y:mouth.thresholdHeightM+l.y,propId:owner.id});
  }
 }
 return {props,lights};
}
export function activeCaveFungalLights(lights:readonly CaveFungalWorldLight[],active:ReadonlySet<string>,distanceM:(p:CaveFungalWorldLight)=>number){
 const eligible=lights.filter(l=>active.has(l.propId));
 return selectFungalLights(eligible,"cave",3,l=>distanceM(l as CaveFungalWorldLight)) as readonly CaveFungalWorldLight[];
}

/** One shared resident pool. In an unexpected mixed-domain roster fail closed,
 * rather than illuminate the surface from an underground source or allocate a
 * second independent set. Existing forest-only behavior is unchanged. */
export function activeNativeFungalLights(lights:readonly CaveFungalWorldLight[],active:ReadonlySet<string>,distanceM:(p:CaveFungalWorldLight)=>number){
 const domain=lights[0]?.domain;if(!domain||lights.some(l=>l.domain!==domain))return [];
 return selectFungalLights(lights.filter(l=>active.has(l.propId)),domain,3,l=>distanceM(l as CaveFungalWorldLight)) as readonly CaveFungalWorldLight[];
}
