/** Original grounded tiny frog in metres. +Z faces forward. */
export type FrogTier="hero"|"close";
export type FrogPose="bask"|"hop"|"croak";
type P=readonly [number,number,number];
const palette=[[98,143,55],[51,82,33],[174,176,101],[200,157,57],[28,26,19],[128,157,81]] as const;

export function wildFrogModel(tier:FrogTier,pose:FrogPose) {
  const positions:number[]=[],colors:number[]=[],n=tier==="hero"?7:5,rows=tier==="hero"?4:3;
  function tri(a:P,b:P,c:P,color:number) {
    for(const p of [a,b,c]){positions.push(...p);colors.push(...palette[color],255);}
  }
  function form(c:P,r:P,color:number,tilt=0,twist=0,segments=n,rings=rows) {
    const p=(i:number,j:number):P=>{
      const phi=i*Math.PI/rings,theta=j*2*Math.PI/segments,
        x=r[0]*Math.sin(phi)*Math.cos(theta),y=r[1]*Math.cos(phi),z=r[2]*Math.sin(phi)*Math.sin(theta),
        zz=y*Math.sin(tilt)+z*Math.cos(tilt);
      return [c[0]+x*Math.cos(twist)+zz*Math.sin(twist),c[1]+y*Math.cos(tilt)-z*Math.sin(tilt),c[2]-x*Math.sin(twist)+zz*Math.cos(twist)];
    };
    for(let i=0;i<rings;i++)for(let j=0;j<segments;j++){
      const a=p(i,j),b=p(i,j+1),c=p(i+1,j),d=p(i+1,j+1);
      if(i>0)tri(a,b,c,color);
      if(i<rings-1)tri(b,d,c,color);
    }
  }
  const jumping=pose==="hop",croak=pose==="croak";
  form([0,.047,-.035],[.061,.047,.095],0,-.12);
  form([0,.044,.049],[.067,.039,.063],5);
  form([0,croak?.026:.020,.069],[.052,croak?.024:.014,.044],2);
  for(const side of [-1,1]){
    form([side*.042,.071,.058],[.029,.031,.025],0);
    form([side*.047,.083,.071],[.019,.021,.014],3);
    form([side*.047,.087,.081],[.013,.009,.007],4);
    form([side*.052,.038,-.055],[.034,.034,.059],1,-.12,side*.25);
    form([side*(jumping?.074:.080),.025,jumping?-.123:-.064],[.013,.018,.061],0,.10,side*(jumping?-.17:.69));
    form([side*.069,.009,jumping?-.173:.003],[.020,.009,.031],2,0,side*.5);
    form([side*.054,.022,.067+(jumping?.027:0)],[.013,.016,.032],1,.35,side*.37);
    if(tier==="hero") for(let toe=-1;toe<=1;toe++){
      form([side*.060+toe*.009,.003,.091+(jumping?.035:0)],[.004,.003,.019],5,0,toe*.40,4,3);
    }
  }
  return {positions:new Float32Array(positions),colors:new Uint8Array(colors),triangles:positions.length/9};
}
