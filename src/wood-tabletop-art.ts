// Original small household timber serving/storage pieces. Shared wood atlas,
// normalized [-.5,.5] local boxes; no new textures or collision bodies.
type V=readonly [number,number,number];
type Draw={box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:V,band?:0|1|2):void;quad(a:V,b:V,c:V,d:V,rgb:V,band?:0|1|2):void};
export const WOOD_TABLETOP_ART={
 "wooden-trencher":{sizeM:[.17,.043,.21] as V,triangles:48},
 "lidded-spice-box":{sizeM:[.155,.112,.16] as V,triangles:60}
} as const;
export type WoodTabletopKind=keyof typeof WOOD_TABLETOP_ART;
export type WoodTabletopKey={family:"wood-tabletop";kind:WoodTabletopKind;variant:0};
export function buildWoodTabletopArt(draw:Draw,kind:WoodTabletopKind){
 const [w,h,d]=WOOD_TABLETOP_ART[kind].sizeM;
 const box=(x:number,y:number,z:number,a:number,b:number,c:number,col:V)=>draw.box(x/w,y/h-.5,z/d,a/w,b/h,c/d,col,0);
 const oak:V=[166,113,67],dark:V=[115,73,44],lip:V=[187,137,85];
 if(kind==="wooden-trencher"){
  // Closed timber shell with a tapered six-sided open cavity. The original
  // .17 x .043 x .21 m slot, tangent atlas band and floor anchor are unchanged.
  const at=(x:number,y:number,z:number):V=>[x/w,y/h-.5,z/d];
  const ring=(x:number,y:number,z:number):V[]=>[at(x,y,0),at(x/2,y,z),at(-x/2,y,z),at(-x,y,0),at(-x/2,y,-z),at(x/2,y,-z)];
  const r0=ring(.056,0,.072),r1=ring(.085,.043,.105),r2=ring(.075,.043,.094),r3=ring(.036,.012,.046),
    cb=at(0,0,0),cf=at(0,.012,0);
  for(let i=0;i<6;i++){const j=(i+1)%6;
   draw.quad(cb,cb,r0[i],r0[j],dark,0);
   draw.quad(r0[i],r1[i],r1[j],r0[j],oak,0);
   draw.quad(r1[i],r2[i],r2[j],r1[j],lip,0);
   draw.quad(r2[i],r3[i],r3[j],r2[j],oak,0);
   draw.quad(cf,cf,r3[j],r3[i],dark,0);
  }
 }else{
  // A compact wooden spice/tea caddy, stepped lid, contrasting lid rails and
  // a recognizable raised wooden grip (not a painted graphic).
  box(0,.039,0,.143,.078,.148,oak);
  box(0,.086,0,w,.018,d,dark);
  for(const x of [-.039,.039])box(x,.103,0,.022,.016,.074,lip);
  box(0,.104,0,.098,.015,.027,lip);
 }
}
