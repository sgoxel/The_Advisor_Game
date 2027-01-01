import {woodTabletopHostMatches,WOOD_TABLETOP_RADIUS_M,type WoodTabletopHost} from "./wood-tabletop-placement.ts";
import {createDeferredHarborArt,selectHarborCandidates} from "./harbor-art-loader.ts";
import {HARBOR_ART,HARBOR_ART_GROUP,HARBOR_ART_TRIANGLES,harborArtSlot,HARBOR_NET_ART,HARBOR_NET_GROUP,HARBOR_NET_TRIANGLES,harborNetSlot,type NativeHarborReceipt} from "./harbor-art-metadata.ts";
import {ROSEFEN_ART,ROSEFEN_GROUP,ROSEFEN_TRIANGLES,createDeferredRosefenArt,rosefenStockSlot,selectRosefenOriginal,type RosefenSlot,type NativeShrineOffering} from "./rosefen-original-art.ts";
import {createDeferredAldOriginalArt,selectAldOriginalCandidates} from "./ald-original-art-loader.ts";
import {ALD_ART_RECIPES,aldArtSlot,aldStockGroup,aldArtGroup,aldArtReplacement,type AldSlot,type AldArtKind} from "./ald-original-art-metadata.ts";
import {orchardArtTriangles} from "./orchard-art-metadata.ts";
import {createDeferredOrchardArt,orchardReadyCandidates} from "./orchard-art-loader.ts";
import {isLuminousFungalCap,FUNGAL_CAP_EMISSION_GLSL,FUNGAL_CAP_EMISSION_WGSL,FUNGAL_OMNI_GAIN,CAVE_ROUTE_OMNI_GAIN} from "./fungal-light-tone.ts";
import {EMPTY_FUNGAL_GROUND,type FungalGroundSource} from "./fungal-ground-light.ts";
import * as pc from "playcanvas";
import {applyResidenceWindowSky,windowSkyBatch,windowSkySource,type ResidenceWindowSky} from "./residence-window-skylight.ts";
import {applyResidenceBounce,type RoomBounce} from "./residence-room-bounce.ts";
import {installResidencePropBounce,residencePropBounceBatch,residencePropBounceSource} from "./residence-prop-bounce.ts";
import {selectResidenceLight,selectWholeResidenceLights,type ResidenceLight} from "./residence-room-light.ts";
import {enclosedPendantTone} from "./enclosed-light-tone.ts";
import {activeNativeFungalLights,type CaveFungalWorldLight} from "./cave-fungal-runtime.ts";
import {CAFE_SERVING_RADIUS_M} from "./cafe-table-dressing.ts";
import {createMedievalPropSurface} from "./medieval-prop-art.ts";
import {sourceUnitsPerMetreAt} from "./physical-scale.ts";
import {elevationToRenderY,type LocalRenderFrame,type RenderPoint} from "./render-frame.ts";
import {themedArtGeometry,themedArtId,type ThemedArtKey} from "./themed-art-geometry.ts";
import {THEMED_PROP_BUDGETS,type ThemedPropQuality} from "./themed-render-budget.ts";
import {MARSH_GROUP,selectMarshReplacement} from "./marsh-render-selection.ts";
export type ThemedWorldProp=Readonly<{
 id:string;art:ThemedArtKey;x:number;z:number;
 /** Absolute elevation of the mesh centre, not of its support. */ y:number; yaw:number;mineLightTier?:number;residenceLight?:ResidenceLight;scale?:number;heightScale?:number;
 /** Certified alternate art; same owner/id/position, stock remains fallback. */
 aldOriginal?:AldArtKind;harborReceipt?:NativeHarborReceipt;woodTabletopHost?:WoodTabletopHost;
 shrineOffering?:NativeShrineOffering;
 marshReplacement?:Readonly<{y:number;owner:string;serial:number;wetness:number}>;
}>;
import {selectMountedCaveRouteLights,type MountedCaveRouteLight} from "./ordinary-cave-route-lights.ts";
export type ThemedWorldSource=Readonly<{id:string;serial:number;props:readonly ThemedWorldProp[];residenceLightRoom?:string;wholeHomeLights?:boolean;fungalLights?:readonly CaveFungalWorldLight[];routeLights?:readonly MountedCaveRouteLight[]}>;
type Location=Readonly<{x:number;z:number}>;
type VisibleProp={row:ThemedWorldProp;point:RenderPoint;group:string;triangles:number;essential?:true;ald?:AldSlot;harbor?:number;harborNet?:number;rosefen?:RosefenSlot};
type Batch={entity:pc.Entity;mesh:pc.Mesh;instance:pc.MeshInstance;capacity:number;data:Float32Array;buffer:pc.VertexBuffer;rows:readonly VisibleProp[]};
const CELL=elevationToRenderY(16),UNIT=elevationToRenderY(1),ATLAS_BASE_BYTES=24576;
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
/** Only the two exact mine model families can enter the bounded static
 * material tiers. Distinct group keys never mix them with unlit receipts. */
