import type {Geometry} from "./geometry-core.ts";
/** First visual pilot only. The house/mine/cave palettes and other stairs are unchanged. */
export function isMossVisualPilot(interiorId:string,stepped:boolean){
  return stepped&&interiorId==="ADVISOR-0126-ALDERWICK/WILDERNESS/830/31/2";
}
const clamp01=(t:number)=>Math.max(0,Math.min(1,t));
const smooth=(t:number)=>{const x=clamp01(t);return x*x*(3-2*x);};
const blend=(z:number)=>smooth((z-12)/5);

/** Continuous in local metres so independently streamed panels share edges.
 * Move only the ceiling toward the chamber by at most 18 cm. The same floor
 * and tread triangles are still emitted and portal/landing stays untouched. */
export function mossRoofRelief(x:number,z:number){
  const broad=.5+.5*Math.sin(x*.81+Math.sin(z*.43)*1.05);
  const narrow=.5+.5*Math.sin(z*.98+x*.64);
  return -.18*blend(z)*(.76*broad+.24*narrow);
}

/** A light, non-periodic-looking macro stratum and fine mineral variation;
 * local-space inputs keep the surface identical on a render-origin change. */
export function mossRockTone(x:number,y:number,z:number,floorDistance:number,kind:"floor"|"wall"|"roof"){
  const weight=smooth((z-6)/5);
  const band=Math.sin(y*2.3+x*.3+Math.sin(z*.48)*.85);
  const mineral=Math.sin(x*3.3-z*2.97+y*.82)*Math.sin(z*4.4+x*.43);
  const contact=kind==="wall"?(1-smooth((floorDistance+.2)/1.35))*6:0;
  return Math.round(weight*((kind==="roof"?10:8)*band+4*mineral-contact));
}

export const MOSS_TORCH={x:1.29,z:7.75,aboveFloor:1.82,radiusM:5.4} as const;

/** Baked diffuse reach on the pilot cave mesh only. No scene light, shadow
 * map or shared exposure change; outside geometry never samples this term. */
export function mossTorchEnergy(x:number,y:number,z:number,nx:number,ny:number,nz:number,headY:number){
  const a=MOSS_TORCH.x-x,b=headY-y,c=MOSS_TORCH.z-z,d=Math.hypot(a,b,c);
  if(!Number.isFinite(d)||d<.01||d>=MOSS_TORCH.radiusM||z<2.5||z>12)return 0;
  const lambert=Math.max(0,(a*nx+b*ny+c*nz)/d);
  const weight=smooth(1-d/MOSS_TORCH.radiusM);
  return weight*(.25+.75*lambert)*smooth((z-2.5)/.9)*smooth((12-z)/.9);
}

type Point=readonly [number,number,number];
/** One inexpensive wall bracket and faceted flame in the existing cave
 * draw only. Appended after physical contact is built, never an obstacle. */
export function mossTorchDecoration(base:Geometry,headY:number):Geometry{
  const p:number[]=[],n:number[]=[],c:number[]=[],idx:number[]=[];
  function face(a:Point,b:Point,d:Point,color:readonly number[],alpha:number){
    const u=b.map((q,i)=>q-a[i]),v=d.map((q,i)=>q-a[i]);
    const ny=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],m=Math.hypot(...ny);
    if(!m)return;
    const offset=base.positions.length/3+p.length/3;
    for(const point of [a,b,d]){p.push(...point);n.push(...ny.map(t=>t/m));c.push(...color,alpha);}
    idx.push(offset,offset+1,offset+2);
  }
  function cone(low:Point,high:Point,lowRadius:number,highRadius:number,color:readonly number[],alpha=64){
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5,b=(i+1)*Math.PI*2/5;
      const corner=(pt:Point,r:number,t:number):Point=>[pt[0]+Math.cos(t)*r,pt[1],pt[2]+Math.sin(t)*r];
      const l0=corner(low,lowRadius,a),l1=corner(low,lowRadius,b),h0=corner(high,highRadius,a),h1=corner(high,highRadius,b);
      face(l0,h0,l1,color,alpha);face(h0,h1,l1,color,alpha);
    }
  }
  const {x,z}=MOSS_TORCH;
  cone([1.49,headY-.51,z],[x,headY-.12,z],.035,.055,[72,47,30]);
  cone([x,headY-.16,z],[x,headY-.055,z],.058,.112,[107,68,29]);
  cone([x,headY-.06,z],[x-.032,headY+.24,z+.024],.093,0,[255,149,39],0);
  cone([x-.025,headY-.057,z-.019],[x-.078,headY+.153,z-.009],.049,0,[255,225,119],0);
  const positions=new Float32Array(base.positions.length+p.length),normals=new Float32Array(base.normals.length+n.length),
    colors=new Uint8Array(base.colors.length+c.length),indices=new Uint32Array(base.indices.length+idx.length);
  positions.set(base.positions);positions.set(p,base.positions.length);
  normals.set(base.normals);normals.set(n,base.normals.length);
  colors.set(base.colors);colors.set(c,base.colors.length);
  indices.set(base.indices);indices.set(idx,base.indices.length);
  return {...base,positions,normals,colors,indices};
}

/** Pull high rock corners gently toward the smooth room contour while the
 * canonical floor and the first 18 m stay pinned. A second, slowly varying
 * displacement keeps opposite sides from looking machined. */
export function mossWallCrownOffset(x:number,z:number,distance:(x:number,z:number)=>number):readonly [number,number]{
  const edge=distance(x,z),eps=.11;
  const dx=distance(x+eps,z)-distance(x-eps,z),dz=distance(x,z+eps)-distance(x,z-eps),len=Math.hypot(dx,dz);
  if(!Number.isFinite(edge)||!(len>.008))return [0,0];
  const rough=.09*Math.sin(z*.87+x*.47)+.045*Math.sin(z*1.69-x*.91);
  const amount=Math.max(-.39,Math.min(.39,-edge*.89+rough))*smooth((z-14)/6);
  return [dx/len*amount,dz/len*amount];
}

/** A cave roof rounds down toward its rock boundary rather than growing
 * from a flat vertical slab. Leave the mouth, stairs and landing intact. */
export function mossVaultShoulder(edgeDistance:number,x:number,z:number){
  const shoulder=1-smooth(Math.max(0,-edgeDistance)/1.55);
  const wave=.64+.36*(.5+.5*Math.sin(z*.66+x*.51));
  return -.68*shoulder*wave*smooth((z-18)/6);
}

/** Two unequal eroded roof ribs anchored to the generated natural hall.
 * Their round support kernels remove the box silhouette without another
 * wall mesh or obstacle: only existing crown vertices are displaced. */
export function mossNaturalRibs(x:number,z:number,centerX:number,centerZ:number,radius:number){
  const falloff=(dx:number,dz:number,w:number,d:number)=>smooth(1-Math.hypot(dx/w,dz/d));
  const w=radius*.32,d=radius*.51;
  const ridgeA=falloff(x-centerX+radius*.47,z-centerZ+radius*.46,w,d);
  const ridgeB=falloff(x-centerX-radius*.42,z-centerZ-radius*.52,w*.78,d*.71);
  return Math.max(ridgeA*.94,ridgeB*.68);
}
