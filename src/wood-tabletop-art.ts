// Original small household timber serving/storage pieces. Shared wood atlas,
// normalized [-.5,.5] local boxes; no new textures or collision bodies.
type V=readonly [number,number,number];
type Draw={box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:V,band?:0|1|2):void};
export const WOOD_TABLETOP_ART={
 "wooden-trencher":{sizeM:[.17,.043,.21] as V,triangles:60},
 "lidded-spice-box":{sizeM:[.155,.112,.16] as V,triangles:60}
} as const;
export type WoodTabletopKind=keyof typeof WOOD_TABLETOP_ART;
export type WoodTabletopKey={family:"wood-tabletop";kind:WoodTabletopKind;variant:0};
export function buildWoodTabletopArt(draw:Draw,kind:WoodTabletopKind){
 const [w,h,d]=WOOD_TABLETOP_ART[kind].sizeM;
 const box=(x:number,y:number,z:number,a:number,b:number,c:number,col:V)=>draw.box(x/w,y/h-.5,z/d,a/w,b/h,c/d,col,0);
 const oak:V=[166,113,67],dark:V=[115,73,44],lip:V=[187,137,85];
 if(kind==="wooden-trencher"){
  // Genuine open shallow bowl: solid floor, four visible raised rim boards;
  // empty cavity remains visible from above without transparency.
  box(0,.009,0,w,.018,d,oak);
  for(const x of [-.075,.075])box(x,.030,0,.02,.026,d,dark);
  for(const z of [-.095,.095])box(0,.030,z,.13,.026,.02,lip);
 }else{
  // A compact wooden spice/tea caddy, stepped lid, contrasting lid rails and
  // a recognizable raised wooden grip (not a painted graphic).
  box(0,.039,0,.143,.078,.148,oak);
  box(0,.086,0,w,.018,d,dark);
  for(const x of [-.039,.039])box(x,.103,0,.022,.016,.074,lip);
  box(0,.104,0,.098,.015,.027,lip);
 }
}
