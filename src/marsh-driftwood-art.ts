import original from "./assets/opencode/marsh-driftwood-102.json" with {type:"json"};
import type {MedievalWorldPropBuilder} from "./medieval-world-prop-recipes.ts";
type V=readonly [number,number,number];
type Band=0|1|2;
export const MARSH_DRIFTWOOD_SIZE_M=[.95,.32,.66] as const;
export const MARSH_DRIFTWOOD_TRIANGLES=102;
/** Exact original inert recipe, not OpenCode-generated executable source.
 * Same quad builder convention and atlas bands as existing themed meshes. */
function validated(){
 if(original.schema!=="advisor-inert-builder-recipe-v1"||original.id!=="marsh-driftwood-102"||
    original.coordinateSpace!=="normalized [-0.5,0.5]"||original.expectedTriangles!==MARSH_DRIFTWOOD_TRIANGLES||
    original.triangles.length!==MARSH_DRIFTWOOD_TRIANGLES||original.maxTriangles!==140||!original.nonEmissive||
    original.boxes.length!==0||original.owner!==null||original.placement!==null||
    original.sizeM.some((n,i)=>n!==MARSH_DRIFTWOOD_SIZE_M[i])||original.sizeM.length!==3||original.vertices.length!==59)return;
 const points:V[]=[];
 for(const p of original.vertices){
  if(p.length!==3||p.some(n=>!Number.isFinite(n)||Math.abs(n)>.5))return;
  points.push(Object.freeze([...p]) as V);
 }
 const tris:{a:V;b:V;c:V;rgb:V;band:Band}[]=[],edges=new Map<string,number>();
 for(const f of original.triangles){
  if(f.v.length!==3||new Set(f.v).size!==3||f.v.some(i=>!Number.isInteger(i)||i<0||i>=points.length)||
     f.rgb.length!==3||f.rgb.some(n=>!Number.isInteger(n)||n<0||n>255)||![0,1,2].includes(f.band))return;
  const [a,b,c]=f.v.map(i=>points[i]),u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);
  if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])<1e-10)return;
  for(let i=0;i<3;i++){const key=f.v[i]+"/"+f.v[(i+1)%3];edges.set(key,(edges.get(key)??0)+1);}
  tris.push(Object.freeze({a,b,c,rgb:Object.freeze([...f.rgb]) as V,band:f.band as Band}));
 }
 for(const [k,n] of edges){const [a,b]=k.split("/");if(edges.get(b+"/"+a)!==n)return;}
 if(Math.min(...points.map(p=>p[1]))!==-.5)return;
 return Object.freeze(tris);
}
const recipe=validated();
export function buildMarshDriftwoodArt(builder:Pick<MedievalWorldPropBuilder,"quad">):boolean {
 if(!recipe)return false;
 for(const {a,b,c,rgb,band} of recipe)builder.quad(a,b,c,c,rgb,band);
 return true;
}
