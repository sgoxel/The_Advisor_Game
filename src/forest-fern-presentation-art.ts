// Renderer-only revival of accepted #1259 fern v2 geometry, aa2346f2.
// Worker recipe, placement, ownership, native contact and proof inputs stay unchanged.
import {MEDIEVAL_WORLD_PROP_RECIPES,type MedievalWorldPropKind,type MedievalWorldPropBuilder} from "./medieval-world-prop-recipes.ts";
type Vec=readonly [number,number,number];
type Colour=readonly [number,number,number];
const tri=(b:MedievalWorldPropBuilder,a:Vec,c:Vec,d:Vec,k:Colour,t:0|1|2)=>b.quad(a,c,d,d,k,t);
/** Visual size of an installed art variant. Ground admission, canonical
 * foot receipts and routing still use only the authored placement recipe.
 * Both rendered mesh scale and art-centre offset must use this height. */
export function medievalWorldPropRenderHeightM(kind:MedievalWorldPropKind,variant:number):number{
  return kind==="forest-fern"&&variant===2 ? .52 : MEDIEVAL_WORLD_PROP_RECIPES[kind].heightM;
}
export function medievalWorldPropRenderCenterY(footYM:number,kind:MedievalWorldPropKind,variant:number):number{
  return footYM+medievalWorldPropRenderHeightM(kind,variant)*.5;
}

/** Variant 2 grows true pinnae instead of six solid kites. Ground root and
 * nominal envelope are unchanged; wide upper pairs leave daylight between
 * them and four orthogonal stem directions break up the grass silhouette. */
export function compoundFern(b:MedievalWorldPropBuilder){
  const shaft:Colour=[144,160,85],blade:Colour=[130,153,72],
    bladeLight:Colour=[145,165,81],bladeBack:Colour=[108,131,65];
  const panel=(p:Vec,q:Vec,s:Vec,t:Colour,back:Colour)=>{tri(b,p,q,s,t,0);tri(b,s,q,p,back,0);};
  for(const [i,reach,rise] of [[0,1,.94],[1,.94,1],[2,.96,.91],[3,.91,.97]] as const){
    const phase=.56+i*Math.PI/2,c=Math.cos(phase),s=Math.sin(phase);
    const point=(d:number,y:number,w:number):Vec=>[c*d*reach+s*w,-.5+(y+.5)*rise,s*d*reach-c*w];
    const spine=(t:number,w=0)=>point(.113+.218*t,.047+.349*t,w);
    const band=(a:Vec,p:Vec,q:Vec,r:Vec)=>{panel(a,p,q,shaft,bladeBack);panel(q,r,a,shaft,bladeBack);};
    const root:Vec=[0,-.5,0];
    band(root,point(.025,-.46,.014),spine(0,.014),spine(0,-.014));
    band(spine(0,-.014),spine(0,.014),spine(1,.007),spine(1,-.007));
    for(const [t,width,sweep,lift] of [[.213,.123,.056,.029],[.548,.162,.052,.030],[.835,.119,.042,.021]] as const){
      for(const side of [-1,1] as const){
        const p=spine(t-.103),q=spine(t+.098),
          tip=point(.113+.218*t+sweep,.047+.349*t+lift+side*.006,side*width);
        panel(p,side>0?tip:q,side>0?q:tip,bladeLight,bladeBack);
      }
    }
    const shoulder=spine(.93),tip=point(.397,.46,0);
    panel(shoulder,point(.351,.423,-.033),tip,bladeLight,bladeBack);
    panel(shoulder,tip,point(.351,.426,.037),blade,bladeBack);
  }
}
