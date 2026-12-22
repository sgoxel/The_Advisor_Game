import {places,roads} from "./geography.ts";
import {settlementExteriorFor} from "./settlement-exterior.ts";
import {featuresFor,GENERATOR_VERSION,tileForPosition,WORLD_SEED,type Tile} from "./world.ts";
import {streetDressingReceipts,type StreetDressingReceipt} from "./street-themed-dressing.ts";
const SURVEY_LEVEL=15,OWNER_LEVEL=17,CACHE_CAP=12;
const surveyed=new Map<string,readonly StreetDressingReceipt[]>();
/** Survey the complete authored block once; only the canonical fine tile
 * containing the support may publish each row. Adjacent tile load order and
 * map LOD cannot duplicate it. This never changes road or collision data. */
export function nativeStreetDressingForTile(tile:Tile):readonly StreetDressingReceipt[]{
 if(tile.level!==OWNER_LEVEL||tile.size!==2)return [];
 const x=tile.minX+tile.size*.5,z=tile.minZ+tile.size*.5;
 if(tileForPosition(x,z,OWNER_LEVEL).key!==tile.key)return [];
 const parent=tileForPosition(x,z,SURVEY_LEVEL),key=JSON.stringify([WORLD_SEED,parent.key]);
 let props=surveyed.get(key);
 if(!props){
  const features=featuresFor(parent,true),rows:StreetDressingReceipt[]=[];
  for(const f of features){
   if(rows.length>=10)break;
   if(f.kind!=="service"||(f.service!=="blacksmith"&&f.service!=="butcher"))continue;
   const name=f.service.toUpperCase(),place=places.find(p=>f.code===[WORLD_SEED,GENERATOR_VERSION,"F",p.id,p.code,"PLOT",name].join("/"));
   if(!place)continue;
   rows.push(...streetDressingReceipts({seed:WORLD_SEED,ownerCode:f.code,plan:settlementExteriorFor(place),
    survey:{tile:parent,features},roads}).slice(0,10-rows.length));
  }
  props=rows;surveyed.set(key,props);
  if(surveyed.size>CACHE_CAP)surveyed.delete(surveyed.keys().next().value!);
 }
 return props.filter(row=>tileForPosition(row.x,row.z,OWNER_LEVEL).key===tile.key);
}
