import type { ForestPerchLimb, LimbPoint } from "./forest-perch-limb.ts";
import type { CrowPoint } from "./woodland-crow-model.ts";

/** Convert the authored foot-datum pose to the existing timber plane.
 * This is presentation only: it neither moves nor selects the official perch. */
export function crowPointOnLimb(point:CrowPoint,limb:ForestPerchLimb):LimbPoint {
  const [a,b,d]=limb.triangles[0], c=limb.triangles[1][2],
    root=a.map((v,i)=>(v+b[i])/2),
    tip=c.map((v,i)=>(v+d[i])/2),
    f=tip.map((v,i)=>v-root[i]),
    length=Math.hypot(f[0],f[2]),
    width=Math.hypot(b[0]-a[0],b[2]-a[2]),
    [x,y,z]=point;
  return [
    root[0]+.8*f[0]+(b[0]-a[0])/width*x+f[0]/length*z,
    root[1]+.8*f[1]+y+f[1]/length*z,
    root[2]+.8*f[2]+(b[2]-a[2])/width*x+f[2]/length*z,
  ];
}
