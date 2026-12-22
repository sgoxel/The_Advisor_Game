import { PROP_PHYSICS_PROFILES as profiles, type PropVec3 } from "./prop-physics-profile.ts";

export const PROP_SCALE_PROFILES=["crate","loadedCrate","barrel","vase","bowl","plate","table","chair"] as const;
export type PropScaleProfile=typeof PROP_SCALE_PROFILES[number]|"stool";
export type PropScaleInstance=Readonly<{id:string;profile:PropScaleProfile;centreM:PropVec3;yawRad:number;variant:number}>;
export const PROP_SCALE_ROWS=16, PROP_SCALE_COLUMNS=20;
export const PROP_SCALE_VISIBLE=PROP_SCALE_ROWS*PROP_SCALE_COLUMNS;
const CELL=2;

function noise(seed:string){
 let state=2166136261;
 for(let i=0;i<seed.length;i++)state=Math.imul(state^seed.charCodeAt(i),16777619);
 return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/0x100000000;};
}

/** Private scale fixture, not part of Millwell or public world generation.
 * Four existing profiles, a clear aisle after each block of four rows, and
 * stable object IDs independent of instance buffer position. No solver here. */
export function planPropScaleFixture(seed:string):readonly PropScaleInstance[]{
 const next=noise(seed);
 return Array.from({length:PROP_SCALE_VISIBLE},(_,i)=>{
  const row=Math.floor(i/PROP_SCALE_COLUMNS),col=i%PROP_SCALE_COLUMNS;
  const base=PROP_SCALE_PROFILES[(row+col)%PROP_SCALE_PROFILES.length];
  const variant=(row+Math.floor(col/4))%2;
  const profile=base==="chair"&&variant===1?"stool":base;
  return {id:JSON.stringify([seed,"prop-scale-1",row,col]),profile,
   centreM:[(col-9.5)*1.05+(next()-.5)*.12,profiles[profile].sizeM[1]/2,
    row*1.05+Math.floor(row/4)*1.1+(next()-.5)*.12],
   yawRad:(next()-.5)*.36,variant:base==="chair"?0:variant};
 });
}

/** Immutable home positions are indexed once. Active moving objects belong to
 * a separate bounded solver map, never to a per-frame rebuild of this index. */
export function indexPropScaleFixture(instances:readonly PropScaleInstance[]){
 const grid=new Map<string,PropScaleInstance[]>();
 for(const item of instances){
  const [x,,z]=item.centreM,key=Math.floor(x/CELL)+"/"+Math.floor(z/CELL);
  const list=grid.get(key);if(list)list.push(item);else grid.set(key,[item]);
 }
 return { nearby(x:number,z:number,radius:number,max:number,excluded?:ReadonlySet<string>){
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(radius)||radius<=0||radius>8||
   !Number.isSafeInteger(max)||max<=0||max>32)return [];
  const hits:{item:PropScaleInstance;d2:number}[]=[];
  for(let j=Math.floor((z-radius)/CELL);j<=Math.floor((z+radius)/CELL);j++)
   for(let i=Math.floor((x-radius)/CELL);i<=Math.floor((x+radius)/CELL);i++)
    for(const item of grid.get(i+"/"+j)??[]){
     if(excluded?.has(item.id))continue;
     const [a,,b]=item.centreM,d2=(x-a)**2+(z-b)**2;
     if(d2<=radius*radius)hits.push({item,d2});
    }
  hits.sort((a,b)=>a.d2-b.d2||(a.item.id<b.item.id?-1:a.item.id>b.item.id?1:0));
  return hits.slice(0,max).map(hit=>hit.item);
 }};
}
