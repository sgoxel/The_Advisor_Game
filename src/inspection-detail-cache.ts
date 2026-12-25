import {currentEmptyOceanReceipt} from "./inspection-ocean-receipt.ts";
import type {TileGeometry} from "./geometry-core.ts";
import {buildInspectionNativeIndex} from "./inspection-native-index.ts";
import {CANONICAL_METRES_PER_SOURCE_UNIT as SCALE} from "./planet.ts";
import {restoreRing14Contact} from "./ring14-planter-flowers.ts";
import {restoreCornGroundCrateContact} from "./corn-ground-crate-art.ts";

type Layers=Parameters<typeof buildInspectionNativeIndex>;
type Index=NonNullable<ReturnType<typeof buildInspectionNativeIndex>>;
type Record={serial:number;bytes:number;source:Layers;query?:Index;failed?:boolean};
const DEFAULT_BYTES=32*1024*1024, MAX_PACKETS=48;

export type InspectionTileSource=Readonly<{layerArgs:Layers;charge:number;emptyOceanKey?:string}>;

/** A narrow receipt tied to the renderer's actual upload serial. */
export function captureInspectionTileSource(topVertices:number,data:TileGeometry,key?:string):InspectionTileSource|undefined{
  if(data.inspectionEmptyOcean){
    const ocean=currentEmptyOceanReceipt(data,topVertices,key);
    if(!ocean)return;
    return {layerArgs:[{positions:new Float32Array(),indices:new Uint32Array()},0,[],SCALE,true],charge:256,emptyOceanKey:ocean.tileKey};
  }
  if(!Number.isInteger(topVertices)||topVertices<0||(!topVertices&&!data.inspectionTerrainTops?.length)||
    topVertices*3>data.terrain.positions.length)return;
  const renderOnly = data.inspectionBridgeShell?.length
    ? [...(data.inspectionGroundOverlays ?? []), ...data.inspectionBridgeShell]
    : data.inspectionGroundOverlays;
  const residenceLeaves=data.residenceInteriorSources?.flatMap(s=>s.closedLeafDetailRange ?
    [[...s.closedLeafDetailRange,s.interiorId] as const] : []).sort((a,b)=>a[0]-b[0]);
  const solid:Layers[2][number][]=[{...data.structures,groundOverlays:renderOnly,
    stairTreads:data.inspectionStairTreads,bridgeTops:data.inspectionBridgeTops,stackedTops:data.inspectionTowerTops},{...data.detail,stairTreads:data.inspectionRailTreads,residenceLeaves}];
  if(data.residenceGlass)solid.push(data.residenceGlass);
  const close=data.closeDetail,drawOnly=data.inspectionRing14Contact,overlays=data.inspectionCloseGroundOverlays;
  const cornCrates=data.inspectionCornGroundCrateContact;
  if(drawOnly&&cornCrates)return;
  if(drawOnly||cornCrates){
    const retained=drawOnly?restoreRing14Contact(data):restoreCornGroundCrateContact(data);
    if(!retained)return;
    solid.push(retained);
  }else if(close)solid.push({...close,groundOverlays:overlays});
  // Keep only position/index buffers and provenance, not normals, UVs or entity instances.
  const select=({positions,indices,groundOverlays,stairTreads,bridgeTops,stackedTops,residenceLeaves}:Layers[2][number])=>({positions,indices,groundOverlays,stairTreads,bridgeTops,stackedTops,residenceLeaves});
  const ground={...select(data.terrain),surfaceRanges:data.inspectionTerrainTops},shapes=solid.map(select);
  const charge=[ground,...shapes].reduce((n,m)=>n+m.positions.byteLength+m.indices.byteLength+
    ((m.groundOverlays?.length??0)+(m.stairTreads?.length??0)+(m.bridgeTops?.length??0)+(m.stackedTops?.length??0)+(m.residenceLeaves?.length??0))*48,256)+(ground.surfaceRanges?.length??0)*48;
  return {layerArgs:[ground,topVertices,shapes,SCALE],charge};
}

/** Only created for explicitly enabled desktop inspection. Build at most one
 * requested index per frame; a wheel gesture never indexes nine city tiles. */
export function createInspectionDetailCache(limitBytes=DEFAULT_BYTES) {
  const records=new Map<string,Record>();
  let bytes=0,indexedBytes=0;
  function drop(key:string){
    const record=records.get(key);
    if(!record)return;
    records.delete(key);
    bytes-=record.bytes;
    indexedBytes-=record.query?.estimatedBytes??0;
  }
  function makeRoom(additional:number,protectedKeys:ReadonlySet<string>,key:string){
    if(bytes+additional<=limitBytes&&records.size<=MAX_PACKETS)return true;
    for(const candidate of records.keys()){
      if(candidate===key||protectedKeys.has(candidate))continue;
      drop(candidate);
      if(bytes+additional<=limitBytes&&records.size<=MAX_PACKETS)return true;
    }
    return false;
  }
  function retainCaptured(key:string,serial:number,receipt:InspectionTileSource,protectedKeys:ReadonlySet<string>){
    const {charge,layerArgs}=receipt;
    if((layerArgs[4]===true)!==(receipt.emptyOceanKey!==undefined)||
      (receipt.emptyOceanKey!==undefined&&(receipt.emptyOceanKey!==key||!Number.isSafeInteger(serial)||serial<=0)))return false;
    drop(key);
    if(records.size===MAX_PACKETS){
      for(const candidate of records.keys())if(!protectedKeys.has(candidate)){drop(candidate);break;}
      if(records.size===MAX_PACKETS)return false;
    }
    if(charge>limitBytes||!makeRoom(charge,protectedKeys,key))return false;
    records.set(key,{serial,bytes:charge,source:layerArgs});
    bytes+=charge;
    return true;
  }
  return {
    get bytes(){return bytes;},
    get indexedBytes(){return indexedBytes;},
    clear(){ records.clear();bytes=0;indexedBytes=0; },
    drop,
    retainCaptured,
    has(key:string,serial:number){return records.get(key)?.serial===serial;},
    retain(key:string,serial:number,topVertices:number,data:TileGeometry,protectedKeys:ReadonlySet<string>){
      const receipt=captureInspectionTileSource(topVertices,data,key);
      if(!receipt){drop(key);return false;}
      return retainCaptured(key,serial,receipt,protectedKeys);
    },
    get(key:string,serial:number):Index|undefined {
      const hit=records.get(key);
      return hit?.serial===serial?hit.query:undefined;
    },
    prepareOne(keys:readonly string[]) {
      const protectedKeys=new Set(keys);
      // Keep the active batch near the recency tail, regardless of which one
      // is currently queued. This cannot make an obsolete serial eligible.
      for(const key of keys){
        const r=records.get(key);
        if(r){records.delete(key);records.set(key,r);}
      }
      for(const key of keys){
        const r=records.get(key);
        if(!r||r.query||r.failed)continue;
        const ready=buildInspectionNativeIndex(...r.source);
        if(ready&&makeRoom(ready.estimatedBytes,protectedKeys,key)){
          r.query=ready;r.bytes+=ready.estimatedBytes;bytes+=ready.estimatedBytes;indexedBytes+=ready.estimatedBytes;
        }else r.failed=true;
        return;
      }
    },
  };
}
