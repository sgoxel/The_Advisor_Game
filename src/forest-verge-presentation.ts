import {MEDIEVAL_WORLD_PROP_RECIPES} from "./medieval-world-prop-recipes.ts";

type VergeArt=Readonly<{
  model:"forest-cairn"|"trail-marker";variant:number;
  routeTiles:readonly Readonly<{key:string;serial:number}>[];
}>;

/** The worker's visual alternative is tentative. Losing actual terrain
 * ground representation or any installed road tile reveals the unchanged
 * natural row; it never creates another prop or another tile request. */
export function visibleForestVerge(
  alternative:VergeArt|undefined, ground:boolean, currentSerial:(key:string)=>number|undefined,
):VergeArt|undefined {
  if(!ground||!alternative||
    (alternative.model!=="forest-cairn"&&alternative.model!=="trail-marker")||
    !Number.isInteger(alternative.variant)||alternative.variant<0||
    alternative.variant>=MEDIEVAL_WORLD_PROP_RECIPES[alternative.model].variants||
    !Array.isArray(alternative.routeTiles)||alternative.routeTiles.length<1||alternative.routeTiles.length>3||
    alternative.routeTiles.some((t,i)=>!t||alternative.routeTiles.slice(0,i).some(p=>p.key===t.key)))return;
  return alternative.routeTiles.every(({key,serial})=>key&&Number.isSafeInteger(serial)&&serial>0&&
    currentSerial(key)===serial)?alternative:undefined;
}
