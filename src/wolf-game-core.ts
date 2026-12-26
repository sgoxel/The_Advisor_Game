import type {WildlifeReactionResolver,WildlifeReactionState} from "./wildlife-player-proximity.ts";
import type {WolfVisualState,WolfGazeResolver} from "./wild-wolf-model.ts";
import {PRIMITIVE_TRIANGLES,SEMANTIC_POSITION,type AppBase,type Entity,type Mesh} from "playcanvas";
import {readBuildInfo} from "./build-info.ts";
import {WORLD_FOUNDATION_VERSION,WORLD_SEED} from "./config.ts";
import type {CampaignRecord} from "./campaign.ts";
import type {Geometry,TileGeometry} from "./geometry-core.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE,lonLatToSource,sourceToLonLat,greatCircleDistance} from "./planet.ts";
import type {LocalRenderFrame} from "./render-frame.ts";
import {tileForPosition,type Tile} from "./world.ts";
import type {WolfFocusCamera} from "./wild-wolf-focus.ts";
import {createWildWolfPreview} from "./wild-wolf-preview.ts";
import type {createWolfRuntimeController} from "./wolf-runtime-controller.ts";
import type {NativeEvidenceReply} from "./wolf-native-evidence-cache.ts";

export type WolfBootInput=Readonly<{app:AppBase;parent:Entity;frame:LocalRenderFrame;campaign:CampaignRecord;origin:Readonly<{x:number;z:number}>}>;
export type WolfController=ReturnType<typeof createWolfRuntimeController>;
export const WOLF_NATIVE_COPY_LIMIT=8*1024*1024; // cache 4 MiB + one complete isolated read up to 4 MiB
const WARM_COPY_LIMIT=256*1024;
export function wolfNativeRevision(campaign:CampaignRecord){
  const {fullSha,builtAt}=readBuildInfo(),build=fullSha+"@"+builtAt;
  return {meshRecipe:"native-detail/"+build,assetRevision:"asset-independent-halo/"+build,worldEpoch:campaign.id};
}

export {assetIndependentWolfHalo} from "./wolf-asset-independence.ts";

const names=["terrain","structures","detail","closeDetail","nature","streetTrees"] as const;
type Warm=Readonly<{kind:string;tile:Tile;entity:Entity;meshes:readonly Mesh[]}>;
const empty=():Geometry=>({positions:new Float32Array(),indices:new Uint32Array(),colors:new Uint8Array(),normals:new Float32Array()});
/** Cache reuse is CPU-buffer only. Unknown warm geometry rejects; never
 * regenerates an exact tile merely because it was already uploaded. */
export function readWarmWolfNative(record:Warm):TileGeometry|null{
  if(record.kind!=="detail"||record.tile.size!==2||record.entity.name!==record.tile.key)return null;
  const geometry:TileGeometry={terrain:empty(),structures:empty(),detail:empty(),nature:empty()};
  const seen=new Set<string>();
  let bytes=0;
  for(const child of record.entity.children as Entity[]){
    const layer=names.find(n=>n===child.name);
    if(!layer)continue;
    const instances=child.render?.meshInstances,mesh=instances?.length===1?instances[0].mesh:undefined;
    if(!mesh||!record.meshes.includes(mesh)||seen.has(layer))return null;
    const vertices=mesh.vertexBuffer,indices=mesh.indexBuffer[0],primitive=mesh.primitive[0];
    if(!vertices||!indices||primitive?.type!==PRIMITIVE_TRIANGLES||!primitive.indexed||primitive.base!==0||
      vertices.getFormat().elements.find(x=>x.name===SEMANTIC_POSITION)?.numComponents!==3)return null;
    const n=vertices.getNumVertices(),m=indices.getNumIndices();
    if(m!==primitive.count||m<=0||m%3||n<=0)return null;
    bytes+=n*12+m*4;if(bytes>WARM_COPY_LIMIT)return null;
    const positions=new Float32Array(n*3),index=new Uint32Array(m);
    if(mesh.getPositions(positions)!==n||mesh.getIndices(index)!==m)return null;
    geometry[layer]={positions,indices:index,colors:new Uint8Array(),normals:new Float32Array()};
    seen.add(layer);
  }
  return seen.has("terrain")?geometry:null;
}

export function createWolfGameCore(input:WolfBootInput,controller:WolfController,status:string,mode:"production"|"controlled-only"){
  const {app,parent,frame,campaign}=input;
  const revision={...wolfNativeRevision(campaign),seed:WORLD_SEED,foundation:WORLD_FOUNDATION_VERSION};
  let scene:ReturnType<typeof createWildWolfPreview>|undefined;
  let last={tick:0,tier:"close",draws:0, animals:[] as (WolfVisualState&{reaction?:WildlifeReactionState["reaction"]})[]};
  let visualRows:ReturnType<ReturnType<typeof createWildWolfPreview>["update"]>=[];
  const transport={dispatched:0,pendingReused:0,bufferedReused:0,warmReused:0,received:0,maxNativeReducerMs:0};
  return {
    controller,transport,copyLimit:WOLF_NATIVE_COPY_LIMIT,readWarm:readWarmWolfNative,
    receive(ticket:number,data:Omit<NativeEvidenceReply,"workerRevision">,now:number,workerSeed:string|undefined){
      transport.received++;
      const started=performance.now();
      try{return controller.acceptNative(ticket,{...data,workerRevision:{...revision,seed:workerSeed??""}},now)}
      finally{transport.maxNativeReducerMs=Math.max(transport.maxNativeReducerMs,performance.now()-started)}
    },
    paint(enabled:boolean,x:number,z:number,halfHeightM:number,tick:number,terrainReady:(tile:Tile)=>boolean,focus?:WolfFocusCamera,react?:WildlifeReactionResolver,gaze?:WolfGazeResolver){
      controller.stepFocus(tick,focus);
      if(!scene&&!controller.diagnostic().registered)return;
      const draw=controller.view(tick,{focus:sourceToLonLat(x,z),halfHeightM,enabled});
      // Evaluate registered identities even when the nature layer is hidden.
      const point=sourceToLonLat(x,z),reacted=controller.factsAt(tick).flatMap(pack=>pack.animals).map(p=>{
        const r=react?.("wolf",p.code,p.position);if(!r)return p;
        const action:WolfVisualState["action"]=r.reaction==="attack"?"attack":r.moving?(r.reaction==="chase"?"pursue":"recover"):"watch";
        return {...p,position:r.position,bearing:r.bearing,walkDistanceM:r.travelledM,action,reaction:r.reaction,attackStartedTick:r.reaction==="attack"?r.attackStartedTick:undefined};
      });
      const animals=(enabled&&halfHeightM>0&&halfHeightM<38?reacted:[]).filter(p=>{
        const at=lonLatToSource(p.position.lon,p.position.lat);return greatCircleDistance(p.position,point)<=54&&terrainReady(tileForPosition(at.x,at.z));
      });
      if(animals.length&&!scene)scene=createWildWolfPreview(app,parent,p=>{
        const s=lonLatToSource(p.lon,p.lat);return frame.sourceToRender(s.x,s.z,p.elevation);
      },1/SCALE);
      const rendered=scene?.update(animals,tick,draw.tier,enabled,gaze)??[];
      last={tick,tier:draw.tier,draws:rendered.length,animals};visualRows=rendered;
    },
    evidence:()=>({mode,admission:status,...last,animals:last.animals.map((animal,i)=>({...animal,visualPose:visualRows[i]?.pose})),renderedPoses:visualRows,transport:{...transport},controller:controller.diagnostic()}),
  };
}
