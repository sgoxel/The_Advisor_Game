import type {ThemedWorldProp,ThemedWorldSource} from "./themed-world-scene.ts";
import type {OrchardBuilder} from "./orchard-art-metadata.ts";
export const ALD_ART_OWNER="ADVISOR-0126-KERRAN/v5/F/0/0/4/0/ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/4/VILLAGE/0/PLOT/KEEP";
export const ALD_ART_ROOM=ALD_ART_OWNER+"/FLOOR/0/GALLERY";
export type AldArtKind="silent-lute-display"|"blank-wax-seal-display";
export type AldArtKey=Readonly<{family:"ald-gallery";kind:AldArtKind;variant:0}>;
export const ALD_ART_RECIPES=Object.freeze({
 "silent-lute-display":{id:"medieval-silent-lute-display-160",sizeM:[.44,.6965,.28] as const,triangles:160,stockFamily:"market",stockKind:"woven-basket",stockSize:[.47,.4,.47] as const,slot:"west/service-basket",sha256:"990f362e277b6cfb87c239c3c9a70bfa940af2ccea06b883cabd671452ba62db"},
 "blank-wax-seal-display":{id:"castle-blank-wax-seal-display-148",sizeM:[.36,.15,.24] as const,triangles:148,stockFamily:"cafe",stockKind:"oat-loaf",stockSize:[.42,.151,.25] as const,slot:"west/oat-loaf",sha256:"002042e61bb063dbf793b71441cd607576510c78c0da50bb0c52991e2ab60317"},
});
export type AldArtEmitter=(b:OrchardBuilder,kind:AldArtKind)=>void;
export type AldSlot=Readonly<{kind:AldArtKind;serial:number;nearRoom:boolean}>;
export const aldStockGroup=(s:AldSlot)=>"ald-stock-slot/"+s.kind;
export const aldArtGroup=(s:AldSlot)=>"ald-gallery/"+s.kind+"/0";
/** Same native admitted source, floor and exact old stock row. The renderer
 * isolates only these two stock instances from their existing peers. */
export function aldArtSlot(source:Pick<ThemedWorldSource,"id"|"serial"|"residenceLightRoom">,row:ThemedWorldProp):AldSlot|undefined{
 if(source.id!=="residence/"+ALD_ART_OWNER||!Number.isSafeInteger(source.serial)||source.serial<=0)return;
 for(const kind of Object.keys(ALD_ART_RECIPES) as AldArtKind[]){const r=ALD_ART_RECIPES[kind];if(row.id===ALD_ART_ROOM+"/hall-trial-v2/"+r.slot&&row.aldOriginal===kind&&row.art.family===r.stockFamily&&row.art.kind===r.stockKind)return {kind,serial:source.serial,nearRoom:source.residenceLightRoom===ALD_ART_ROOM};}
}
export function aldArtReplacement(row:ThemedWorldProp,slot:AldSlot):ThemedWorldProp{
 const r=ALD_ART_RECIPES[slot.kind];return {...row,art:{family:"ald-gallery",kind:slot.kind,variant:0},y:row.y+(r.sizeM[1]-r.stockSize[1])/2};
}
