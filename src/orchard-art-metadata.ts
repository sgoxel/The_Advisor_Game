export type OrchardXYZ=readonly [number,number,number];
export type OrchardBand=0|1|2;
export type OrchardBuilder={quad(a:OrchardXYZ,b:OrchardXYZ,c:OrchardXYZ,d:OrchardXYZ,rgb:OrchardXYZ,band?:OrchardBand):void;box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:OrchardXYZ,band?:OrchardBand):void};
export type OrchardArtKind="tripod-ladder"|"fruit-drying-rack";
export type OrchardArtKey=Readonly<{family:"orchard";kind:OrchardArtKind;variant:0}>;
export const ORCHARD_ART_RECIPES=Object.freeze({
 "tripod-ladder":{id:"orchard-tripod-ladder-108",sizeM:[.55,1.45,.70] as const,triangles:108},
 "fruit-drying-rack":{id:"orchard-fruit-rack-176",sizeM:[.48,.46,.34] as const,triangles:176},
});
export type OrchardArtEmitter=(b:OrchardBuilder,kind:OrchardArtKind)=>void;
/** Compact exact count for proximity/budget selection before any body fetch. */
export function orchardArtTriangles(art:OrchardArtKey):number|undefined{
 return art.variant===0&&Object.hasOwn(ORCHARD_ART_RECIPES,art.kind)?ORCHARD_ART_RECIPES[art.kind].triangles:undefined;
}
