import {WORLD_SURFACE} from "./world-metal.ts";
type Box=readonly [number,number,number,number,number,number];
/** Native 15 x 13 metre keep/chateau wall bands. Face numbers are the
 * exact closed-quad order of the ordinary Builder.boxYaw. Reveal/end,
 * horizontal, roof, turret and exterior faces deliberately stay stone. */
export function nativeMasonryInteriorFaces([l,b,n,r,t,f]:Box,thickness:number):readonly number[]{
 if(![l,b,n,r,t,f,thickness].every(Number.isFinite)||r<=l||t<=b||f<=n||![.42,.45].includes(thickness))return [];
 const eq=(a:number,b:number)=>Math.abs(a-b)<1e-7;
 if(eq(n,0)&&eq(f,thickness))return [0];
 if(eq(n,13-thickness)&&eq(f,13))return [2];
 if(eq(l,-7.5)&&eq(r,-7.5+thickness))return [1];
 if(eq(l,7.5-thickness)&&eq(r,7.5))return [3];
 return [];
}
export const NATIVE_MASONRY_INTERIOR_TAG=WORLD_SURFACE.interiorMasonry;
