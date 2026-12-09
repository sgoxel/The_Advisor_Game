import type {CaprineSpecies} from "./domestic-caprines.ts";
export type CaprineTier="hero"|"close";
export type CaprinePose="rest"|"forage"|"walk-a"|"walk-b";
type P=readonly [number,number,number];
type RGB=readonly [number,number,number];
const mix=(a:P,b:P,t:number):P=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

/** Original low-poly livestock meshes, in metres, with +Z forward. */
export function caprineModel(species:CaprineSpecies,tier:CaprineTier,pose:CaprinePose){
  const goat=species==="goat",hero=tier==="hero",feeding=pose==="forage",
    moving=pose==="walk-a"||pose==="walk-b", rest=pose==="rest",
    positions:number[]=[],colors:number[]=[], n=hero?8:6, rings=hero?4:3;
  const coat:RGB=goat?[150,97,62]:[222,206,171], sideCoat:RGB=goat?[174,122,78]:[241,227,194],
    dark:RGB=goat?[94,54,36]:[76,71,67], muzzle:RGB=goat?[144,95,69]:[99,91,88],
    horn:RGB=[117,111,94], ear:RGB=goat?[158,99,85]:[116,89,84],
    hoof:RGB=[57,45,36], eye:RGB=[34,25,23];
  function tri(a:P,b:P,c:P,color:RGB){
    for(const p of [a,b,c]){positions.push(...p);colors.push(...color,255);}
  }
  function oval(center:P,r:P,color:RGB,tilt=0,twist=0,segments=n,rows=rings){
    const point=(i:number,j:number):P=>{
      const u=i*Math.PI/rows,v=j*2*Math.PI/segments,
        x=r[0]*Math.sin(u)*Math.cos(v), y=r[1]*Math.cos(u),z=r[2]*Math.sin(u)*Math.sin(v),
        yz=y*Math.sin(tilt)+z*Math.cos(tilt);
      return [center[0]+x*Math.cos(twist)+yz*Math.sin(twist),center[1]+y*Math.cos(tilt)-z*Math.sin(tilt),
        center[2]-x*Math.sin(twist)+yz*Math.cos(twist)];
    };
    for(let i=0;i<rows;i++)for(let j=0;j<segments;j++){
      const a=point(i,j),b=point(i,j+1),c=point(i+1,j),d=point(i+1,j+1);
      if(i>0)tri(a,b,c,color);
      if(i<rows-1)tri(b,d,c,color);
    }
  }
  function tube(a:P,b:P,ra:number,rb:number,color:RGB,segments=hero?6:5){
    const vel:[number,number,number]=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
    const mag=Math.hypot(...vel);
    if(mag<1e-6)return;
    const [x,y,z]=vel.map(v=>v/mag), lift=Math.hypot(y,z),
      u:P=lift>.05?[0,-z/lift,y/lift]:[-y/Math.hypot(x,y),x/Math.hypot(x,y),0],
      v:P=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]];
    const point=(p:P,r:number,i:number):P=>{
      const c=Math.cos(i*2*Math.PI/segments),s=Math.sin(i*2*Math.PI/segments);
      return [p[0]+r*(c*u[0]+s*v[0]),p[1]+r*(c*u[1]+s*v[1]),p[2]+r*(c*u[2]+s*v[2])];
    };
    for(let i=0;i<segments;i++){
      const p=point(a,ra,i),q=point(a,ra,i+1),r=point(b,rb,i),s=point(b,rb,i+1);
      tri(p,q,r,color);tri(q,s,r,color);
    }
  }
  const drop=rest?.13:0,bodyY=(goat?.47:.455)-drop,
    headY=(feeding?(goat?.37:.17):(goat?.64:.53))-drop, headZ=feeding?.48:.40,
    head:P=[0,headY,headZ], neckBase:P=[0,bodyY+.025,.235];
  oval([0,bodyY,-.03],[goat?.155:.247,goat?.163:.234,goat?.356:.405],coat);
  oval([0,bodyY+.07,-.09],[goat?.136:.228,goat?.117:.198,goat?.284:.352],sideCoat);
  for(const side of [-1,1]){
    if(!goat && hero) for(const z of [-.25,-.105,.055,.19])
      oval([side*.182,bodyY+.052,z],[.070,.142,.116],z<0?[230,214,181]:[226,211,178],.10,0,7,4);
    for(const fore of [-1,1]){
      const x=side*(goat?.102:.141),z=fore*(goat?.235:.244), phase=(pose==="walk-a"?1:-1)*side*fore,
        lifted=moving&&phase===1,reach=moving?.079*phase:0,
        foot:P=[x,(lifted?.073:0)+.025,z+reach], hip:P=[x,bodyY+.005,z],
        knee:P=[x,rest?.104:.215,z+(rest?fore*.132:reach*.65)];
      tube(hip,knee,goat?.048:.060,goat?.030:.038,goat?coat:dark);
      tube(knee,foot,.030,.024,dark);
      oval(foot,[.032,.025,.044],hoof,0,0,hero?6:5,3);
    }
  }
  const neckEnd=mix(neckBase,head,.9);
  tube(neckBase,neckEnd,goat?.085:.112,goat?.065:.074,goat?coat:sideCoat);
  oval(head,[goat?.074:.087,goat?.086:.098,goat?.12:.114],dark,feeding?.37:.0);
  oval([0,headY-(feeding?.036:.028),headZ+.079],[.057,.052,.071],muzzle,feeding?.42:.08);
  for(const side of [-1,1]){
    oval([side*(goat?.092:.10),headY+.019,headZ-.012],[.081,.027,.042],ear,.14,side*.17,hero?6:5,3);
    oval([side*(goat?.069:.083),headY+.021,headZ+.015],[.011,.012,.014],eye,0,0,5,3);
    if(goat){
      const base:P=[side*.049,headY+.050,headZ-.035],
        joint:P=[side*.065,headY+.115,headZ-.067], tip:P=[side*.084,headY+.195,headZ-.143];
      tube(base,joint,.019,.013,horn);
      tube(joint,tip,.013,.002,horn);
    }
  }
  if(goat){
    tube([0,headY-.051,headZ+.066],[0,headY-.123,headZ+.046],.027,.003,dark);
    tube([0,bodyY+.045,-.334],[0,bodyY+.135,-.427],.040,.012,dark);
  }else{
    oval([0,headY+.066,headZ-.05],[.088,.065,.081],sideCoat);
    oval([0,bodyY-.078,-.398],[.056,.095,.073],sideCoat,-.24);
  }
  return {positions:new Float32Array(positions),colors:new Uint8Array(colors),triangles:positions.length/9};
}
