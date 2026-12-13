import {WORLD_SEED} from "./config.ts";
import {GENERATOR_VERSION,finalSurfaceAt} from "./world.ts";
import {eagleRidgeLoop,highlandEagleFromVerifiedRoute,type HighlandEagle} from "./highland-eagle.ts";
import {eagleRimSupportTiles,seededEagleCliffForCell} from "./world-eagle-cliff.ts";
import {eagleProjectedFlightHasRoadClearance} from "./eagle-flight-evidence.ts";
import {wildlifeLegOutsideIntercityRoad} from "./world-core.ts";
import {selectedEagleCertificate} from "./eagle-native-support-packet.ts";

declare const __EAGLE_NATIVE_INPUTS_AGREE__: boolean;

export function resolveFixedNativeAtlasEagle(campaignSeed:string){
  // This is not a fallback animal. No other SEED/site or invalidated route is
  // admitted. The source-owned certificate comes from the isolated worker run;
  // a camera/tile/page-ready state has no role in canonical admission.
  const atlasProof = selectedEagleCertificate(campaignSeed);
  if(!__EAGLE_NATIVE_INPUTS_AGREE__||campaignSeed!==WORLD_SEED||!atlasProof||GENERATOR_VERSION!==atlasProof.generation)return null;
  const cliff="cellX" in atlasProof ? seededEagleCliffForCell(atlasProof.cellX,atlasProof.cellZ) : seededEagleCliffForCell(-192,43);
  if(!cliff||cliff.cliffId!==atlasProof.cliffId||cliff.rim.x!==atlasProof.x||cliff.rim.z!==atlasProof.z||
      cliff.rim.position.elevation!==atlasProof.baseM||cliff.openBearing!==atlasProof.bearing||
      !eagleProjectedFlightHasRoadClearance(cliff,wildlifeLegOutsideIntercityRoad))return null;
  const surface=finalSurfaceAt(cliff.rim.x,cliff.rim.z);
  if(surface.water.kind!=="none"||!surface.walkable||surface.reservedUse!==null||surface.groundMaterialOwnerId!==null)return null;
  const route=eagleRidgeLoop(cliff.openBearing);
  if(route.length!==29)return null;
  const eagle: HighlandEagle=highlandEagleFromVerifiedRoute({
    id:cliff.cliffId,contact:{...cliff.rim.position,elevation:atlasProof.baseM+atlasProof.datumM},
    terrain:"cliff",insideSettlement:false,ledgeId:atlasProof.supportTile+"/native-ground",
    openBearing:cliff.openBearing,
  },route,WORLD_SEED,GENERATOR_VERSION);
  const tiles=eagleRimSupportTiles(cliff);
  return tiles.length===1&&tiles[0].key===atlasProof.supportTile?{eagle,cliff,supportKey:tiles[0].key,bufferedFlight:"browserSupportHash" in atlasProof}:null;
}