export function themedMineLightTier(row:ThemedWorldProp){
 return row.art.family==="natural"&&(row.art.kind==="mine-water-pail-grade18"||row.art.kind==="mine-sample-tub-grade18")&&
  Number.isInteger(row.mineLightTier)&&row.mineLightTier!>=1&&row.mineLightTier!<=4?row.mineLightTier!:0;
}
function fungalScale(row:ThemedWorldProp):readonly[number,number]{
 const s=row.scale??1,h=row.heightScale??1;
 return row.art.family==="fungal"&&s>=.86&&s<=1.24&&h>=1&&h<=1.6?[s,h]:[1,1];
}
export const RESIDENCE_DIRECT_SHADOW_LIMIT=2,RESIDENCE_DIRECT_SHADOW_TRIANGLES=650;
/** A shadow-only caster may reference one already-admitted owner row, never
 * a whole mixed instancing batch. Requested IDs have already passed the
 * current native window/floor test; the renderer repeats ownership and cost. */
export function boundedResidenceDirectionalRows<T extends {row:ThemedWorldProp;triangles:number}>(source:ThemedWorldSource|undefined,current:ThemedWorldSource|undefined,visible:readonly T[],requested:readonly string[]):readonly T[]{
 if(!source||source!==current||!source.id.startsWith("residence/")||!source.residenceLightRoom?.startsWith(source.id.slice(10)+"/FLOOR/")||!Number.isSafeInteger(source.serial)||source.serial<1)return [];
 const own=new Set(source.props),wanted=new Set(requested),seen=new Set<string>(),duplicate=new Set<string>(),byId=new Map<string,T>();
 for(const p of visible){const r=p.row;if(!wanted.has(r.id))continue;if(seen.has(r.id)){duplicate.add(r.id);continue;}seen.add(r.id);
  if(own.has(r)&&r.art.family==="residence"&&!r.residenceLight&&!r.woodTabletopHost&&Number.isSafeInteger(p.triangles)&&p.triangles>0)byId.set(r.id,p);}
 let triangles=0;const out:T[]=[];
 for(const id of wanted){const p=byId.get(id);if(!p||duplicate.has(id)||triangles+p.triangles>RESIDENCE_DIRECT_SHADOW_TRIANGLES)continue;
  out.push(p);triangles+=p.triangles;if(out.length>=RESIDENCE_DIRECT_SHADOW_LIMIT)break;}
 return out;
}
/** The existing world layer owns this registration, but it is never added
 * to the layer's color meshInstances. Reuses the admitted mesh and material. */
export function createResidenceShadowOnlyCaster(layer:pc.Layer,mesh:pc.Mesh,material:pc.Material,parent:pc.GraphNode){
 const node=new pc.GraphNode("Native residence directional caster");parent.addChild(node);
 const instance=new pc.MeshInstance(mesh,material,node);instance.castShadow=true;instance.receiveShadow=false;
 layer.addShadowCasters([instance]);return {node,instance};
}
export function destroyResidenceShadowOnlyCaster(layer:pc.Layer,caster:{node:pc.GraphNode;instance:pc.MeshInstance}){
 layer.removeShadowCasters([caster.instance]);caster.instance.destroy();caster.node.destroy();
}
function sameRow(a:VisibleProp,b:VisibleProp){
 const x=a.row,y=b.row;
 if(a.harborNet!==b.harborNet||a.harbor!==b.harbor||a.ald?.serial!==b.ald?.serial||a.rosefen?.serial!==b.rosefen?.serial)return false;
 return x===y||(x.id===y.id&&x.x===y.x&&x.y===y.y&&x.z===y.z&&x.yaw===y.yaw&&x.woodTabletopHost?.id===y.woodTabletopHost?.id&&x.woodTabletopHost?.group===y.woodTabletopHost?.group&&x.scale===y.scale&&x.heightScale===y.heightScale&&themedMineLightTier(x)===themedMineLightTier(y)&&x.residenceLight?.enabled===y.residenceLight?.enabled);
}
/** The caller passes only the active game's authoritative, current sources.
 * An indoors/underground transition replaces the source roster, rather than
 * letting hidden exterior props compete for the same limited GPU budget. */
