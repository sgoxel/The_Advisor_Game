import type {OwnedBridgeTopRange,StructureSurfaceRange,TileGeometry} from "./geometry-core.ts";
import type {CaveMouthReceipt} from "./cave-mouth-approach.ts";

export type UndergroundMouthKind="cave"|"mine"|"sunken-stair";

/** Prepare a paired render/contact packet for one exact leaf. The original
 * cached packet stays intact; all other native structure tags remain valid
 * after compaction. This function does not open the live portal. */
export function withoutCaveLeaf(data:TileGeometry,mouth:CaveMouthReceipt,exactTileKey:string,kind:UndergroundMouthKind="cave"):TileGeometry|undefined {
  const field=kind==="mine"?"mineMouthReceipts":kind==="sunken-stair"?"sunkenStairMouthReceipts":"caveMouthReceipts";
  if(!exactTileKey||mouth.tileKey!==exactTileKey||
     data[field]?.filter(m=>m===mouth).length!==1)return;
  const {indices}=data.structures, [a,b]=mouth.closedStructureRange;
  const count=b-a;
  if(indices.length%3||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||
     a<0||a%3||b%3||b>indices.length||count!==30)return;
  const range=(r:StructureSurfaceRange):StructureSurfaceRange|undefined=>{
    const [from,to]=r;
    if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||from%3||to%3||to<=from||to>indices.length)return;
    if(to<=a)return r;
    if(from>=b)return [from-count,to-count];
  };
  const retag=(ranges:readonly StructureSurfaceRange[]|undefined)=>{
    const next=ranges?.map(range);
    return next?.every((x):x is StructureSurfaceRange=>x!==undefined)?next:undefined;
  };
  const overlays=retag(data.inspectionGroundOverlays),stairs=retag(data.inspectionStairTreads),
    bridgeShell=retag(data.inspectionBridgeShell);
  const decks=data.inspectionBridgeTops?.map(([start,end,owner]):OwnedBridgeTopRange|undefined=>{
    const moved=range([start,end]);
    return moved?[...moved,owner]:undefined;
  });
  const leaves=(input:readonly CaveMouthReceipt[]|undefined)=>input?.filter(x=>x!==mouth).map(x=>{
    const moved=range(x.closedStructureRange);
    return moved?{...x,closedStructureRange:moved}:undefined;
  });
  const caveLeaves=leaves(data.caveMouthReceipts),mineLeaves=leaves(data.mineMouthReceipts),stairedLeaves=leaves(data.sunkenStairMouthReceipts);
  if((data.inspectionGroundOverlays&&!overlays)||(data.inspectionStairTreads&&!stairs)||
     (data.inspectionBridgeShell&&!bridgeShell)||(caveLeaves&&!caveLeaves.every((x):x is CaveMouthReceipt=>x!==undefined))||
     (mineLeaves&&!mineLeaves.every((x):x is CaveMouthReceipt=>x!==undefined))||
     (stairedLeaves&&!stairedLeaves.every((x):x is CaveMouthReceipt=>x!==undefined))||
     (decks&&!decks.every((x):x is OwnedBridgeTopRange=>x!==undefined)))return;
  const next=new Uint32Array(indices.length-count);
  next.set(indices.subarray(0,a));next.set(indices.subarray(b),a);
  return {...data,structures:{...data.structures,indices:next},inspectionGroundOverlays:overlays,
    inspectionStairTreads:stairs,inspectionBridgeShell:bridgeShell,inspectionBridgeTops:decks,caveMouthReceipts:caveLeaves,mineMouthReceipts:mineLeaves,sunkenStairMouthReceipts:stairedLeaves};
}
