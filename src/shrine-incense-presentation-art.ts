/** Render-only V1 votive dish: preserve the native tagged offering surface,
 * unchanged group, full unit envelope and existing ceramic/metal/stone atlas.
 * The low open bowl leaves three inert incense sticks genuinely visible. */
import type {MedievalWorldPropBuilder} from "./medieval-world-prop-recipes.ts";
type V=readonly [number,number,number];
const glaze:V=[84,110,83],warm:V=[112,102,73],brass:V=[153,124,72],cinder:V=[92,80,67],dryReed:V=[166,130,86];
export function buildLowIncenseDish(g:MedievalWorldPropBuilder){
 const at=(x:number,y:number,z:number):V=>[x/.24,y/.13-.5,z/.23];
 const ring=(rx:number,rz:number,y:number)=>Array.from({length:8},(_,i)=>{
  const a=i*Math.PI/4;return at(rx*Math.cos(a),y,rz*Math.sin(a));
 });
 const rings=[ring(.090,.086,0),ring(.120,.115,.032),ring(.112,.107,.072),ring(.100,.095,.072),ring(.082,.077,.036),ring(.050,.046,.020)],
  outer=at(0,0,0),inner=at(0,.018,0);
 for(let k=0;k<8;k++){
  const j=(k+1)%8;
  g.quad(outer,outer,rings[0][k],rings[0][j],warm,2);
  for(let i=0;i<5;i++){
   const a=rings[i],b=rings[i+1];
   // Six genuine raised bronze collar facets, two opposing plain facets
   // for a subtle open-handed silhouette. Each facet has a 1.5mm outward
   // crest, not a coplanar subdivision; extrema remain within the same slot.
   if(i===1&&k!==0&&k!==4){
    const corners=[a[k],b[k],b[j],a[j]],ang=(k+.5)*Math.PI/4;
    const centre:V=[corners.reduce((sum,p)=>sum+p[0],0)/4+.0015*Math.cos(ang)/.24,
      corners.reduce((sum,p)=>sum+p[1],0)/4,
      corners.reduce((sum,p)=>sum+p[2],0)/4+.0015*Math.sin(ang)/.23];
    for(let m=0;m<4;m++)g.quad(corners[m],corners[m],corners[(m+1)%4],centre,brass,1);
   }else g.quad(a[k],b[k],b[j],a[j],i===2?brass:i>=3?warm:glaze,i===2?1:2);
  }
  g.quad(inner,inner,rings[5][j],rings[5][k],cinder,2);
 }
 // The admitted V1 bowl and collar are unchanged. The three dry reeds need
 // enough separation and contrast to survive a normal standing view; retain
 // the same three closed boxes, ash-floor penetration and stone atlas band.
 for(const [x,z,top] of [[-.034,.004,.120],[0,.012,.13],[.034,.004,.124]] as const){
  const bottom=.016,c=at(x,(bottom+top)/2,z);
  g.box(c[0],c[1],c[2],.0095/.24,(top-bottom)/.13,.0095/.23,dryReed,2);
 }
}
