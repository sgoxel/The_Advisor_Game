/** Original low-poly crow. Model units are metres, +Z forward and y=0 at
 * the feet. Mesh and wing poses cannot change any canonical crow state. */
export type CrowVisualTier = "hero" | "close";
export type CrowVisualPose = "perch" | "launch" | "up" | "glide" | "down" | "brake";
export type CrowPoint = readonly [number,number,number];
type RGB = readonly [number,number,number];
const breast:RGB=[39,46,57], back:RGB=[29,35,45], head:RGB=[37,43,54], neck:RGB=[54,60,78],
  covert:RGB=[46,55,71], feather:RGB=[24,29,39], shaft:RGB=[59,67,81], black:RGB=[19,23,31],
  claws:RGB=[43,44,51], eye:RGB=[16,13,14], glint:RGB=[158,157,151];

export function crowPoseForAction(action:"perch"|"takeoff"|"fly"|"land",tick:number):CrowVisualPose {
  if(action==="perch")return "perch";
  if(action==="takeoff")return "launch";
  if(action==="land")return "brake";
  return (["up","glide","down","glide"] as const)[((tick%4)+4)%4];
}

export function woodlandCrowModel(tier:CrowVisualTier,pose:CrowVisualPose) {
  const positions:number[]=[],colors:number[]=[],contacts:CrowPoint[]=[];
  const hero=tier==="hero",perched=pose==="perch",feet=perched||pose==="brake"||pose==="launch";
  const rings=hero?4:3,sides=hero?8:6;
  function tri(a:CrowPoint,b:CrowPoint,c:CrowPoint,col:RGB) {
    for(const point of [a,b,c]){positions.push(...point);colors.push(...col,255);}
  }
  function quad(a:CrowPoint,b:CrowPoint,c:CrowPoint,d:CrowPoint,col:RGB){
    tri(a,b,c,col);tri(a,c,d,col);
  }
  function fin(a:CrowPoint,b:CrowPoint,c:CrowPoint,d:CrowPoint,col:RGB){
    quad(a,b,c,d,col);quad(d,c,b,a,col);
  }
  function ovoid(c:CrowPoint,r:CrowPoint,col:RGB,tilt=0,n=sides,m=rings){
    const point=(i:number,j:number):CrowPoint=>{
      const u=i*Math.PI/m,h=j*2*Math.PI/n, y=r[1]*Math.cos(u),z=r[2]*Math.sin(u)*Math.sin(h);
      return [c[0]+r[0]*Math.sin(u)*Math.cos(h),c[1]+y*Math.cos(tilt)-z*Math.sin(tilt),
        c[2]+y*Math.sin(tilt)+z*Math.cos(tilt)];
    };
    for(let i=0;i<m;i++)for(let j=0;j<n;j++){
      const a=point(i,j),b=point(i,j+1),c=point(i+1,j),d=point(i+1,j+1);
      if(i>0)tri(a,b,c,col);
      if(i<m-1)tri(b,d,c,col);
    }
  }
  const y=perched?.168:.17,hy=perched?.279:pose==="brake"?.234:.218,hz=perched?.088:.141;
  ovoid([0,y,-.029],[.083,.080,.174],breast,-.15);
  ovoid([0,hy-.048,hz-.051],[.053,.063,.089],neck,-.40);
  ovoid([0,hy,hz],[.053,.056,.065],head,-.03);
  // The strong tapered upper beak separates the crow silhouette from a pigeon.
  const z=hz+.041,tip:CrowPoint=[0,hy-.022,z+.106],
    left:CrowPoint=[-.026,hy-.027,z],right:CrowPoint=[.026,hy-.027,z],ridge:CrowPoint=[0,hy+.015,z+.008],
    keel:CrowPoint=[0,hy-.043,z+.013];
  tri(left,tip,ridge,feather);tri(ridge,tip,right,black);
  tri(right,tip,keel,black);tri(keel,tip,left,black);
  tri(left,ridge,right,black);tri(right,keel,left,black);
  const tail=pose==="brake"?.092:perched?.049:.059;
  fin([-.039,y+.011,-.143],[.039,y+.011,-.143],[tail,y-.071,-.341],[-tail,y-.071,-.341],feather);
  for(const s of [-1,1]){
    if(perched){
      ovoid([s*.062,y+.008,-.074],[.045,.058,.150],back,-.21);
      fin([s*.098,y+.023,-.042],[s*.071,y+.041,-.102],
        [s*.048,y-.038,-.282],[s*.032,y-.045,-.260],feather);
    }else{
      const shift=pose==="up"?.27:pose==="down"?-.111:pose==="launch"?.21:pose==="brake"?.14:0;
      const width=pose==="glide"?.48:pose==="down"?.43:.45;
      const q=(x:number,dy:number,z:number):CrowPoint=>[s*x,Math.max(.025,y+dy),z];
      const a=q(.055,0,.022),b=q(.055,-.01,-.14),
        c=q(.23,shift*.44,.062),d=q(.22,shift*.46-.014,-.151),
        e=q(width*.79,shift*.8,.02),f=q(width*.76,shift*.8,-.111);
      fin(a,c,d,b,covert);fin(c,e,f,d,back);
      const count=hero?5:3;
      const edgeAt=(t:number):CrowPoint=>[e[0]+(f[0]-e[0])*t,e[1]+(f[1]-e[1])*t,e[2]+(f[2]-e[2])*t];
      for(let i=0;i<count;i++){
        const t=i/count,t1=(i+.88)/count, reach=width-.075*t,
          tip=q(reach,shift+.008,-.05-.164*t),
          tipBack=q(reach-.012,shift+.008,-.061-.164*t);
        // Start at the outer panel edge. Do not overlay coplanar quads on
        // the main wing: that flickers as an interrupted feather pattern.
        fin(edgeAt(t),tip,tipBack,edgeAt(t1),i===0&&hero?shaft:feather);
      }
    }
    ovoid([s*.047,hy+.012,hz+.020],[.009,.011,.011],eye,0,5,3);
    if(hero)ovoid([s*.054,hy+.015,hz+.023],[.003,.004,.004],glint,0,4,2);
    if(feet){
      const x=s*.044,fz=pose==="brake"?.036:.012,footY=perched?0:.024;
      ovoid([x,.059,fz-.008],[.012,.052,.013],claws,0,5,3);
      const toes=hero?[-1,0,1]:[-1,1];
      for(const j of toes){
        const start:CrowPoint=[x,footY,fz-.018],
          inner:CrowPoint=[x+j*.013-.004,footY,fz+.046],
          outer:CrowPoint=[x+j*.013+.004,footY,fz+.046];
        const top:CrowPoint=[x+j*.011,footY+.010,fz+.019];
        tri(start,inner,top,claws);tri(start,top,outer,claws);
        tri(inner,outer,top,black);tri(start,outer,inner,black);
        if(perched)contacts.push(start,inner,outer);
      }
      const heel:CrowPoint=[x,footY,fz-.039],l:CrowPoint=[x-.009,footY,fz-.008],
        r:CrowPoint=[x+.009,footY,fz-.008],high:CrowPoint=[x,footY+.012,fz-.012];
      tri(heel,l,high,black);tri(heel,high,r,claws);tri(l,r,high,claws);tri(heel,r,l,black);
      if(perched)contacts.push(heel,l,r);
    }
  }
  return {positions:new Float32Array(positions),colors:new Uint8Array(colors),feet:contacts,triangles:positions.length/9};
}
