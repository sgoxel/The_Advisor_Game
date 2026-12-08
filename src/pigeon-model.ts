/** Original compact grey pigeon. Dimensions are metres, +Z is forward, y=0 is foot contact. */
export type PigeonTier="hero"|"close";
export type PigeonPose="perch"|"up"|"level"|"down"|"brake";
type P=readonly [number,number,number];
type RGB=readonly [number,number,number];
const gray:RGB=[122,137,150],slate:RGB=[90,103,120],light:RGB=[158,169,176],dark:RGB=[57,64,75],
  neck:RGB=[58,121,113],purple:RGB=[94,79,133],beak:RGB=[64,61,65],cere:RGB=[204,195,181],
  red:RGB=[151,73,80],iris:RGB=[224,140,68],pupil:RGB=[29,26,28];
const mix=(a:P,b:P,t:number):P=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

export function pigeonModel(tier:PigeonTier,pose:PigeonPose){
  const p:number[]=[],colors:number[]=[],hero=tier==="hero",standing=pose==="perch",
    legs=standing||pose==="brake",segments=hero?8:6,rows=hero?4:3;
  function face(a:P,b:P,c:P,col:RGB) {
    for(const v of [a,b,c]){p.push(...v);colors.push(...col,255);}
  }
  function oval(c:P,r:P,col:RGB,tilt=0,twist=0,n=segments,m=rows,bars=false){
    const v=(i:number,j:number):P=>{
      const u=i*Math.PI/m,h=j*2*Math.PI/n,x=r[0]*Math.sin(u)*Math.cos(h),
        y=r[1]*Math.cos(u),z=r[2]*Math.sin(u)*Math.sin(h), t=y*Math.sin(tilt)+z*Math.cos(tilt);
      return [c[0]+x*Math.cos(twist)+t*Math.sin(twist),c[1]+y*Math.cos(tilt)-z*Math.sin(tilt),
        c[2]-x*Math.sin(twist)+t*Math.cos(twist)];
    };
    for(let i=0;i<m;i++)for(let j=0;j<n;j++){
      const a=v(i,j),b=v(i,j+1),c=v(i+1,j),d=v(i+1,j+1);
      const z=(a[2]+b[2]+c[2]+d[2])/4;
      const tint=bars && ((z>-.055 && z<-.030)||(z>-.109 && z<-.084)) ? dark : col;
      if(i>0)face(a,b,c,tint);
      if(i<m-1)face(b,d,c,tint);
    }
  }
  // Doubled thin surface forms a visible swept wing from either side.
  function panel(a:P,b:P,c:P,d:P,col:RGB){
    face(a,b,c,col);face(a,c,d,col);
    face(c,b,a,col);face(d,c,a,col);
  }
  const bodyY=standing?.121:.115,headY=standing?.219:.169;
  oval([0,bodyY,-.012],[.064,.067,.116],gray,-.18);
  oval([0,bodyY-.004,.051],[.051,.054,.056],light,.18);
  oval([0,headY-.052,.067],[.042,.059,.045],neck,-.26);
  if(hero)oval([0,headY-.023,.081],[.037,.036,.037],purple,.05,0,6,3);
  oval([0,headY,.091],[.034,.038,.043],slate,-.10,0,hero?8:6,hero?4:3);
  oval([0,headY-.012,.133],[.012,.010,.024],beak,-.24,0,5,3);
  if(hero)oval([0,headY-.005,.126],[.016,.010,.009],cere,0,0,6,3);

  const tailEnd=pose==="brake"?-.221:-.213,tailHalf=standing?.035:pose==="brake"?.061:.046;
  panel([-.038,bodyY+.011,-.087],[.038,bodyY+.011,-.087],
    [tailHalf,bodyY-.005,tailEnd],[-tailHalf,bodyY-.005,tailEnd],dark);

  for(const side of [-1,1]){
    if(standing){
      oval([side*.041,bodyY+.006,-.049],[.032,.048,.109],slate,-.19,-side*.19,segments,rows,true);
    }else{
      const shift=pose==="up"?.211:pose==="down"?-.110:pose==="brake"?.153:.009,
        spread=pose==="up"?.254:pose==="down"?.283:pose==="brake"?.287:.319,
        root=.120,tip=Math.max(.023,root+shift),
        v=(x:number,y:number,z:number):P=>[side*x,y,z],
        stations=[
          {front:v(.040,root,.039),rear:v(.044,root-.012,-.103)},
          {front:v(.136,root+shift*.46+.018,.052),rear:v(.141,root+shift*.46-.016,-.132)},
          {front:v(.224,root+shift*.75+.018,.009),rear:v(.214,root+shift*.76-.004,-.123)},
          {front:v(spread,tip,-.033),rear:v(spread-.013,tip+.005,-.085)},
        ];
      for(let k=0;k<stations.length-1;k++){
        const a=stations[k],b=stations[k+1];
        const cuts=k===0?[0,1]:[0,.14,.32,1];
        for(let i=0;i<cuts.length-1;i++){
          const t0=cuts[i],t1=cuts[i+1],
            f0=mix(a.front,b.front,t0),f1=mix(a.front,b.front,t1),
            r0=mix(a.rear,b.rear,t0),r1=mix(a.rear,b.rear,t1);
          if(k>0 && i===1){panel(f0,f1,r1,r0,dark);continue;}
          if(hero){
            const m0=mix(f0,r0,.57),m1=mix(f1,r1,.57);
            panel(f0,f1,m1,m0,k===0?light:gray);panel(m0,m1,r1,r0,slate);
          }else panel(f0,f1,r1,r0,gray);
        }
      }
    }
    // Two eyes on the true side of the head, visible at both distance tiers.
    oval([side*.031,headY+.006,.102],[.006,.009,.008],iris,0,0,5,3);
    if(hero)oval([side*.036,headY+.007,.104],[.003,.004,.004],pupil,0,0,5,3);
    if(legs){
      oval([side*.027,.043,.018],[.007,.037,.009],red,0,0,5,3);
      oval([side*.027,.009,.035],[.012,.009,.024],red,0,side*.15,5,3);
      if(hero)for(let i=-1;i<=1;i++)
        oval([side*.027+i*.007,.005,.051],[.0035,.005,.014],red,0,i*.35,4,3);
    }
  }
  return {positions:new Float32Array(p),colors:new Uint8Array(colors),triangles:p.length/9};
}
