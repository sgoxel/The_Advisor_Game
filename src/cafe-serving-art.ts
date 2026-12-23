type V=readonly [number,number,number];
type Band=0|1|2;
export type CafeServingKind="oat-loaf"|"cut-cheese";
export const CAFE_SERVING_LIMITS={
 "oat-loaf":{sizeM:[.42,.151,.25] as V,maxTriangles:46},
 "cut-cheese":{sizeM:[.28,.145,.28] as V,maxTriangles:24},
} as const;
type Art={quad(a:V,b:V,c:V,d:V,colour:V,band:Band):void;box(x:number,y:number,z:number,w:number,h:number,d:number,colour:V,band:Band):void};

export function buildCafeServingArt(draw:Art,kind:CafeServingKind){
 const [w,h,d]=CAFE_SERVING_LIMITS[kind].sizeM;
 const at=([x,y,z]:V):V=>[x/w,y/h-.5,z/d];
 const quad=(a:V,b:V,c:V,d:V,rgb:V,band:Band)=>draw.quad(at(a),at(b),at(c),at(d),rgb,band);
 const tri=(a:V,b:V,c:V,rgb:V,band:Band)=>quad(a,a,b,c,rgb,band);
 if(kind==="oat-loaf"){
  draw.box(0,.012/h-.5,0,1,.024/h,1,[127,89,47],0);
  const p=(ring:number,i:number):V=>{
   const [rx,rz,y]=[[.144,.072,.024],[.177,.090,.075],[.139,.067,.145]][ring],a=i*Math.PI/3;
   return [rx*Math.cos(a),y,rz*Math.sin(a)];
  };
  for(let j=0;j<2;j++)for(let i=0;i<6;i++)quad(p(j,i),p(j+1,i),p(j+1,i+1),p(j,i+1),
   i%2?[174,104,53]:[196,130,62],0);
  for(let i=1;i<5;i++)tri(p(2,0),p(2,i+1),p(2,i),[189,118,54],0);
  for(const x of [-.071,0,.071])quad([x-.018,.150,-.031],[x-.032,.150,-.031],
    [x+.018,.150,.031],[x+.032,.150,.031],[233,181,111],0);
 }else{
  const centre=(y:number):V=>[0,y,0];
  // Open 90-degree sector faces the native +Z patio, with two real flat
  // cut faces. The curved rind and grain-tinted faces share the existing atlas.
  const p=(i:number,y:number):V=>{
   const a=(135+i*54)*Math.PI/180;
   return [.138*Math.cos(a),y,.138*Math.sin(a)];
  };
  const cream:V=[241,211,140],cut:V=[255,221,157],rind:V=[174,110,55];
  for(let i=0;i<5;i++){
   quad(p(i,0),p(i,.145),p(i+1,.145),p(i+1,0),rind,0);
   tri(centre(.145),p(i+1,.145),p(i,.145),cream,2);
   tri(centre(0),p(i,0),p(i+1,0),rind,0);
  }
  quad(centre(0),centre(.145),p(0,.145),p(0,0),cut,2);
  quad(p(5,0),p(5,.145),centre(.145),centre(0),cut,2);
 }
}
