/** Original low-poly corvid prototype. Metres, local +Z forward.
 * Flight bounds are restricted to the previously swept envelope. */
type Vec = readonly [number,number,number];
type Color = readonly [number,number,number];
export type CrowPose="stand"|"up"|"glide"|"down"|"brake";
const charcoal:Color=[39,44,51], back:Color=[51,60,72], dark:Color=[25,29,36],
  inner:Color=[46,51,61], blue:Color=[43,52,68], bill:Color=[31,34,39],
  legs:Color=[40,37,38], edge:Color=[79,82,88], iris:Color=[76,60,44], pupil:Color=[16,17,20];
export function coniferCrowModel(pose:CrowPose,close=false){
 const positions:number[]=[],colors:number[]=[];
 const face=(a:Vec,b:Vec,c:Vec,t:Color)=>{
  const ab=b.map((v,i)=>v-a[i]), ac=c.map((v,i)=>v-a[i]);
  if(Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])<1e-8)return;
  for(const v of [a,b,c]){positions.push(...v);colors.push(...t,255);}
 };
 const quad=(a:Vec,b:Vec,c:Vec,d:Vec,t:Color)=>{face(a,b,c,t);face(a,c,d,t);};
 const ellipse=(c:Vec,r:Vec,t:Color,sides=close?6:8,rings=3,tilt=0)=>{
  const v=(i:number,j:number):Vec=>{
   const u=Math.PI*i/rings,a=Math.PI*2*j/sides,
    x=r[0]*Math.sin(u)*Math.cos(a),y=r[1]*Math.cos(u),z=r[2]*Math.sin(u)*Math.sin(a);
   return [c[0]+x,c[1]+y*Math.cos(tilt)+z*Math.sin(tilt),c[2]+z*Math.cos(tilt)-y*Math.sin(tilt)];
  };
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
   face(v(i,j),v(i+1,j),v(i,j+1),t);
   face(v(i,j+1),v(i+1,j),v(i+1,j+1),t);
  }
 };
 const stand=pose==="stand", brake=pose==="brake", head:[number,number,number]=[0,stand?.292:.253,stand?.111:.151];
 ellipse([0,.183,-.024],[.070,.082,.140],charcoal,close?6:8,4,-.13);
 ellipse([0,.227,.080],[.050,.075,.060],inner,6,3,.47);
 ellipse(head,[.048,.046,.049],back,close?6:8,3,.17);
 // Long tapered crow bill with a subtle raised bridge, not a hook or pigeon cere.
 const z=head[2]+.036,y=head[1]-.012,t:Vec=[0,y-.012,z+.079],d:Vec=[0,y+.023,z],e:Vec=[0,y-.021,z],
  l:Vec=[-.020,y-.005,z],r:Vec=[.020,y-.005,z];
 face(d,r,t,edge);face(d,t,l,bill);face(e,t,r,dark);face(e,l,t,bill);
 const tailY=brake?.235:.168,tailW=brake?.084:.062;
 // Slightly rounded fan, with independently shaped outer trailing feathers.
 for(let i=0;i<7;i++){
  const a=(i-3.5)/3.5,b=(i-2.5)/3.5;
  quad([a*.034,.185,-.126],[b*.034,.185,-.126],
   [b*tailW,tailY-.016*Math.abs(b),-.300+.052*b*b],
   [a*tailW,tailY-.016*Math.abs(a),-.300+.052*a*a],i%2?dark:blue);
 }
 for(const side of [-1,1]){
  if(stand){
   ellipse([side*.052,.184,-.081],[.036,.059,.127],dark,6,3,-.16);
   ellipse([side*.057,.219,-.040],[.030,.039,.090],blue,6,3,-.11);
  }else{
   const lift=pose==="up"?.345:pose==="down"?-.092:brake?.271:.018;
   const sweep=brake?.068:0, span=brake?.438:.544;
   const v=(x:number,h:number,z:number):Vec=>[side*x,h,z];
   const a=v(.039,.222,.043), b=v(.037,.205,-.109);
   const c=v(.199,.235+lift*.31,.073-sweep*.45), d=v(.205,.211+lift*.37,-.151-sweep*.55);
   const e=v(.388,.232+lift*.77,.028-sweep), f=v(.368,.212+lift*.79,-.148-sweep);
   // Reflections reverse winding. Emit both wings with physically upward
   // top normals, or one mirrored wing shades as an underside.
   const wingQuad=(a:Vec,b:Vec,c:Vec,d:Vec,t:Color)=>{
     const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
     if(ny<0)quad(d,c,b,a,t);else quad(a,b,c,d,t);
   };
   wingQuad(a,b,d,c,inner);wingQuad(c,d,f,e,back);
   // Individual tapered primaries have gaps only at their leading tips.
   for(let i=0;i<6;i++){
    const a=i/6,b=(i+1)/6;
    const root=(t:number):Vec=>e.map((left,k)=>f[k]+(left-f[k])*t) as unknown as Vec;
    const tip=v(span-.091*(1-a),.212+lift*(.86+.11*a),-.175+.189*a-sweep*.95);
    const near=v(span-.091*(1-b)-.010,.216+lift*(.86+.11*b),-.170+.189*b-sweep*.95);
    wingQuad(root(a),root(b),near,tip,i%2?blue:dark);
   }
  }
  ellipse([side*.044,head[1]+.005,head[2]+.018],[.005,.006,.006],iris,5,2);
  if(!close)ellipse([side*.048,head[1]+.005,head[2]+.019],[.003,.003,.004],pupil,4,2);
  if(stand||brake){
   const footY=stand?0:.06;
   ellipse([side*.029,.061+footY,-.005],[.007,.054,.008],legs,5,3);
   // Small toes are the only triangles near ground. Keep within the checked 13 cm square.
   for(let toe=-1;toe<2;toe++){
    const p:Vec=[side*.027+toe*.004,.010+footY,.000], t:Vec=[side*.027+toe*.010,footY,.052-Math.abs(toe)*.008];
    face([p[0]-.004,p[1],p[2]],[p[0]+.004,p[1],p[2]],t,legs);
   }
  }
 }
 return {positions:new Float32Array(positions),colors:new Uint8Array(colors),triangles:positions.length/9};
}
