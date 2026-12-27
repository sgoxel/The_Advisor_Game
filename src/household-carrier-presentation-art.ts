/** Render-only V0 replacement: native household ownership, size, IDs,
 * original producer art metadata and protected world geometry stay intact. */
type V=readonly [number,number,number];
type Band=0|1|2;
type Builder=Readonly<{box(x:number,y:number,z:number,w:number,h:number,d:number,rgb:V,band?:Band):void;
 quad(a:V,b:V,c:V,d:V,rgb:V,band?:Band):void}>;
const end:V=[98,66,43],wood:V=[166,108,59],iron:V=[83,76,62],fresh:V=[192,143,91],bark:V=[94,65,43],tint:V=[140,87,57];
export function buildRearHandleLogCarrier(g:Builder){
 const {box:b,quad:q}=g;
 // V0: a low timber cradle with a high rear carrying handle. Keep the
 // former 144-triangle budget: 8 closed boxes + 3 closed five-sided logs.
 // All model coordinates begin at measured metric support Y=0 and normalize
 // to the identical native slot; no new object, material or physical shape.

  const at=(x:number,y:number,z:number):V=>[x/.62,y/.67-.5,z/.36];
  const beam=(x:number,y:number,z:number,w:number,h:number,d:number,col:V,band:Band=0)=>{
   const c=at(x,y,z);b(c[0],c[1],c[2],w/.62,h/.67,d/.36,col,band);
  };
  for(const x of [-.23,.23])beam(x,.025,0,.08,.05,.36,end);
  beam(0,.0725,0,.58,.045,.36,wood);
  for(const x of [-.275,.275]){
   beam(x,.1225,0,.03,.055,.36,iron,1);
   beam(x,.385,-.155,.03,.47,.05,wood);
  }
  beam(0,.645,-.155,.62,.05,.05,fresh);
  for(const [x,h,z] of [[-.165,.096,.145],[0,.12,.134],[.165,.103,.141]] as const){
   const profile=[[-.08,0],[.08,0],[.0565685,h*.70710625],[0,h],[-.0565685,h*.70710625]] as const;
   const back=profile.map(([dx,dy])=>at(x+dx,.095+dy,-z)),front=profile.map(([dx,dy])=>at(x+dx,.095+dy,z));
   for(let i=0;i<5;i++){const j=(i+1)%5;q(back[i],back[j],front[j],front[i],i===0?end:bark,0);}
   for(let i=1;i<4;i++){q(front[0],front[0],front[i],front[i+1],i===2?tint:fresh,0);q(back[0],back[0],back[i+1],back[i],i===2?tint:fresh,0);}
  }
}
