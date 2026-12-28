import type {MeshInstance} from "playcanvas";

/** PlayCanvas invalidates an existing material-uniform override even when
 * setParameter receives the same scalar. Keep the original explicit instance
 * parameter (including the first write on a new instance) and skip only an
 * identical already-installed scalar. Never assume material defaults or cache
 * across instance replacement, external deletion or a signed LOD transition. */
export function setLodCoverageIfChanged(
 instance:Pick<MeshInstance,"getParameters"|"setParameter">, value:number,
):boolean{
 const prior=instance.getParameters().get("lodCoverage");
 if(prior&&Object.is(prior.data,value))return false;
 instance.setParameter("lodCoverage",value);
 return true;
}
