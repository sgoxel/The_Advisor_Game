// Four tiny reusable silhouettes for raised grass cards; only alpha is sampled.
export const GRASS_ATLAS = { width:512, height:128, slot:128, pad:4, inset:120 } as const;
const A=GRASS_ATLAS;
export const grassWhiteUv=[2.5/A.width,2.5/A.height] as const;
export function grassAtlasUv(variant:number,u:number,v:number):readonly [number,number] {
  return [((variant&3)*A.slot+A.pad+.5+u*(A.inset-1))/A.width,(A.pad+.5+v*(A.inset-1))/A.height];
}
const hash=(i:number)=>{let n=Math.imul(i^0xb472239,0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;};
type Point=[number,number];
const cross=(a:Point,b:Point,x:number,y:number)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
export function makeGrassBladeAtlas(blades=168):Uint8Array {
  const data=new Uint8Array(A.width*A.height*4);
  const write=(x:number,y:number)=>{const i=(y*A.width+x)*4;data.fill(255,i,i+4);};
  for(let y=0;y<4;y++)for(let x=0;x<4;x++)write(x,y); // full-opacity tree/shrub sentinel
  for(let k=0;k<4;k++){
    const tri=(a:Point,b:Point,c:Point)=>{
      const minX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])*A.inset)),
        maxX=Math.min(A.inset-1,Math.floor(Math.max(a[0],b[0],c[0])*A.inset)),
        minY=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])*A.inset)),
        maxY=Math.min(A.inset-1,Math.floor(Math.max(a[1],b[1],c[1])*A.inset)),
        sign=Math.sign(cross(a,b,c[0],c[1]));
      if(!sign)return;
      for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
        const u=(x+.5)/A.inset,v=(y+.5)/A.inset;
        // Round the ends to keep the card footprint from reading as a square stamp.
        const edge=(Math.abs(u-.48)/.52)**3+((v-.50)/.525)**4;
        if(edge<=1&&sign*cross(a,b,u,v)>=0&&sign*cross(b,c,u,v)>=0&&sign*cross(c,a,u,v)>=0)
          write(k*A.slot+A.pad+x,A.pad+y);
      }
    };
    for(let i=0;i<blades+k;i++){
      const j=k*1033+i*19, rootU=.015+hash(j+5)*.58, rootV=.035+.93*hash(j+1);
      const length=(.24+hash(j+2)*.47)*(k===0?1:k===1?.87:k===2?.93:.80);
      const bend=(hash(j+3)-.48)*(.14+k*.02), width=.008+.011*hash(j+4);
      const a:Point=[rootU,rootV-width*.46],b:Point=[rootU,rootV+width*.46];
      const l:Point=[rootU+length*.44,rootV+bend*.27-width],r:Point=[rootU+length*.44,rootV+bend*.27+width];
      const tip:Point=[Math.min(.987,rootU+length),rootV+bend];
      tri(a,b,l);tri(l,b,r);tri(l,r,tip);
    }
  }
  return data;
}
