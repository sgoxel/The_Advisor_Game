import type {ServiceEntrance} from "./settlement-service-entrance.ts";

export type FarmsteadPortalFeature=Readonly<{kind:string;service?:string;ownerId?:string;code:string;widthM?:number;depthM?:number;serviceEntrance?:ServiceEntrance;fpsSupplement?:boolean}>;
/** The ordinary 18x15m front-door barn; the side/corner-door envelopes retain
 * their stock closed facade until their differently oriented route is certified. */
export function farmsteadPortalEligible(f:FarmsteadPortalFeature):boolean{
 const e=f.serviceEntrance;
 return f.kind==="service"&&f.service==="farmstead"&&!f.fpsSupplement&&!!f.ownerId&&f.code.endsWith("/PLOT/FARMSTEAD")&&
    f.widthM===18&&f.depthM===15&&!!e&&[e.x,e.z,e.wallYaw,e.width,e.height].every(Number.isFinite)&&
    Math.abs(e.x)<=.9&&Math.abs(e.z-7.5)<1e-8&&Math.abs(e.wallYaw)<1e-8&&e.width===1.3&&e.height===2.2;
}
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
