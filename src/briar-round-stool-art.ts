type Point=readonly [number,number,number];
type Face=(a:Point,b:Point,c:Point,d:Point,tint:Point,band:0)=>void;

// Authored source is a 0.31412 x 0.30 m stool. Fit the original centered
// visual envelope, keeping the lowest face at the support and the top at
// the old seat height. The solid legs actually enter the seat by 1 mm.
export const BRIAR_ROUND_STOOL_VISUAL="briar-round-stool" as const;
export const BRIAR_ROUND_STOOL_SIZE=[.40,.44,.41] as const;
export function buildBriarRoundStool(quad:Face,worn:boolean){
 const radius=.17,scale=.36/(2*radius*Math.cos(Math.PI/8));
 const [width,height,depth]=BRIAR_ROUND_STOOL_SIZE;
 const map=(x:number,y:number,z:number):Point=>[x*scale/width,y/height-.5,z*scale/depth];
 const seatBase=height*.26/.30,join=seatBase+.001;
 const top:Point=worn?[145,110,76]:[156,116,77],edge:Point=worn?[109,79,52]:[122,83,49],
  legs:Point=worn?[116,83,54]:[131,93,55];
 const oct=(y:number,r:number)=>Array.from({length:8},(_,i)=>{
  const angle=(2*i+1)*Math.PI/8;return map(r*Math.cos(angle),y,r*Math.sin(angle));
 });
 const low=oct(seatBase,radius),high=oct(height,.158);
 for(let i=0;i<8;i++){
  const j=(i+1)%8;quad(low[j],low[i],high[i],high[j],edge,0);
 }
 // Use the first polygon vertex as the fan pivot (no centre vertices).
 for(let i=1;i<7;i++){
  quad(low[0],low[0],low[i],low[i+1],edge,0);
  quad(high[0],high[0],high[i+1],high[i],top,0);
 }
 const ring=(x:number,y:number,z:number,w:number):readonly Point[]=>{
  const h=w/2;
  return [map(x-h,y,z+h),map(x+h,y,z+h),map(x+h,y,z-h),map(x-h,y,z-h)];
 };
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const a=ring(sx*.13,0,sz*.13,.028),b=ring(sx*.09,join,sz*.09,.035);
  for(let i=0;i<4;i++){
   const j=(i+1)%4;quad(a[i],a[j],b[j],b[i],legs,0);
  }
  quad(b[0],b[1],b[2],b[3],legs,0);
  quad(a[3],a[2],a[1],a[0],edge,0);
 }
}
