type Point=readonly [number,number,number];
type Face=(a:Point,b:Point,c:Point,d:Point,tint:Point,band:0)=>void;

// Authored source is a 0.31412 x 0.30 m stool. Fit the original centered
// visual envelope, keeping the lowest face at the support and the top at
// the old seat height. The solid legs actually enter the seat by 1 mm.
export const BRIAR_ROUND_STOOL_VISUAL="briar-round-stool" as const;
export const BRIAR_ROUND_STOOL_SIZE=[.40,.44,.41] as const;
type UV=readonly [number,number];
type TopTriangle=(a:Point,b:Point,c:Point,tint:Point,uv:readonly [UV,UV,UV])=>void;
export function buildBriarRoundStool(quad:Face,worn:boolean,topTriangle:TopTriangle){
 const radius=.17,scale=.36/(2*radius*Math.cos(Math.PI/8));
 const [width,height,depth]=BRIAR_ROUND_STOOL_SIZE;
 const map=(x:number,y:number,z:number):Point=>[x*scale/width,y/height-.5,z*scale/depth];
 const seatBase=height*.26/.30,join=seatBase+.001;
 const top:Point=worn?[145,110,76]:[156,116,77],edge:Point=worn?[109,79,52]:[122,83,49],
  legs:Point=worn?[116,83,54]:[131,93,55];
 const oct=(y:number,r:number)=>Array.from({length:8},(_,i)=>{
  const angle=(2*i+1)*Math.PI/8;return map(r*Math.cos(angle),y,r*Math.sin(angle));
 });
 const topRadius=.158,low=oct(seatBase,radius),high=oct(height,topRadius);
 // A single planar grain across the entire octagonal seat. U varies across
 // the timber and V runs along its grain; no fan wedge remaps the atlas.
 const rim=topRadius*scale*Math.cos(Math.PI/8),u0=.009,u1=1/3-.009,v0=.025,v1=.975;
 const axis=(p:number,a:number,b:number)=>Math.max(a,Math.min(b,a+(b-a)*(.5+p/(2*rim))));
 const grain=([x,,z]:Point):UV=>[axis(x*width,u0,u1),axis(z*depth,v0,v1)];
 for(let i=0;i<8;i++){
  const j=(i+1)%8;quad(low[j],low[i],high[i],high[j],edge,0);
 }
 // Use the first polygon vertex as the fan pivot (no centre vertices).
 for(let i=1;i<7;i++){
  quad(low[0],low[0],low[i],low[i+1],edge,0);
  const a=high[0],b=high[i+1],c=high[i];
  topTriangle(a,b,c,top,[grain(a),grain(b),grain(c)]);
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
