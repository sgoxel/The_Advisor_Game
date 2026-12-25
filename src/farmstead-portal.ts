import type {ServiceEntrance} from "./settlement-service-entrance.ts";

export type FarmsteadPortalFeature=Readonly<{kind:string;service?:string;ownerId?:string;code:string;widthM?:number;depthM?:number;serviceEntrance?:ServiceEntrance;fpsSupplement?:boolean}>;
/** Exact native rectangular farmhouse portal. Keep front pilot unchanged;
 * side/rear doors are bounded to clear noncorner service openings. */
export function farmsteadPortalFrame(f:FarmsteadPortalFeature){
 const e=f.serviceEntrance;
 if(f.kind!=="service"||f.service!=="farmstead"||f.fpsSupplement||!f.ownerId||!f.code.endsWith("/PLOT/FARMSTEAD")||
    f.widthM!==18||f.depthM!==15||!e||![e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)||e.width!==1.3||e.height!==2.2)return;
 const wallYaw=[0,Math.PI/2,-Math.PI/2,Math.PI].find(t=>Math.abs(t-e.wallYaw)<1e-8);
 if(wallYaw===undefined)return;
 const side=Math.abs(Math.sin(wallYaw))>.5,halfWidthM=side?7.5:9,halfDepthM=side?9:7.5;
 const across=e.x*Math.cos(wallYaw)-e.z*Math.sin(wallYaw),outside=e.x*Math.sin(wallYaw)+e.z*Math.cos(wallYaw);
 if(Math.abs(outside-halfDepthM)>1e-8)return;
 if(wallYaw===0?Math.abs(across)>.9:Math.abs(across)>2.1||halfWidthM-Math.abs(across)<6.3)return;
 return {wallYaw,halfWidthM,halfDepthM,across} as const;
}
export function farmsteadPortalEligible(f:FarmsteadPortalFeature):boolean{return farmsteadPortalFrame(f)!==undefined;}
export type FarmsteadFixture=Readonly<{box:readonly [number,number,number,number,number,number];kind:"crate"|"hay"|"trough"}>;
/** Small grounded fixed barn contents, clear of the central entry lane. */
export function farmsteadFixtures(left:number,right:number,far:number,key:string):readonly FarmsteadFixture[]{
 if(![left,right,far].every(Number.isFinite)||left>-6||right<6||far<10)return [];
 let bits=2166136261;for(const c of key)bits=Math.imul(bits^c.charCodeAt(0),16777619);
 const z=far-2.5-(bits>>>0)%3*.4;
 return [
   {kind:"crate",box:[left+.65,0,3,left+2,.8,4.3]},
   {kind:"crate",box:[left+.65,0,4.55,left+1.8,1.05,5.65]},
   {kind:"hay",box:[right-3.2,0,z,right-1.8,.7,z+1.15]},
   {kind:"hay",box:[right-1.65,0,z,right-.55,.94,z+1.15]},
   {kind:"trough",box:[right-1.5,0,4.2,right-.55,.64,6.25]},
 ];
}