export function createThemedWorldScene(app:pc.AppBase,parent:pc.Entity,frame:LocalRenderFrame,admit:(estimatedBytes:number)=>boolean=()=>true){
 const device=app.graphicsDevice,format=pc.VertexFormat.getDefaultInstancingFormat(device);
 const root=new pc.Entity("Themed world props",app);
 root.enabled=false;parent.addChild(root);
 let surface:ReturnType<typeof createMedievalPropSurface>|undefined;
 const mineMaterials=new Map<number,pc.StandardMaterial>();
 let luminousCapMaterial:pc.StandardMaterial|undefined;
 let residencePropMaterial:pc.StandardMaterial|undefined,propBounceSource:ThemedWorldSource|undefined,propBounceFill:RoomBounce|undefined,propSkyFill:ResidenceWindowSky|undefined;
 let groupRevision=0,propBounceRevision=-1;
 const directCasters=new Map<string,{batch:Batch;row:ThemedWorldProp;node:pc.GraphNode;instance:pc.MeshInstance;triangles:number;layer:pc.Layer}>();
 let directRevision=-1,directSource:ThemedWorldSource|undefined,directRequest="";
 function releaseDirectCaster(id:string){const c=directCasters.get(id);if(!c)return;destroyResidenceShadowOnlyCaster(c.layer,c);directCasters.delete(id);}
 function clearDirectCasters(){for(const id of directCasters.keys())releaseDirectCaster(id);}
 let pendantMaterial:pc.StandardMaterial|undefined,pendantLight:pc.Entity|undefined,pendantId:string|undefined;
 const pendantPool:pc.Entity[]=[];let residenceLampIds:readonly string[]=[];
 const fungalLights:pc.Entity[]=[];let fungalLightIds:string[]=[],fungalCandidates:readonly CaveFungalWorldLight[]=[],routeCandidates:readonly MountedCaveRouteLight[]=[];
 let groundLights=EMPTY_FUNGAL_GROUND,groundKey="";
 let sources=new Map<string,ThemedWorldSource>(),active=new Set<string>(),nextOwned=0,duplicates=0;
 const buckets=new Map<number,Map<number,VisibleProp[]>>(),groups=new Map<string,Batch>();
 const stats=new Map<string,number|undefined>();
 const transform=new pc.Mat4(),position=new pc.Vec3(),rotation=new pc.Quat(),scale=new pc.Vec3();
 let lastX=NaN,lastZ=NaN,lastQuality:ThemedPropQuality|undefined,lastRebase=-1,disposed=false,uploads=0,deferred=false;
 // A pending download is not an upload retry; only ready geometry wakes the
 // stationary scene through the existing fair GPU admission scheduling.
 const orchardArt=createDeferredOrchardArt(()=>{if(!disposed)deferred=true;},
  error=>{console.warn("Orchard detail art unavailable",error);});
 const aldArt=createDeferredAldOriginalArt(()=>{if(!disposed)deferred=true;},error=>{console.warn("Ald gallery original art unavailable",error);},undefined,emitter=>(Object.keys(ALD_ART_RECIPES) as AldArtKind[]).every(kind=>themedArtGeometry({family:"ald-gallery",kind,variant:0},undefined,emitter)?.triangles===ALD_ART_RECIPES[kind].triangles));

 const harborArt=createDeferredHarborArt(()=>{if(!disposed)deferred=true;},error=>console.warn("Harbor original art unavailable",error),emitter=>themedArtGeometry(HARBOR_ART,undefined,undefined,emitter)?.triangles===HARBOR_ART_TRIANGLES);
 const harborNetArt=createDeferredHarborArt(()=>{if(!disposed)deferred=true;},error=>console.warn("Harbor net art unavailable",error),emitter=>themedArtGeometry(HARBOR_NET_ART,undefined,undefined,emitter)?.triangles===HARBOR_NET_TRIANGLES,()=>import("./harbor-net-art-body.ts"));
 const rosefenArt=createDeferredRosefenArt(()=>{if(!disposed)deferred=true;},error=>{console.warn("Rosefen shrine art unavailable",error);},undefined,emitter=>themedArtGeometry(ROSEFEN_ART,undefined,undefined,undefined,emitter)?.triangles===ROSEFEN_TRIANGLES);
 function index(){
  const ids=new Set<string>();buckets.clear();duplicates=0;
  for(const source of [...sources.values()].sort((a,b)=>b.serial-a.serial||order(a.id,b.id))){
   for(const row of source.props){
    if(!row.id||![row.x,row.y,row.z,row.yaw].every(Number.isFinite))continue;
    if(ids.has(row.id)){duplicates++;continue;}
    const ald=aldArtSlot(source,row),artId=themedArtId(row.art),tier=themedMineLightTier(row),group=ald?aldStockGroup(ald):artId+(tier?"/mine-lit-"+tier:"")+(row.art.family==="residence-light"&&row.residenceLight?.enabled===false?"/unlit":"");
    if(!stats.has(artId))stats.set(artId,row.art.family==="orchard"?orchardArtTriangles(row.art):themedArtGeometry(row.art)?.triangles);
    const triangles=stats.get(artId);if(!triangles)continue;
    const point=frame.sourceToRender(row.x,row.z,row.y);
    if(!Number.isFinite(point.x+point.y+point.z))continue;
    ids.add(row.id);
    const x=Math.floor(point.x/CELL),z=Math.floor(point.z/CELL);
    let byX=buckets.get(z);if(!byX){byX=new Map();buckets.set(z,byX);}
    let rows=byX.get(x);if(!rows){rows=[];byX.set(x,rows);}
    rows.push({point,row,group,triangles,...(source.wholeHomeLights&&row.art.family==="residence-light"?{essential:true as const}:{}),ald,harbor:harborArtSlot(source,row),harborNet:harborNetSlot(source,row),rosefen:rosefenStockSlot(source,row)});
   }
  }
  nextOwned=ids.size;
 }
 function allocate(batch:Batch,need:number){
  if(batch.capacity>=need)return;
  batch.capacity=Math.min(160,2**Math.ceil(Math.log2(need)));
  const previous=batch.buffer;
  batch.data=new Float32Array(batch.capacity*16);
  batch.buffer=new pc.VertexBuffer(device,format,batch.capacity,{usage:pc.BUFFER_DYNAMIC});
  batch.instance.setInstancing(batch.buffer,false);previous.destroy();
 }
 function make(first:VisibleProp){
  const geometry=themedArtGeometry(first.row.art,orchardArt.emitter,aldArt.emitter,first.row.art.family==="harbor"&&first.row.art.kind==="net-mending-stand"?harborNetArt.emitter:harborArt.emitter,rosefenArt.emitter);
  if(!geometry)throw new Error("Missing admitted themed mesh "+first.group);
  const mesh=new pc.Mesh(device);
  mesh.setPositions(geometry.positions);mesh.setNormals(geometry.normals);
  mesh.setColors32(geometry.colors);mesh.setUvs(0,geometry.uvs);mesh.update(pc.PRIMITIVE_TRIANGLES);
  const s=geometry.sizeM.map(elevationToRenderY) as [number,number,number];
  surface??=createMedievalPropSurface(device);
  const tier=themedMineLightTier(first.row);
  let material=surface.material;
  if(tier){
   material=mineMaterials.get(tier)??surface.material.clone();
   if(!mineMaterials.has(tier)){
    // The shared albedo and vertex colour remain the reflectance; this
    // low-cost static fill preserves wood, iron and ore tonal differences.
    const k=.18+.10*tier;
    material.emissive.set(k,k*.82,k*.64);
    material.emissiveMap=surface.material.diffuseMap;
    material.emissiveVertexColor=true;material.emissiveVertexColorChannel="rgb";
    material.update();mineMaterials.set(tier,material);
   }
  }
  if(first.row.art.family==="residence-light"&&first.row.residenceLight?.enabled!==false){
   if(!pendantMaterial){pendantMaterial=surface.material.clone();pendantMaterial.name="Shared candle lantern";
    pendantMaterial.emissive.set(1.0,.83,.52);pendantMaterial.emissiveIntensity=1.5;
    // The shared atlas still shades the iron, but must not darken the lit panes.
    pendantMaterial.emissiveVertexColor=true;pendantMaterial.emissiveVertexColorChannel="rgb";
    // Metal frame vertices have R<=77/255; amber panes start at 230/255.
    // Emit only those panes, rather than making the entire metal body glow.
    for(const w of [false,true])pendantMaterial.getShaderChunks(w?pc.SHADERLANGUAGE_WGSL:pc.SHADERLANGUAGE_GLSL).set("emissivePS",w?
      `fn getEmission(){dEmission=vec3f(1.7,.98,.31)*smoothstep(.36,.65,vVertexColor.r);}`:
      `void getEmission(){dEmission=vec3(1.7,.98,.31)*smoothstep(.36,.65,vVertexColor.r);}`);
    pendantMaterial.update();}
   material=pendantMaterial;
  }
  if(isLuminousFungalCap(first.row.art)){
   if(!luminousCapMaterial){luminousCapMaterial=surface.material.clone();luminousCapMaterial.name="Shared luminous mushroom caps";
    luminousCapMaterial.emissive.set(1,1,1);luminousCapMaterial.emissiveVertexColor=true;luminousCapMaterial.emissiveVertexColorChannel="rgb";
    luminousCapMaterial.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set("emissivePS",FUNGAL_CAP_EMISSION_GLSL);
    luminousCapMaterial.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set("emissivePS",FUNGAL_CAP_EMISSION_WGSL);
    luminousCapMaterial.update();}
   material=luminousCapMaterial;
  }
  const instance=new pc.MeshInstance(mesh,material);
  const buffer=new pc.VertexBuffer(device,format,1,{usage:pc.BUFFER_DYNAMIC});
  instance.setInstancing(buffer,false);instance.instancingCount=0;
  const entity=new pc.Entity("Themed prop: "+first.group,app);
  entity.addComponent("render",{layers:[pc.LAYERID_WORLD],meshInstances:[instance],castShadows:false,receiveShadows:true});
  entity.enabled=false;root.addChild(entity);
  return {entity,mesh,instance,buffer,capacity:1,data:new Float32Array(16),rows:[],scale:s};
 }
 function release(group:string,batch:Batch){
  for(const [id,c] of directCasters)if(c.batch===batch)releaseDirectCaster(id);
  batch.entity.destroy();batch.buffer.destroy();batch.mesh.destroy();groups.delete(group);groupRevision++;
 }
 const dimensions=new Map<string,readonly [number,number,number]>();
 function update(roster:readonly ThemedWorldSource[],focus:Location,quality:ThemedPropQuality,uploadAvailable=true){
  if(disposed)return;
  const changed=roster.length!==sources.size||roster.some(s=>{
   const p=sources.get(s.id);return !p||p.serial!==s.serial||p.props!==s.props||p.residenceLightRoom!==s.residenceLightRoom||p.wholeHomeLights!==s.wholeHomeLights||p.fungalLights!==s.fungalLights||p.routeLights!==s.routeLights;
  });
  if(changed){sources=new Map(roster.map(s=>[s.id,s]));fungalCandidates=roster.flatMap(s=>s.fungalLights??[]);routeCandidates=roster.flatMap(s=>s.routeLights??[]);}
  const moved=lastRebase!==frame.stats.rebases;
  if(changed||moved){index();lastRebase=frame.stats.rebases;}
  // Same roster/position with no available shared slot cannot change the
  // live batches. Avoid repeating a full candidate pass solely to reject
  // the same uploads; still reconcile moved or withdrawn sources immediately.
  if((!deferred||!uploadAvailable)&&!changed&&!moved&&lastX===focus.x&&lastZ===focus.z&&lastQuality===quality)return;
  lastX=focus.x;lastZ=focus.z;lastQuality=quality;
  const at=frame.sourceToRender(focus.x,focus.z),max=THEMED_PROP_BUDGETS[quality].radiusM*UNIT;
  const candidates:(VisibleProp&{id:string;distanceM:number;supplemental?:true;requiresHost?:string})[]=[];
  if(Number.isFinite(at.x+at.z))for(let z=Math.floor((at.z-max)/CELL);z<=Math.floor((at.z+max)/CELL);z++){
   const byX=buckets.get(z);if(!byX)continue;
   for(let x=Math.floor((at.x-max)/CELL);x<=Math.floor((at.x+max)/CELL);x++){
    for(const p of byX.get(x)??[]){
     const distanceM=Math.hypot(p.point.x-at.x,p.point.z-at.z)/UNIT;
     if(p.row.art.family==="wood-tabletop"){
      if(distanceM<=WOOD_TABLETOP_RADIUS_M&&p.row.woodTabletopHost)candidates.push({...p,id:p.row.id,distanceM,supplemental:true,requiresHost:p.row.woodTabletopHost.id});
     }else if(p.row.art.family==="cafe"){
      if(distanceM<=CAFE_SERVING_RADIUS_M)candidates.push({...p,id:p.row.id,distanceM,supplemental:true});
     }else candidates.push({...p,id:p.row.id,distanceM});
    }
   }
  }
  // An alternate is admitted only as a complete shared instance batch.
  // If this frame cannot upload it, keep selecting the actual stock branch,
  // rather than remove its ID while waiting for a new group.
  const orchardAvailable=orchardReadyCandidates(candidates,quality,active,orchardArt,p=>p.row.art.family==="orchard");
  const aldReserved=new Set<string>();
  const ald=selectAldOriginalCandidates(orchardAvailable,quality,active,aldArt,p=>{
   const slot=p.ald!,row=aldArtReplacement(p.row,slot),point=frame.sourceToRender(row.x,row.z,row.y);return {...p,row,point,group:aldArtGroup(slot),triangles:ALD_ART_RECIPES[slot.kind].triangles};
  },p=>{const old=p.ald&&groups.get(aldArtGroup(p.ald));return !!old&&old.rows.some(q=>q.row.id===p.id&&q.ald?.serial===p.ald?.serial);},p=>{
   const old=groups.get(p.group);if(old&&!moved&&old.rows.length===1&&sameRow(p,old.rows[0]))return true;
   const request=(old?0:p.triangles*3*36+(surface?0:ATLAS_BASE_BYTES*2))+128;
   if(!uploadAvailable||!admit(request))return false;aldReserved.add(p.group);return true;
  });
  let harborReserved=false;
  const harbor=selectHarborCandidates(ald.rows,quality,active,harborArt,p=>({...p,row:{...p.row,art:HARBOR_ART},group:HARBOR_ART_GROUP,triangles:HARBOR_ART_TRIANGLES}),p=>{
   const old=groups.get(p.group);if(old&&!moved&&old.rows.length===1&&sameRow(p,old.rows[0]))return true;
   const request=(old?0:p.triangles*3*36+(surface?0:ATLAS_BASE_BYTES*2))+128;
   if(!uploadAvailable||!admit(request))return false;harborReserved=true;return true;
  });
  let harborNetReserved=false;
  const harborNet=selectHarborCandidates(harbor.rows,quality,active,harborNetArt,p=>({...p,row:{...p.row,art:HARBOR_NET_ART},group:HARBOR_NET_GROUP,triangles:HARBOR_NET_TRIANGLES}),p=>{
   const old=groups.get(p.group);if(old&&!moved&&old.rows.length===1&&sameRow(p,old.rows[0]))return true;
   const request=(old?0:p.triangles*3*36+(surface?0:ATLAS_BASE_BYTES*2))+128;
   if(!uploadAvailable||!admit(request))return false;harborNetReserved=true;return true;
  },p=>p.harborNet!==undefined);
  const rosefenReserved=new Set<string>();
  const rosefen=selectRosefenOriginal(harborNet.rows,quality,active,rosefenArt,p=>({...p,row:{...p.row,art:ROSEFEN_ART},group:ROSEFEN_GROUP,triangles:ROSEFEN_TRIANGLES}),p=>{
   const old=groups.get(p.group);if(old&&!moved&&old.rows.length===1&&sameRow(p,old.rows[0]))return true;
   const request=(old?0:p.triangles*3*36+(surface?0:ATLAS_BASE_BYTES*2))+128;
   if(!uploadAvailable||!admit(request))return false;rosefenReserved.add(p.group);return true;
  },p=>{
   const old=groups.get(p.group);return !!old&&!moved&&old.rows.length===1&&sameRow(p,old.rows[0]);
  });
  const available=rosefen.rows;
  const alternate=available.map(p=>{
   if(!p.row.marshReplacement||p.row.art.family!=="natural"||p.row.art.kind!=="fallen-branch"||!Number.isFinite(p.row.marshReplacement.y))return p;
   const art={family:"marsh" as const,kind:"marsh-driftwood-102" as const,variant:0 as const};
   const group=themedArtId(art);if(!stats.has(group))stats.set(group,themedArtGeometry(art)?.triangles);
   const triangles=stats.get(group);if(!triangles)return p;
   const row={...p.row,art,y:p.row.marshReplacement.y},point=frame.sourceToRender(row.x,row.z,row.y);
   return {...p,row,point,group,triangles};
  });
  const marshKey=MARSH_GROUP,oldMarsh=groups.get(marshKey);
  let marshReserved=false;
  const {selected,retry:marshRetry}=selectMarshReplacement(available,alternate,quality,active,marshRows=>{
   if(oldMarsh&&!moved&&oldMarsh.rows.length===marshRows.length&&marshRows.every((p,i)=>sameRow(p,oldMarsh.rows[i])))return true;
   const request=(oldMarsh?0:marshRows[0].triangles*3*36+(surface?0:ATLAS_BASE_BYTES*2))+marshRows.length*128;
   if(uploadAvailable&&admit(request)){marshReserved=true;return true;}
   return false;
  });
  const wanted=new Map<string,VisibleProp[]>();
  deferred=marshRetry||ald.retry||harbor.retry||harborNet.retry||rosefen.retry;
  for(const p of selected){
   let list=wanted.get(p.group);if(!list){list=[];wanted.set(p.group,list);}
   list.push(p);
  }
  // Promptly discard GPU storage from a withdrawn source/different theme.
  for(const [key,b] of groups)if(!wanted.has(key)){release(key,b);dimensions.delete(key);}
  for(const [key,rows] of wanted){
   let old=groups.get(key);
   if(rows[0]?.row.art.family==="wood-tabletop"){
    // Supplemental candidates were ordered after their host. On an actual
    // upload denial or withdrawal, never retain or upload a floating child.
    for(let i=rows.length-1;i>=0;i--){
     const receipt=rows[i].row.woodTabletopHost,carrier=receipt&&groups.get(receipt.group);
     if(!carrier?.entity.enabled||!carrier.rows.some(q=>woodTabletopHostMatches(receipt,q.row)))rows.splice(i,1);
    }
    if(!rows.length){if(old){release(key,old);dimensions.delete(key);}continue;}
   }
   rows.sort((a,b)=>order(a.row.id,b.row.id));
   if(old&&!moved&&old.rows.length===rows.length&&rows.every((p,i)=>sameRow(p,old!.rows[i])))continue;
   const request=(old?0:rows[0].triangles*3*36+(surface?0:ATLAS_BASE_BYTES*2))+rows.length*128;
   if(!(key===marshKey&&marshReserved)&&!aldReserved.has(key)&&!(key===HARBOR_ART_GROUP&&harborReserved)&&!(key===HARBOR_NET_GROUP&&harborNetReserved)&&!rosefenReserved.has(key)&&!admit(request)){
    deferred=true;
    // A moved root cannot display old transforms, and withdrawn IDs must
    // disappear even when this frame has no upload slot.
    if(old&&(moved||old.rows.some(p=>!rows.some(r=>sameRow(p,r))))){old.rows=[];old.entity.enabled=false;old.instance.instancingCount=0;groupRevision++;}
    continue;
   }
   if(!old){const b=make(rows[0]);old=b;dimensions.set(key,b.scale);groups.set(key,b);}
   allocate(old,rows.length);const [sx,sy,sz]=dimensions.get(key)!;
   for(let i=0;i<rows.length;i++){
    const {row,point}=rows[i],u=sourceUnitsPerMetreAt(row.z);
    const ahead=frame.sourceToRender(row.x+Math.sin(row.yaw)*u.x,row.z+Math.cos(row.yaw)*u.z,row.y);
    const [w,h]=fungalScale(row);scale.set(sx*w,sy*w*h,sz*w);
    position.set(point.x,point.y,point.z);
    rotation.setFromEulerAngles(0,Math.atan2(ahead.x-point.x,ahead.z-point.z)*180/Math.PI,0);
    old.data.set(transform.setTRS(position,rotation,scale).data,i*16);
   }
   if(!old.buffer.setData(old.data))throw new Error("Themed instance buffer upload failed");
   uploads++;groupRevision++;old.rows=rows;old.instance.instancingCount=rows.length;old.entity.enabled=true;
  }
  active=new Set([...groups.values()].flatMap(b=>b.rows.map(p=>p.row.id)));
  root.enabled=active.size>0||routeCandidates.length>0;
  // The current physical home has a bounded reusable light pool. Moving
  // between its rooms changes only the reflection detail selection, not
  // which already-admitted lanterns are lit. Legacy specialised interiors
  // keep their existing single-primary roster.
  const house=[...sources.values()].find(s=>s.residenceLightRoom||s.wholeHomeLights);
  const lamp=house&&selectResidenceLight(house.props,house.residenceLightRoom,active,p=>{const q=frame.sourceToRender(p.x,p.z,p.y);return Math.hypot(q.x-at.x,q.z-at.z);});
  const houseLamps=house?.wholeHomeLights&&house.id.startsWith("residence/")?selectWholeResidenceLights(house.props,house.id.slice("residence/".length),active):lamp?[lamp]:[];
  pendantLight=undefined;pendantId=undefined;
  residenceLampIds=houseLamps.map(p=>p.id);
  for(let i=0;i<houseLamps.length;i++){
   const row=houseLamps[i],l=row.residenceLight!;
   let entity=pendantPool[i];
   if(!entity){entity=new pc.Entity("Residence candle "+i,app);entity.addComponent("light",{type:"spot",castShadows:false,layers:[pc.LAYERID_WORLD]});root.addChild(entity);pendantPool[i]=entity;}
   const p=frame.sourceToRender(row.x,row.z,row.y-.12);entity.setLocalPosition(p.x,p.y,p.z);entity.setLocalEulerAngles(0,0,0);
   const tone=enclosedPendantTone(l.intensity,l.outerConeDeg);
   entity.light!.range=elevationToRenderY(l.rangeM);entity.light!.intensity=tone.intensity;
   entity.light!.outerConeAngle=l.outerConeDeg;entity.light!.innerConeAngle=tone.innerConeDeg;
   entity.light!.color=new pc.Color(...l.color);entity.enabled=true;
   if(row.id===lamp?.id){pendantLight=entity;pendantId=row.id;}
  }
  for(let i=houseLamps.length;i<pendantPool.length;i++)pendantPool[i].enabled=false;
  const distance=(l:{x:number;z:number;y:number})=>{const p=frame.sourceToRender(l.x,l.z,l.y);return Math.hypot(p.x-at.x,p.z-at.z)/UNIT;};
  const lights=activeNativeFungalLights(routeCandidates.length?fungalCandidates.filter(l=>l.domain==="cave"&&distance(l)<=l.rangeM):fungalCandidates,active,distance);
  // Exactly the same three pooled omni nodes: genuine admitted fungal light
  // first, then visible native mounted route fixtures with current shell authority.
  const route=!lights.length||lights.every(l=>l.domain==="cave")?selectMountedCaveRouteLights(routeCandidates,lights.length,focus,distance):[];
  const combined=[...lights,...route];
  for(let i=0;i<combined.length;i++){
   const l=combined[i];let e=fungalLights[i];
   if(!e){e=new pc.Entity("Shared native themed light",app);e.addComponent("light",{type:"omni",castShadows:false,layers:[pc.LAYERID_WORLD],range:elevationToRenderY(l.rangeM)});root.addChild(e);fungalLights[i]=e;}
   const p=frame.sourceToRender(l.x,l.z,l.y);e.setLocalPosition(p.x,p.y,p.z);e.light!.range=elevationToRenderY(l.rangeM);e.light!.color=new pc.Color(l.color[0]/255,l.color[1]/255,l.color[2]/255);e.light!.intensity="domain" in l?l.intensity*FUNGAL_OMNI_GAIN:l.intensity*CAVE_ROUTE_OMNI_GAIN;e.enabled=true;
  }
  for(let i=combined.length;i<fungalLights.length;i++)fungalLights[i].enabled=false;fungalLightIds=lights.map(l=>l.id);
  if(lights.length||groundLights.length){
   const key=lights.map(l=>l.id+":"+l.x+":"+l.y+":"+l.z+":"+l.color.join(",")).join("|")+":"+frame.stats.rebases;
   if(key!==groundKey){groundKey=key;
    groundLights=lights.length?lights.flatMap((l,i):FungalGroundSource[]=>{
     if(l.domain!=="forest")return []; // Outdoor terrain shader never receives cave light.
     const e=fungalLights[i];if(!e?.enabled||!e.light?.enabled||!active.has(l.propId))return [];
     const p=e.getPosition();return [{id:l.id,x:l.x,z:l.z,world:[p.x,p.y,p.z],color:l.color,rangeM:l.rangeM,intensity:l.intensity}];
    }):EMPTY_FUNGAL_GROUND;
   }
  }
 }
 /** One shared clone only; use existing group/instance/draw count. Restore
  * stock material on every revoked authority and skip unchanged admission. */
 function residenceShadowRows(source:ThemedWorldSource){
  if(sources.get(source.id)!==source)return [];
  const owned=new Set(source.props);return [...groups.values()].flatMap(b=>b.entity.enabled&&b.entity.render?.enabled&&b.instance.visible&&b.instance.instancingCount>0?b.rows.filter(p=>owned.has(p.row)&&p.row.art.family==="residence").map(p=>p.row):[]);
 }
 /** Register only the existing mesh of a sun-reachable, admitted row in the
  * world layer shadow caster list. No main-pass instance or new geometry,
  * instancing buffer, texture or light; the actual directional renderer still
  * resolves all opaque walls and competing casters. */
 function setResidenceDirectionalShadows(source:ThemedWorldSource|undefined,requested:readonly string[]){
  const current=source&&sources.get(source.id),signature=requested.join("\n"),layer=app.scene.layers?.getLayerById(pc.LAYERID_WORLD);
  if(!source||source!==current||!requested.length||!layer||!root.enabled||disposed){clearDirectCasters();directSource=undefined;directRequest="";directRevision=-1;return;}
  if(directSource===source&&directRequest===signature&&directRevision===groupRevision&&[...directCasters.values()].every(c=>c.layer===layer))return;
  directSource=source;directRequest=signature;directRevision=groupRevision;
  // Reconcile after an actual batch/rebase change, never mutate existing color instances.
  const wanted=new Set(requested),candidates:{row:ThemedWorldProp;triangles:number;point:RenderPoint;batch:Batch;key:string}[]=[];
  for(const [key,batch] of groups)if(batch.entity.enabled&&batch.entity.render?.enabled&&batch.instance.visible&&batch.instance.instancingCount>0)
    for(const p of batch.rows)if(wanted.has(p.row.id))candidates.push({...p,batch,key});
  const selected=boundedResidenceDirectionalRows(source,current,candidates,requested),selectedById=new Map(selected.map(p=>[p.row.id,p]));
  for(const [id,old] of directCasters){const item=selectedById.get(id);if(!item||item.batch!==old.batch||item.row!==old.row||old.layer!==layer)releaseDirectCaster(id);}
  for(const item of selected){
   const {row,point,batch,key,triangles}=item,dim=dimensions.get(key);if(!dim||!surface)continue;
   const u=sourceUnitsPerMetreAt(row.z),ahead=frame.sourceToRender(row.x+Math.sin(row.yaw)*u.x,row.z+Math.cos(row.yaw)*u.z,row.y);
   let caster=directCasters.get(row.id);
   if(!caster){const registered=createResidenceShadowOnlyCaster(layer,batch.mesh,surface.material,root);
    caster={batch,row,...registered,triangles,layer};directCasters.set(row.id,caster);}
   // Keep the same caster across a rebase or irrelevant upload; update only transform.
   const node=caster.node;node.setLocalPosition(point.x,point.y,point.z);node.setLocalScale(dim[0],dim[1],dim[2]);node.setLocalEulerAngles(0,Math.atan2(ahead.x-point.x,ahead.z-point.z)*180/Math.PI,0);
  }
 }
 function setResidencePropBounce(source:ThemedWorldSource|undefined,b:RoomBounce|undefined,sky:ResidenceWindowSky|undefined){
  const allowed=source?.wholeHomeLights?!!(b&&source===sources.get(source.id)&&root.enabled&&residenceLampIds.length):residencePropBounceSource(source,source&&sources.get(source.id),pendantId,!!(root.enabled&&pendantLight?.enabled&&pendantLight.light?.enabled),b);
  const dayAllowed=windowSkySource(source,source&&sources.get(source.id),sky);
  const current=allowed||dayAllowed?source:undefined,fill=allowed?b:undefined,day=dayAllowed?sky:undefined;
  if(current===propBounceSource&&fill===propBounceFill&&day===propSkyFill&&propBounceRevision===groupRevision)return;
  const changed=fill!==propBounceFill,dayChanged=day!==propSkyFill;
  propBounceSource=current;propBounceFill=fill;propSkyFill=day;propBounceRevision=groupRevision;
  if(!surface)return;
  const owned=new Set(current?.props);
  if(changed&&residencePropMaterial)applyResidenceBounce(residencePropMaterial,fill);
  if(dayChanged&&residencePropMaterial)applyResidenceWindowSky(residencePropMaterial,day);
  for(const group of groups.values()){
   const rows=group.rows.map(({row,point})=>({row,point:[point.x,point.y,point.z] as const}));
   const eligible=group.entity.enabled&&(fill&&residencePropBounceBatch(rows,owned,fill)||day&&windowSkyBatch(rows,owned,day));
   if(eligible){
    if(!residencePropMaterial){residencePropMaterial=surface.material.clone();residencePropMaterial.name="Shared residence reflected furnishings";
     installResidencePropBounce(residencePropMaterial);applyResidenceBounce(residencePropMaterial,fill);applyResidenceWindowSky(residencePropMaterial,day);residencePropMaterial.update();}
    if(group.instance.material!==residencePropMaterial)group.instance.material=residencePropMaterial;
   }else if(residencePropMaterial&&group.instance.material===residencePropMaterial)group.instance.material=surface.material;
  }
 }
 function dispose(){
  if(disposed)return;disposed=true;orchardArt.dispose();aldArt.dispose();harborArt.dispose();harborNetArt.dispose();rosefenArt.dispose();app.off("destroy",dispose);
  clearDirectCasters();for(const [key,b] of groups)release(key,b);
  root.destroy();residencePropMaterial?.destroy();luminousCapMaterial?.destroy();pendantMaterial?.destroy();for(const m of mineMaterials.values())m.destroy();mineMaterials.clear();surface?.dispose();surface=undefined;
  dimensions.clear();sources.clear();active.clear();stats.clear();buckets.clear();nextOwned=0;
 }
 app.once("destroy",dispose);
 return {update,dispose,setResidencePropBounce,setResidenceDirectionalShadows,residenceShadowRows,residenceShadowRevision:()=>groupRevision,presentedIds:()=>active as ReadonlySet<string>,activeFungalGround:()=>groundLights,activeResidenceLightId:()=>pendantId,activeResidenceLightIds:()=>residenceLampIds,hasDeferredUploads:()=>deferred,fungalPresented:()=>[...groups.values()].flatMap(b=>b.entity.enabled?b.rows.filter(p=>p.row.art.family==="fungal").map(p=>p.row):[]),marshPresented:()=>[...groups.values()].flatMap(b=>b.entity.enabled?b.rows.filter(p=>p.row.art.family==="marsh").map(p=>p.row):[]),evidence(){
  let triangles=0,instanceBytes=0;
  for(const b of groups.values()){
   triangles+=b.rows.length*(b.rows[0]?.triangles??0);instanceBytes+=b.data.byteLength;
  }
  return {count:active.size,draws:[...groups.values()].filter(b=>b.rows.length>0).length,triangles,instanceBytes,uploads,
   ids:[...active].sort(order),
   models:[...groups].filter(([,b])=>b.rows.length>0).map(([,b])=>({key:themedArtId(b.rows[0].row.art),mineLightTier:themedMineLightTier(b.rows[0].row),count:b.rows.length,
    first:{x:b.rows[0].row.x,z:b.rows[0].row.z,y:b.rows[0].row.y}})).sort((a,b)=>order(a.key,b.key)),
   residenceLightId:pendantId,residenceLightIds:residenceLampIds,residenceDirectionalShadowIds:[...directCasters.keys()].sort(order),residenceDirectionalShadowTriangles:[...directCasters.values()].reduce((n,c)=>n+c.triangles,0),fungalLightIds,ownedReceipts:nextOwned,duplicateReceipts:duplicates,atlasBaseBytes:surface?ATLAS_BASE_BYTES:0};
 }};
}
