import mushroom from "./generated/fungal/mushroom-cluster-132.json" with {type:"json"};
import vine from "./generated/fungal/climbing-vine-128.json" with {type:"json"};
import bracket from "./generated/fungal/cave-bracket-fungus-120.json" with {type:"json"};
/** Original bounded OpenCode art, accepted only as inert geometry. No
 * code/prompt ingestion, no separate material or texture allocation. */
type XYZ=readonly [number,number,number];
type Band=0|1|2;
type Builder=Readonly<{quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,rgb:XYZ,band?:Band):void}>;
export type FungalArtKind="mushroom-cluster"|"climbing-vine"|"cave-bracket-fungus";
export type FungalArtKey=Readonly<{family:"fungal";kind:FungalArtKind;variant:number}>;
export type FungalArtSpecies="amber-cap"|"violet-cap"|"jade-glow"|"azure-glow"|"green-vine";
export const FUNGAL_ART_RECIPES=Object.freeze({
 "mushroom-cluster":{sizeM:[.46,.34,.39] as const,triangles:132,maxTriangles:140,variants:4},
 "climbing-vine":{sizeM:[.48,.90,.14] as const,triangles:128,maxTriangles:140,variants:1},
 "cave-bracket-fungus":{sizeM:[.24,.168,.135] as const,triangles:120,maxTriangles:128,variants:1}
});
type SourceTriangle=Readonly<{v:XYZ;rgb:XYZ;band:Band}>;
type Source=Readonly<{vertices:readonly XYZ[];triangles:readonly SourceTriangle[]}>;
const isTriplet=(v:unknown):v is XYZ=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function validate(source:typeof mushroom|typeof vine|typeof bracket,kind:FungalArtKind):Source{
 const r=FUNGAL_ART_RECIPES[kind];
 if(source.schema!=="advisor-inert-builder-recipe-v1"||!source.nonEmissive||source.expectedTriangles!==r.triangles||
   source.maxTriangles!==r.maxTriangles||!isTriplet(source.sizeM)||source.sizeM.some((n,i)=>n!==r.sizeM[i])||
   source.coordinateSpace!=="normalized [-0.5,0.5]"||source.vertices.length!==(kind==="cave-bracket-fungus"?66:78)||source.boxes.length!==0||
   source.triangles.length!==r.triangles||source.vertices.some(v=>!isTriplet(v)||v.some(n=>Math.abs(n)>.500001))||
   source.triangles.some(t=>!isTriplet(t.v)||t.v.some(i=>!Number.isSafeInteger(i)||i<0||i>=source.vertices.length)||
    !isTriplet(t.rgb)||t.rgb.some(c=>!Number.isInteger(c)||c<0||c>255)||t.band!==0))
   throw new Error("Rejected original fungal art: "+kind);
 return source as unknown as Source;
}
const originals=Object.freeze({
 "mushroom-cluster":validate(mushroom,"mushroom-cluster"),
 "climbing-vine":validate(vine,"climbing-vine"),
 "cave-bracket-fungus":validate(bracket,"cave-bracket-fungus")
});
// Cap palettes preserve authored tonal variation; unmodified original
// cap/stem RGB in variant zero. Cosmetic RGB only, no emissive alpha.
// Species maps to a stable shared mesh group, not a random extra draw group.
const palettes=[null,[172,93,210],[70,243,136],[67,176,255]] as const;
export function fungalArtForSpecies(kind:FungalArtKind,species:FungalArtSpecies):FungalArtKey|undefined {
 if(kind==="cave-bracket-fungus")return undefined; // only authenticated cave-wall substitution, never species-only placement
 if(kind==="climbing-vine")return species==="green-vine"?{family:"fungal",kind,variant:0}:undefined;
 const variant=({"amber-cap":0,"violet-cap":1,"jade-glow":2,"azure-glow":3} as const)[species as Exclude<FungalArtSpecies,"green-vine">];
 return variant!==undefined?{family:"fungal",kind,variant}:undefined;
}
const stems=new Set(["188,172,136","196,180,140","202,188,152"]);
export function buildFungalArt(b:Builder,kind:FungalArtKind,variant:number){
 const r=FUNGAL_ART_RECIPES[kind];
 if(!r||!Number.isInteger(variant)||variant<0||variant>=r.variants)return;
 const data=originals[kind];
 for(const t of data.triangles){
  const [a,c,d]=t.v.map(i=>data.vertices[i]),woody=kind==="climbing-vine"?t.rgb.join(",")==="87,64,40":stems.has(t.rgb.join(","));
  // Exact source material identifiers map to existing timber (stems) and
  // matte-grain (caps/leaves) bands. No generic hue-based classification.
  const band:Band=woody?0:2;
  let rgb=t.rgb;
  const palette=kind==="mushroom-cluster"&&!woody?palettes[variant]:null;
  if(palette){
   const tone=(t.rgb[0]+t.rgb[1]+t.rgb[2])/3/157;
   rgb=palette.map(c=>Math.max(0,Math.min(255,Math.round(c*tone)))) as unknown as XYZ;
  }
  b.quad(a,c,d,d,rgb,band);
 }
}
